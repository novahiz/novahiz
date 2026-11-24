/**
 * Destructive-command detection for the gate.
 *
 * A shell command is not a file edit: it carries no path, so path-scoped rules
 * never see it. Deleting rows with `supabase db query --remote --yes` or an
 * Admin API `DELETE` happened in production without the Supabase roadmap ever
 * being enforced. This module closes that gap with a content check that runs
 * before the read-only exemption, so a destructive command can never be
 * mistaken for a reader.
 *
 * Fail-closed by construction: only an explicit destructive verb plus an
 * explicit confirmation flag counts. When in doubt, the command stays gated.
 */

/** SQL verbs that destroy or replace data. Word boundaries avoid matching a
 * column named `deleted_at` or a URL containing `/delete/`. */
const DESTRUCTIVE_SQL = /\b(delete\s+from|drop\s+(table|schema|database|index|view|function)|truncate\s+table|alter\s+table[^\n]*\bdrop\s+column|update[^\n]+\bset\b[^\n]*\bwhere\b)/i;

/** Confirmation flags used by hosted CLIs. `--yes` / `-y` alone are not
 * destructive, but combined with a destructive verb they mean "do it now". */
const CONFIRM_FLAG = /(?:^|\s)(?:--yes|-y|--force|--confirm)(?:=|\s|$)/i;

/** Admin API and REST calls that delete. The HTTP verb must be explicit:
 * `curl -X DELETE`, `--request DELETE`, or `method: "DELETE"`. */
const DESTRUCTIVE_HTTP = /(?:-X|--request)\s+DELETE\b|\bmethod\s*[:=]\s*["']DELETE["']/i;

/** Shell-side deletions that bypass a database API entirely. */
const DESTRUCTIVE_FILES = /\b(?:rm\s+-[rf]|Remove-Item|rimraf|del\s+\/[fqs])/i;

export type DestructiveSignal = {
  destructive: boolean;
  kind: "sql" | "http" | "file" | null;
  confirmed: boolean;
};

export function detectDestructive(command: string): DestructiveSignal {
  const text = (command ?? "").trim();
  const kind: DestructiveSignal["kind"] = DESTRUCTIVE_SQL.test(text)
    ? "sql"
    : DESTRUCTIVE_HTTP.test(text)
      ? "http"
      : DESTRUCTIVE_FILES.test(text)
        ? "file"
        : null;
  const confirmed = CONFIRM_FLAG.test(text);
  return { destructive: kind !== null, kind, confirmed };
}

/**
 * A destructive command is never read-only, even when it contains a pipe to a
 * formatter. Called before isReadOnlyCommand so the two verdicts cannot
 * disagree about the same string.
 */
export function isConfirmedDestructive(command: string): boolean {
  const signal = detectDestructive(command);
  return signal.destructive && signal.confirmed;
}
