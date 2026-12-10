// Sélection de skills par le modèle, afin que le gate exige les skills choisies.
//
// Audit 2026-12-03, décision utilisateur :
//  - la classification reste déterministe (src/classify.ts) ;
//  - le réécriveur de prompt alimente déjà cette classification (plugin) ;
//  - `novahiz_skillpack` expose les skills disponibles ;
//  - le modèle peut écarter une skill de roadmap **advisory** avec une raison,
//    jamais une skill exigée par une règle (sécurité, R18, etc.) ;
//  - sans commit valide, le gate reste fail-closed sur ses exigences complètes.
//
// Stockage volontairement indépendant du ledger : un fichier JSON atomique par
// installation, avec TTL et empreinte du prompt réécrit. Une entrée périmée ou
// d'une autre session n'est jamais appliquée. Ce choix évite une migration de
// schéma SQLite et garde le mécanisme lisible et testable en isolation.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Spec } from "./spec.ts";
import { enforcedOfCategory } from "./classify.ts";

export type DroppedSkill = { skill: string; reason: string };

export type SkillCommit = {
  session: string;
  fingerprint: string;
  selected: string[];
  dropped: DroppedSkill[];
  categories: string[];
  /**
   * P3: the advisory skills that were actually offered for this target.
   *
   * Incident: a commit had to carry a written reason for every advisory skill
   * of the category, including steps the roadmap never proposed for the file
   * being edited. The list is written by the caller (the status tool, which
   * knows the prompt, the category and the file) and validated against the
   * catalogue: an id outside the category's advisory set is refused. Absent,
   * validation keeps its historical strictness.
   */
  proposed?: string[];
  createdAt: string;
  expiresAt: string;
};

type Store = { version: 1; entries: SkillCommit[] };

export const COMMIT_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ENTRIES = 64;

export function defaultHome(): string {
  const override = process.env.NOVAHIZ_HOME;
  return override && override.trim().length > 0 ? override.trim() : join(homedir(), ".config", "novahiz");
}

export function commitPath(home = defaultHome()): string {
  return join(home, "skill-commit.json");
}

/** Empreinte courte et stable du texte réécrit qui a servi à la classification. */
export function fingerprintOf(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 20);
}

/** Skills que le modèle ne peut jamais écarter : celles exigées par une règle. */
export function mandatorySkills(spec: Spec): Set<string> {
  const result = new Set<string>();
  for (const rule of spec.rules) {
    for (const skill of rule.require ?? []) result.add(skill);
  }
  return result;
}

function isEntry(value: unknown): value is SkillCommit {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<SkillCommit>;
  return (
    typeof entry.session === "string" &&
    typeof entry.fingerprint === "string" &&
    Array.isArray(entry.selected) &&
    entry.selected.every((skill) => typeof skill === "string") &&
    Array.isArray(entry.dropped) &&
    entry.dropped.every(
      (item) => item && typeof item.skill === "string" && typeof item.reason === "string" && item.reason.length > 0
    ) &&
    typeof entry.createdAt === "string" &&
    typeof entry.expiresAt === "string"
  );
}

function readStore(home: string): Store {
  const path = commitPath(home);
  if (!existsSync(path)) return { version: 1, entries: [] };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<Store>;
    if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return { version: 1, entries: [] };
    return { version: 1, entries: parsed.entries.filter(isEntry) };
  } catch {
    return { version: 1, entries: [] };
  }
}

