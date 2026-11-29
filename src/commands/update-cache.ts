import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compareVersions, detectTarget, readLocalVersion, runNpm } from "./upgrade.ts";

// Meme racine que upgrade.ts : src/commands/ (dev) ou dist/commands/ (npm).
const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Une verification par demi-journee suffit : une version ne sort pas plus vite. */
export const UPDATE_TTL_MS = 12 * 60 * 60 * 1000;

/** Au-dela, on cesse de proposer : une notice perimee devient du bruit. */
export const UPDATE_STALE_MS = 30 * 24 * 60 * 60 * 1000;

export type UpdateChannel = "npm" | "git" | "none";

export interface UpdateCache {
  checkedAt: number;
  installed: string;
  latest: string | null;
  channel: UpdateChannel;
}

/** Etat local Novahiz : ~/.novahiz, surchargeable pour les tests. */
export function updateCachePath(): string {
  const state = process.env.NOVAHIZ_STATE_DIR || join(homedir(), ".novahiz");
  return join(state, "update-check.json");
}

export function readCache(path = updateCachePath()): UpdateCache | null {
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<UpdateCache>;
    if (typeof raw.checkedAt !== "number") return null;
    if (typeof raw.installed !== "string") return null;
    const channel: UpdateChannel =
      raw.channel === "npm" || raw.channel === "git" ? raw.channel : "none";
    return {
      checkedAt: raw.checkedAt,
      installed: raw.installed,
      latest: typeof raw.latest === "string" ? raw.latest : null,
      channel
    };
  } catch {
    return null;
  }
}

export function writeCache(entry: UpdateCache, path = updateCachePath()): void {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(entry, null, 2) + "\n", "utf8");
  } catch {
    /* un cache non ecrit n'est pas une panne : on reessaiera au prochain tour */
  }
}

/** Derniere version publiee sur npm, ou null si le reseau ne repond pas. */
function latestFromNpm(): string | null {
  const view = runNpm(["view", "novahiz", "version"], "pipe");
  if (view.status !== 0) return null;
  const version = view.stdout.trim().split(/\s+/).pop() ?? "";
  return /^\d+\.\d+\.\d+/.test(version) ? version : null;
}

/** Plus haut tag semver du depot distant, ou null. Lecture seule sur le reseau. */
function latestFromGit(root: string): string | null {
  const result = spawnSync("git", ["ls-remote", "--tags", "--refs", "origin"], {
    cwd: root,
    encoding: "utf8",
    timeout: 15000
  });
  if (result.status !== 0 || !result.stdout) return null;
  let best: string | null = null;
  for (const line of result.stdout.split("\n")) {
    const tag = line.split("refs/tags/")[1]?.trim();
    if (!tag) continue;
    const version = tag.replace(/^v/i, "");
    if (!/^\d+\.\d+\.\d+/.test(version)) continue;
    if (best === null || compareVersions(version, best) > 0) best = version;
  }
  return best;
}

/**
 * Interroge le canal d'installation et ecrit le cache. Ne leve jamais : un poste
 * hors ligne doit rester silencieux, pas casser le demarrage de session.
 */
export function refreshCache(home = process.env.NOVAHIZ_HOME || join(homedir(), ".config", "novahiz")): UpdateCache {
  const installed = readLocalVersion(PKG_ROOT);
  const channel = detectTarget(PKG_ROOT, existsSyncGit(home));
  let latest: string | null = null;
  if (channel === "npm") latest = latestFromNpm();
  else if (channel === "git") latest = latestFromGit(home);

  const entry: UpdateCache = { checkedAt: Date.now(), installed, latest, channel };
  writeCache(entry);
  return entry;
}

function existsSyncGit(home: string): boolean {
  try {
    readFileSync(join(home, ".git", "HEAD"));
    return true;
  } catch {
    return false;
  }
}

/** Vrai quand le cache est assez vieux pour justifier une nouvelle requete. */
export function cacheIsStale(entry: UpdateCache | null, now = Date.now()): boolean {
  if (!entry) return true;
  return now - entry.checkedAt > UPDATE_TTL_MS;
}

/**
 * Phrase injectee dans la session, ou null. Le cache perime et l'absence de
 * version plus recente produisent tous deux null.
 */
export function updateLine(entry: UpdateCache | null, now = Date.now()): string | null {
  if (!entry || !entry.latest) return null;
  if (now - entry.checkedAt > UPDATE_STALE_MS) return null;
  if (compareVersions(entry.installed, entry.latest) >= 0) return null;
  return `Novahiz ${entry.installed} -> ${entry.latest} disponible. Commande de mise a jour: \`novahiz upgrade --apply\` (ou \`novahiz update --all\` pour les dependances aussi). Ne la lance pas sans accord.`;
}
