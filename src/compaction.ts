/**
 * Session auto-compaction: decide when, and leave a trace when it happens.
 *
 * Why (research, 2026-12-15): compaction should trigger on token budget, not on
 * turns, and well before the window is full. Sources converge on 60-70% of the
 * context window as the defensible default: a summary written after the model
 * is already in the degradation regime is itself degraded. The rest of the
 * consensus, which this module implements: keep the goal and constraints, use a
 * fixed schema instead of prose, merge instead of rewriting, keep the last turns
 * verbatim (OpenCode does that natively), write durable facts to files rather
 * than carrying them in the window, and log every compaction in a ledger so a
 * later failure can be traced to what the summary dropped.
 *
 * This module is pure and harness-free: the OpenCode adapter feeds it token
 * usage and a normalized view of the messages, then injects the resume block.
 * Nothing here calls a model or a browser.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

export type TokenLike = {
  input?: number;
  output?: number;
  reasoning?: number;
  cache?: { read?: number; write?: number };
};

export const COMPACTION_DEFAULTS = { at: 0.65, rearm: 0.4, minTokens: 8_000, mustAt: 0.8 } as const;

function positive(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * What occupies the window: everything sent to the provider. `input` excludes
 * cached tokens on providers that bill them separately, so the cache counts.
 * Output and reasoning are what the model produced, not what fills the next
 * request, and are deliberately excluded.
 */
export function contextTokens(tokens: TokenLike | null | undefined): number {
  if (!tokens) return 0;
  return positive(tokens.input) + positive(tokens.cache?.read) + positive(tokens.cache?.write);
}

export type CompactionAction = "compact" | "rearm" | "wait" | "unknown";
export type CompactionDecision = { action: CompactionAction; used: number; ratio: number; reason: string };

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return COMPACTION_DEFAULTS.at;
  return Math.min(Math.max(value, 0.05), 0.95);
}

function pct(ratio: number): string {
  return `${Math.round(ratio * 1000) / 10}%`;
}

/**
 * The trigger. `armed` is the adapter's state: true until a compaction has been
 * requested, then false until usage falls back under `rearm` (the compaction
 * happened or the session moved on). One decision per usage update, no timer.
 *
 * Timing is boundary-aware: from `at` up to `mustAt` the compaction waits for a
 * boundary (`boundary: false` means a tool call is still in flight and cutting
 * now would drop the call's own result). At or above `mustAt` the ceiling wins
 * whatever the turn state, so a long tool loop cannot walk past the window.
 * Absent `boundary` counts as a boundary (older callers and tests unchanged).
 */
export function compactionDecision(input: {
  limitContext: number | null | undefined;
  tokens: TokenLike | null | undefined;
  armed: boolean;
  boundary?: boolean;
  options?: { at?: number; rearm?: number; minTokens?: number; mustAt?: number };
}): CompactionDecision {
  const at = clampRatio(input.options?.at ?? COMPACTION_DEFAULTS.at);
  const rearm = Math.min(clampRatio(input.options?.rearm ?? COMPACTION_DEFAULTS.rearm), at);
  const minTokens = Math.max(0, input.options?.minTokens ?? COMPACTION_DEFAULTS.minTokens);
  const mustAt = Math.max(at, clampRatio(input.options?.mustAt ?? COMPACTION_DEFAULTS.mustAt));
  const limit = positive(input.limitContext);
  const used = contextTokens(input.tokens);
  if (limit === 0 || used === 0) {
    return { action: "unknown", used, ratio: 0, reason: "limite de contexte ou usage inconnu" };
  }
  const ratio = Math.round((used / limit) * 1000) / 1000;
  if (!input.armed) {
    if (ratio <= rearm) return { action: "rearm", used, ratio, reason: `${pct(ratio)} redescendu sous ${pct(rearm)}` };
    return { action: "wait", used, ratio, reason: `compaction déjà demandée, encore à ${pct(ratio)}` };
  }
  if (used < minTokens) {
    return { action: "wait", used, ratio, reason: `${pct(ratio)} mais ${used} tokens sous le plancher ${minTokens}` };
  }
  if (ratio >= mustAt) {
    return { action: "compact", used, ratio, reason: `${pct(ratio)} ≥ plafond ${pct(mustAt)} (${used}/${limit} tokens)` };
  }
  if (ratio >= at) {
    if (input.boundary === false) {
      return { action: "wait", used, ratio, reason: `${pct(ratio)} ≥ seuil ${pct(at)}, frontière attendue (plafond ${pct(mustAt)})` };
    }
    return { action: "compact", used, ratio, reason: `${pct(ratio)} ≥ seuil ${pct(at)} (${used}/${limit} tokens)` };
  }
  return { action: "wait", used, ratio, reason: `${pct(ratio)} sous le seuil ${pct(at)}` };
}

