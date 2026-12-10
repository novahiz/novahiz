/**
 * `novahiz stats` — what one session did, from the ledger.
 *
 * The session is resolved like everywhere else (P2): `--session`, then
 * `OPENCODE_SESSION_ID`, then the single live session of this project, then
 * "default". Read-only.
 */
import { dbPathFor, emit, type Parsed } from "./context.ts";
import { loadSpec, NovahizHome } from "../spec.ts";
import { openDb } from "../db.ts";
import { resolveSessionId, type SessionSource } from "../session-resolve.ts";
import { sessionStats, type SessionStats } from "../session-stats.ts";

function render(stats: SessionStats, source: SessionSource): string {
  if (!stats.found) {
    return `Session ${stats.session} (${source}): rien dans le ledger pour cette session.\n`;
  }
  const lines = [
    "novahiz stats",
    `  session        ${stats.session} (${source})`,
    `  fenêtre        ${stats.firstAt ?? "?"} → ${stats.lastAt ?? "?"}`,
    `  appels gate    ${stats.gateCalls} (allow ${stats.allowed}, block ${stats.blocked})`,
    `  outils         ${stats.byTool.map((row) => `${row.tool} ${row.n}`).join(", ") || "—"}`,
    `  skills manquantes  ${stats.topMissing.map((row) => `${row.skill} ${row.n}`).join(", ") || "—"}`,
    `  skills chargées    ${stats.skillsLoaded.join(", ") || "—"}`,
    `  roadmap        ${stats.roadmapDone} étape(s) faite(s)`,
    `  tâches         ${
      stats.tasks.length === 0
        ? "—"
        : stats.tasks.map((task) => `${task.id} ${task.status} « ${task.title} » (${task.done} faites, ${task.open} ouvertes)`).join("; ")
    }`,
    `  preuves        ${stats.evidence}${stats.evidenceFailed > 0 ? ` (dont ${stats.evidenceFailed} en échec)` : ""}`,
    `  claims         ${stats.claims}`,
    ""
  ];
  return lines.join("\n");
}

export function commandStats(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const db = openDb(dbPathFor(root, spec));
  try {
    const resolved = resolveSessionId(parsed.flags.session, { db, projectRoot: process.cwd() });
    const stats = sessionStats(db, resolved.session);
    emit(parsed, { ...stats, sessionSource: resolved.source }, () => render(stats, resolved.source));
  } finally {
    db.close();
  }
}
