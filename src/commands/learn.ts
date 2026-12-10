/**
 * `novahiz learn` — the end-of-task learning draft, read-only.
 *
 * Reads one session from the ledger, derives what is worth remembering, and
 * prints the exact command that would persist it. It never writes memory: a
 * lesson nobody reviewed is noise the next session would trust.
 */
import { dbPathFor, emit, type Parsed } from "./context.ts";
import { loadSpec, NovahizHome } from "../spec.ts";
import { openDb } from "../db.ts";
import { resolveSessionId } from "../session-resolve.ts";
import { sessionStats } from "../session-stats.ts";
import { buildLessonDraft } from "../learn.ts";

export function commandLearn(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const db = openDb(dbPathFor(root, spec));
  try {
    const resolved = resolveSessionId(parsed.flags.session, { db, projectRoot: process.cwd() });
    const stats = sessionStats(db, resolved.session);
    const draft = buildLessonDraft(stats);
    emit(parsed, { ...draft, sessionSource: resolved.source }, () => {
      if (!stats.found) return `Session ${stats.session} (${resolved.source}): rien dans le ledger, rien à apprendre.`;
      if (draft.lessons.length === 0) return `Session ${stats.session}: rien de durable à retenir.`;
      return [
        `À retenir de ${stats.session} (${resolved.source}) :`,
        ...draft.lessons.map((lesson) => `  - ${lesson}`),
        "",
        ...(draft.persistCommand
          ? ["Pour le garder (mémoire globale, à relire avant d'écrire) :", `  ${draft.persistCommand}`]
          : []),
        "Pour un fait propre au projet : memory_write (MCP) dans le slot du projet."
      ].join("\n");
    });
  } finally {
    db.close();
  }
}