function writeStore(home: string, store: Store): void {
  mkdirSync(home, { recursive: true });
  const target = commitPath(home);
  const temporary = `${target}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  renameSync(temporary, target);
}

/** Commit valide pour cette session et cette empreinte, ou null (fail-closed). */
export function readCommit(
  home: string,
  session: string,
  fingerprint: string,
  now = Date.now(),
  spec?: Spec,
  options?: { categories?: string[] }
): SkillCommit | null {
  return lookupCommit(home, session, fingerprint, now, spec, options).commit;
}

export type CommitState = "valid" | "expired" | "categories-changed" | "invalid" | "missing";

export type CommitLookup = {
  state: CommitState;
  commit: SkillCommit | null;
  /** Human sentence for the gate: why an existing commit was not applied. */
  detail?: string;
};

/**
 * Why a commit was or was not applied.
 *
 * P4: a 30-minute TTL silently expired in the middle of a long task, and the
 * gate fell back to blocking without saying so — the agent re-loaded skills
 * that were already committed. The lookup distinguishes "no commit" from
 * "expired" and "written for other categories", so the gate can say it.
 */
export function lookupCommit(
  home: string,
  session: string,
  fingerprint: string,
  now = Date.now(),
  spec?: Spec,
  options?: { categories?: string[] }
): CommitLookup {
  if (!session || !fingerprint) return { state: "missing", commit: null };
  const store = readStore(home);
  let found: SkillCommit | null = null;
  let expired: SkillCommit | null = null;
  let wrongCategories: SkillCommit | null = null;
  const wanted = options?.categories ? new Set(options.categories) : null;
  for (const entry of store.entries) {
    if (entry.session !== session || entry.fingerprint !== fingerprint) continue;
    const created = Date.parse(entry.createdAt);
    const expires = Date.parse(entry.expiresAt);
    if (!Number.isFinite(created) || !Number.isFinite(expires)) continue;
    // Audit 2026-12-04 : une entrée future-datée ou mal bornée ne doit pas
    // gagner sur un commit légitime.
    if (created > now || expires <= created) continue;
    if (expires <= now) {
      if (!expired || created > Date.parse(expired.createdAt)) expired = entry;
      continue;
    }
    // Un store édité à la main peut contenir selected/dropped contradictoires.
    const selected = new Set(entry.selected);
    if (entry.dropped.some((item) => selected.has(item.skill))) continue;
    if (spec && !validateSelection(entry, spec, undefined, { proposed: entry.proposed }).ok) continue;
    // P4: a commit made for other categories does not apply to this turn.
    if (wanted && entry.categories.length > 0) {
      const commitCategories = new Set(entry.categories);
      const same = commitCategories.size === wanted.size && [...wanted].every((id) => commitCategories.has(id));
      if (!same) {
        if (!wrongCategories || created > Date.parse(wrongCategories.createdAt)) wrongCategories = entry;
        continue;
      }
    }
    // Le plus récent gagne en cas de commits multiples.
    if (!found || created > Date.parse(found.createdAt)) found = entry;
  }
  if (found) return { state: "valid", commit: found };
  if (wrongCategories) {
    return {
      state: "categories-changed",
      commit: null,
      detail: `skill selection commit written for ${wrongCategories.categories.join(", ") || "(none)"} does not apply to ${options?.categories?.join(", ") || "(none)"}; nothing is waived this turn`
    };
  }
  if (expired) {
    return {
      state: "expired",
      commit: null,
      detail: `skill selection commit expired at ${expired.expiresAt}; call novahiz_skills_commit again to keep the same selection`
    };
  }
  return { state: "missing", commit: null };
}

export type ValidationResult = { ok: true } | { ok: false; errors: string[] };

export function validateSelection(
  input: { selected?: unknown; dropped?: unknown; categories?: unknown },
  spec: Spec,
  installed?: Set<string>,
  options?: { proposed?: unknown }
): ValidationResult {
  const errors: string[] = [];
  const selected = Array.isArray(input.selected) ? input.selected : null;
  if (!selected || selected.length === 0 || !selected.every((item) => typeof item === "string" && item.trim())) {
    errors.push("selected doit être une liste non vide d'identifiants de skills");
  }
  const dropped = Array.isArray(input.dropped) ? input.dropped : null;
  if (
    dropped &&
    !dropped.every(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof (item as DroppedSkill).skill === "string" &&
        typeof (item as DroppedSkill).reason === "string" &&
        (item as DroppedSkill).reason.trim().length > 0
    )
  ) {
    errors.push("dropped doit être une liste d'objets { skill, reason } avec une raison non vide");
  }

  const mandatory = mandatorySkills(spec);
  const selectedSet = new Set((selected ?? []).filter((item): item is string => typeof item === "string"));
  const droppedItems = (dropped ?? []) as DroppedSkill[];

  for (const skill of selectedSet) {
    if (mandatory.has(skill)) continue; // redondant avec les règles, accepté.
    if (installed && !installed.has(skill)) errors.push(`skill inconnue : ${skill}`);
  }
  for (const item of droppedItems) {
    if (!item || typeof item.skill !== "string") continue;
    if (mandatory.has(item.skill)) {
      errors.push(`${item.skill} est exigée par une règle et ne peut pas être écartée`);
    }
    if (selectedSet.has(item.skill)) {
      errors.push(`${item.skill} ne peut pas être à la fois sélectionnée et écartée`);
    }
    if (!item.reason || !item.reason.trim()) {
      errors.push(`une raison est obligatoire pour écarter ${item.skill}`);
    }
  }

  const categories = Array.isArray(input.categories) ? input.categories.filter((id): id is string => typeof id === "string") : [];
  if (input.categories !== undefined && categories.length !== (input.categories as unknown[]).length) {
    errors.push("categories doit être une liste de chaînes");
  }
  // Audit 2026-12-04 : omettre une skill de roadmap advisory sans la déclarer
  // dans `dropped` équivalait à l'écarter sans raison traçable.
  const advisory = new Set<string>();
  for (const id of categories) {
    const category = spec.categories.find((item) => item.id === id);
    if (!category) continue;
    for (const skill of enforcedOfCategory(category)) {
      if (!mandatory.has(skill)) advisory.add(skill);
    }
  }
  const droppedSkills = new Set(droppedItems.map((item) => item.skill));
  /*
   * P3: only a skill that was actually proposed must be selected or dropped
   * with a reason. `proposed` narrows the requirement; it never widens it and
   * never lets a caller invent a skill outside the category's advisory set.
   * Without `proposed`, the historical rule (every advisory skill) stands, so
   * an old commit keeps its strict validation.
   */
  let required = advisory;
  if (options?.proposed !== undefined) {
    const raw = options.proposed;
    if (!Array.isArray(raw) || !raw.every((item) => typeof item === "string" && item.trim())) {
      errors.push("proposed doit être une liste d'identifiants de skills");
    } else {
      const proposedSet = new Set<string>(raw);
      for (const skill of proposedSet) {
        if (!advisory.has(skill) && !mandatory.has(skill)) {
          errors.push(`skill non proposée pour ces catégories : ${skill}`);
        }
      }
      required = new Set([...advisory].filter((skill) => proposedSet.has(skill)));
    }
  }
  for (const skill of required) {
    if (!selectedSet.has(skill) && !droppedSkills.has(skill)) {
      errors.push(`une raison est obligatoire pour écarter ${skill} (ajoute-la dans dropped)`);
    }
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/** Écrit un commit validé, supprime les entrées périmées et borne le stock. */
export function writeCommit(
  home: string,
  input: {
    session: string;
    fingerprint: string;
    selected: string[];
    dropped: DroppedSkill[];
    categories?: string[];
    proposed?: string[];
    ttlMs?: number;
  },
  now = Date.now()
): SkillCommit {
  const ttl = typeof input.ttlMs === "number" && input.ttlMs > 0 ? Math.min(input.ttlMs, COMMIT_TTL_MS) : COMMIT_TTL_MS;
  const entry: SkillCommit = {
    session: input.session || "default",
    fingerprint: input.fingerprint,
    selected: [...new Set(input.selected)],
    dropped: input.dropped.map((item) => ({ skill: item.skill, reason: item.reason.trim() })),
    categories: input.categories ?? [],
    ...(Array.isArray(input.proposed) ? { proposed: [...new Set(input.proposed)] } : {}),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttl).toISOString(),
  };
  const store = readStore(home);
  store.entries = store.entries.filter(
    (old) => !(old.session === entry.session && old.fingerprint === entry.fingerprint) && Date.parse(old.expiresAt) > now
  );
  store.entries.unshift(entry);
  store.entries = store.entries.slice(0, MAX_ENTRIES);
  writeStore(home, store);
  return entry;
}
