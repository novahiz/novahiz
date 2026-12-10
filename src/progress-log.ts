/**
 * Structured, append-only `.novahiz/PROGRESS.md`.
 *
 * The execution contract asks for a PROGRESS.md that a reviewer can read
 * without replaying the session. Written by hand, it drifts: whole-file
 * rewrites lose earlier steps, and a retried command duplicates an entry.
 * This module owns the format instead:
 *
 *   # PROGRESS
 *
 *   Append-only. Newest last.
 *
 *   ## Log
 *
 *   - 2026-12-10T10:00:00.000Z [decision] keep the optional steps advisory
 *
 * Append through `appendFileSync` (one write, O_APPEND), never a rewrite, and
 * refuse an entry identical to the previous one so a retry is idempotent.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const PROGRESS_KINDS = ["step", "decision", "blocker", "done"] as const;
export type ProgressKind = (typeof PROGRESS_KINDS)[number];

export type ProgressEntry = { kind: ProgressKind; text: string; at?: Date };
export type ProgressResult = { path: string; line: string; appended: boolean };

const HEADER = "# PROGRESS\n\nAppend-only. Newest last.\n\n## Log\n";

export function progressPath(root: string): string {
  return join(root, ".novahiz", "PROGRESS.md");
}

export function isProgressKind(value: string): value is ProgressKind {
  return (PROGRESS_KINDS as readonly string[]).includes(value);
}

/** One line, bounded: a progress entry is a fact, not a document. */
export function normalizeProgressText(text: string, maxChars = 500): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > maxChars ? `${oneLine.slice(0, maxChars - 1)}…` : oneLine;
}

function lastEntry(lines: string[]): { kind: string; text: string } | null {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const match = /^- \S+ \[(\w+)\] (.*)$/.exec(lines[index]);
    if (match) return { kind: match[1], text: match[2] };
  }
  return null;
}

/**
 * Append one entry. Creates the file (and its directory) with the header when
 * absent, and adds the `## Log` section to a file that has content but no log.
 */
export function appendProgress(root: string, entry: ProgressEntry): ProgressResult {
  const text = normalizeProgressText(entry.text);
  if (text.length === 0) throw new Error("progress entry is empty");
  if (!isProgressKind(entry.kind)) throw new Error(`progress kind must be one of ${PROGRESS_KINDS.join(", ")}`);
  const path = progressPath(root);
  const at = (entry.at ?? new Date()).toISOString();
  const line = `- ${at} [${entry.kind}] ${text}`;

  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${HEADER}${line}\n`, "utf8");
    return { path, line, appended: true };
  }
  const current = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const lines = current.split("\n");
  const previous = lastEntry(lines);
  // A retried command must not duplicate the entry it already wrote.
  if (previous && previous.kind === entry.kind && previous.text === text) {
    return { path, line, appended: false };
  }
  const needsLog = !/^## Log\s*$/m.test(current);
  const prefix = needsLog ? `${current.endsWith("\n") ? "" : "\n"}\n## Log\n` : current.endsWith("\n") || current.length === 0 ? "" : "\n";
  appendFileSync(path, `${prefix}${line}\n`, "utf8");
  return { path, line, appended: true };
}

/** The last `tail` lines of the log, for display. */
export function readProgress(root: string, tail = 20): string[] {
  const path = progressPath(root);
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, "utf8")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.startsWith("- "));
  return tail > 0 ? lines.slice(-tail) : lines;
}