/** Stable, readable id: cmp-<date>-<hash of session+date+salt>. */
export function compactionId(session: string, at: Date, salt = ""): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const hash = createHash("sha256").update(`${session}|${at.toISOString()}|${salt}`).digest("hex").slice(0, 6);
  return `cmp-${stamp}-${hash}`;
}

/** A message as the adapter saw it: already flattened, no harness type here. */
export type HandoverMessage = {
  role: string;
  text: string;
  /** Tool names called by this message, when the adapter can see them. */
  tools?: string[];
  /** Files this message touched, when the adapter can see them. */
  files?: string[];
};

export type HandoverInput = {
  session: string;
  reason: string;
  at?: Date;
  id?: string;
  limitContext?: number | null;
  tokensBefore?: number | null;
  tokensAfter?: number | null;
  messages: readonly HandoverMessage[];
  /** What the caller already knows is open (failed checks, accepted remainders). */
  open?: readonly string[];
  next?: string | null;
};

export type Handover = {
  id: string;
  session: string;
  at: string;
  reason: string;
  before: number | null;
  after: number | null;
  limit: number | null;
  messages: number;
  tools: Array<{ name: string; n: number }>;
  files: string[];
  decisions: string[];
  open: string[];
  next: string | null;
  markdown: string;
};

const FILE_PATTERN =
  /(?:^|[\s"'`(])([\w./\\-]+\.(?:ts|tsx|js|mjs|cjs|json|md|py|php|dart|go|rs|rb|java|kt|sql|yml|yaml|css|html|sh|xml|toml))(?=$|[\s"'`),:;])/g;
const DECISION_PATTERN = /^\s*(?:[-*]\s*)?(?:decision|décision|décidé|choisi|choix)\b[^\n]*$/gim;
const MAX_LIST = 60;
const MAX_TEXT = 4_000;

function oneLine(value: string, max = 120): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function pushUnique(list: string[], value: string): void {
  if (value.length > 0 && !list.includes(value)) list.push(value);
}

/** The facts a handover keeps: bounded, deduplicated, in order of appearance. */
export function extractHandoverFacts(messages: readonly HandoverMessage[]): {
  tools: Array<{ name: string; n: number }>;
  files: string[];
  decisions: string[];
} {
  const toolCounts = new Map<string, number>();
  const files: string[] = [];
  const decisions: string[] = [];
  for (const message of messages) {
    for (const tool of message.tools ?? []) {
      const name = tool.trim();
      if (name.length > 0) toolCounts.set(name, (toolCounts.get(name) ?? 0) + 1);
    }
    for (const file of message.files ?? []) pushUnique(files, file.trim());
    const text = message.text.length > MAX_TEXT ? message.text.slice(0, MAX_TEXT) : message.text;
    for (const match of text.matchAll(FILE_PATTERN)) pushUnique(files, match[1]);
    for (const match of text.matchAll(DECISION_PATTERN)) {
      pushUnique(decisions, oneLine(match[0].replace(/^\s*[-*]?\s*/, "")));
    }
  }
  const tools = [...toolCounts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([name, n]) => ({ name, n }));
  return { tools, files: files.slice(0, MAX_LIST), decisions: decisions.slice(0, 10) };
}

/** Build the handover: fixed schema, a summary table, and a markdown body. */
export function buildHandover(input: HandoverInput): Handover {
  const at = input.at ?? new Date();
  const id = input.id ?? compactionId(input.session, at);
  const { tools, files, decisions } = extractHandoverFacts(input.messages);
  const open = (input.open ?? [])
    .map((entry) => oneLine(entry))
    .filter((entry) => entry.length > 0)
    .slice(0, 10);
  const next = input.next ? oneLine(input.next) : null;
  const before = typeof input.tokensBefore === "number" ? input.tokensBefore : null;
  const after = typeof input.tokensAfter === "number" ? input.tokensAfter : null;
  const limit = typeof input.limitContext === "number" ? input.limitContext : null;
  const ratio = before !== null && limit ? `${Math.round((before / limit) * 1000) / 10}%` : "?";
  const toolsLine = tools.map((tool) => `${tool.name} ${tool.n}`).join(", ") || "—";

  const markdown = [
    `# Compaction ${id}`,
    "",
    "| Champ | Valeur |",
    "|---|---|",
    `| Session | ${input.session} |`,
    `| Quand | ${at.toISOString()} |`,
    `| Raison | ${oneLine(input.reason)} |`,
    `| Contexte avant | ${before ?? "?"}${limit ? ` / ${limit} (${ratio})` : ""} |`,
    `| Contexte après | ${after ?? "mesuré à la prochaine requête"} |`,
    `| Messages résumés | ${input.messages.length} |`,
    `| Outils | ${toolsLine} |`,
    `| Fichiers | ${files.length} |`,
    `| Décisions | ${decisions.length} |`,
    `| Restes ouverts | ${open.length} |`,
    `| Prochain pas | ${next ?? "—"} |`,
    "",
    "## Décisions",
    ...(decisions.length > 0 ? decisions.map((decision) => `- ${decision}`) : ["- (aucune détectée dans le texte)"]),
    "",
    "## Fichiers touchés",
    ...(files.length > 0 ? files.map((file) => `- ${file}`) : ["- (aucun détecté)"]),
    "",
    "## Restes ouverts",
    ...(open.length > 0 ? open.map((entry) => `- ${entry}`) : ["- (aucun connu)"]),
    "",
    "## Prochain pas",
    next ?? "—",
    "",
    "## Ce que ce résumé ne porte pas",
    "Tout détail absent ici n'existe plus dans le contexte : ne pas le deviner.",
    "Relire la source citée (fichier, commande, handover précédent) ou poser la question.",
    ""
  ].join("\n");

  return {
    id,
    session: input.session,
    at: at.toISOString(),
    reason: oneLine(input.reason),
    before,
    after,
    limit,
    messages: input.messages.length,
    tools,
    files,
    decisions,
    open,
    next,
    markdown
  };
}

/** Short block the adapter injects after a compaction; never the whole file. */
export function renderResumeBlock(handover: Handover, path: string): string {
  const toolsLine = handover.tools.map((tool) => `${tool.name} ${tool.n}`).join(", ") || "—";
  return [
    `[Compaction ${handover.id}] contexte résumé le ${handover.at} (${handover.reason}).`,
    `Handover complet: ${path}`,
    `Gagné: ${handover.messages} message(s), outils ${toolsLine}, ${handover.files.length} fichier(s), ${handover.decisions.length} décision(s).`,
    `Ouvert: ${handover.open.length > 0 ? handover.open.join("; ") : "rien de connu"}. Prochain pas: ${handover.next ?? "à décider"}.`,
    "Règle: un fait absent de ce résumé ne se devine pas. Relis le handover ou la source, ou demande."
  ].join("\n");
}

export function handoverDir(projectRoot: string): string {
  return join(projectRoot, ".novahiz", "compactions");
}

/** Write the handover file and append its row to INDEX.md. */
export function writeHandover(dir: string, handover: Handover): { path: string; indexPath: string } {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${handover.id}.md`);
  writeFileSync(path, handover.markdown, "utf8");
  const indexPath = join(dir, "INDEX.md");
  if (!existsSync(indexPath)) {
    writeFileSync(
      indexPath,
      "# Compactions\n\n| Id | Quand | Raison | Messages | Fichiers | Prochain pas |\n|---|---|---|---|---|---|\n",
      "utf8"
    );
  }
  appendFileSync(
    indexPath,
    `| ${handover.id} | ${handover.at} | ${oneLine(handover.reason, 60)} | ${handover.messages} | ${handover.files.length} | ${oneLine(handover.next ?? "—", 60)} |\n`,
    "utf8"
  );
  return { path, indexPath };
}

/** Newest handover file (INDEX.md excluded), for resuming after a restart. */
export function latestHandover(dir: string): { id: string; path: string } | null {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".md") && name !== "INDEX.md")
    .sort();
  const newest = files[files.length - 1];
  if (!newest) return null;
  return { id: newest.replace(/\.md$/, ""), path: join(dir, newest) };
}

/** The index as data, for `--status` style displays. */
export function readHandoverIndex(dir: string): string[] {
  try {
    return readFileSync(join(dir, "INDEX.md"), "utf8")
      .split("\n")
      .filter((line) => line.startsWith("| cmp-"));
  } catch {
    return [];
  }
}

/**
 * Marker of the resume prompt the adapter sends itself after a compaction.
 * The adapter's prompt hook keeps the previous classification when it sees it:
 * re-classifying the resume text would relax the gate in the middle of a task.
 * Kept in sync with the inlined copy in adapters/opencode/novahiz-plugin.ts.
 */
export const RESUME_MARKER = "[Novahiz resume]";

export const RESUME_DEFAULTS = { maxPerTask: 2 } as const;

export type ResumeInput = {
  handover: Handover;
  /** Where the handover was written. */
  path: string;
  /** The task in progress when compaction happened (the last real prompt). */
  task?: string | null;
  /** Resume prompts already sent for this task. */
  attempts?: number;
  max?: number;
  enabled?: boolean;
};

export type ResumeDecision =
  | { action: "resume"; text: string; reason: string }
  | { action: "skip"; reason: string };

/**
 * Decide whether the adapter may resume the session after a compaction, and
 * build the prompt that does it. The prompt continues the task instead of
 * restarting it: it points at the handover, the next step, and the rule that
 * forbids guessing what the summary dropped. `skip` when the feature is off or
 * the per-task budget is exhausted, so a compaction loop can never spin.
 */
export function buildResumePrompt(input: ResumeInput): ResumeDecision {
  if (input.enabled === false) return { action: "skip", reason: "resume disabled" };
  const max = Math.max(0, input.max ?? RESUME_DEFAULTS.maxPerTask);
  const attempts = Math.max(0, input.attempts ?? 0);
  if (attempts >= max) return { action: "skip", reason: `resume budget exhausted (${attempts}/${max})` };
  const task = input.task ? oneLine(input.task, 300) : "";
  const next = input.handover.next ?? "read the handover and continue from its open items";
  const text = [
    `${RESUME_MARKER} compaction ${input.handover.id} is done: continue the task in progress, do not wait for the user and do not restart it.`,
    task ? `Task in progress: ${task}` : "",
    `Handover: ${input.path}`,
    `Next step: ${next}`,
    "Rules: reuse what the handover keeps, do not re-ask what is already decided, re-read only what you actually need (the cited file, the command output), and ask instead of guessing when a step is ambiguous."
  ]
    .filter((line) => line.length > 0)
    .join("\n");
  return { action: "resume", text, reason: `attempt ${attempts + 1}/${max} for ${input.handover.id}` };
}
