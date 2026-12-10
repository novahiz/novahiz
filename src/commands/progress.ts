/**
 * `novahiz progress` — the structured, append-only `.novahiz/PROGRESS.md`.
 *
 *   novahiz progress append --kind decision --text "..."
 *   novahiz progress show [--tail 20]
 *
 * `--root <dir>` targets another project (default: the cwd).
 */
import { asString, emit, flagOn, type Parsed } from "./context.ts";
import { appendProgress, isProgressKind, PROGRESS_KINDS, readProgress } from "../progress-log.ts";

const HELP = `novahiz progress — structured PROGRESS.md

Usage:
  novahiz progress append --kind <${PROGRESS_KINDS.join("|")}> --text "..."
  novahiz progress show [--tail N]
  novahiz progress help

Options:
  --root <dir>    Project directory (default: the cwd)
  --json          Machine-readable output
`;

export function commandProgress(parsed: Parsed): void {
  const sub = (parsed.positionals[1] ?? "show").toLowerCase();
  if (sub === "help" || flagOn(parsed, "help")) {
    process.stdout.write(HELP + "\n");
    return;
  }
  const root = asString(parsed.flags.root) || process.cwd();
  if (sub === "append") {
    const kind = asString(parsed.flags.kind).toLowerCase();
    const text = asString(parsed.flags.text);
    if (!isProgressKind(kind) || text.trim().length === 0) {
      process.stderr.write(
        `novahiz progress append: --kind <${PROGRESS_KINDS.join("|")}> and --text "..." are required.\n`
      );
      process.exitCode = 2;
      return;
    }
    const result = appendProgress(root, { kind, text });
    emit(parsed, result, () =>
      result.appended ? `Appended to ${result.path}: ${result.line}` : `Already the last entry of ${result.path}, nothing appended.`
    );
    return;
  }
  if (sub === "show") {
    const tail = Number(parsed.flags.tail);
    const entries = readProgress(root, Number.isFinite(tail) && tail > 0 ? tail : 20);
    emit(parsed, { root, entries }, () =>
      entries.length === 0 ? `Aucune entrée dans ${root}\\.novahiz\\PROGRESS.md` : entries.join("\n")
    );
    return;
  }
  process.stderr.write(`novahiz progress: unknown subcommand '${sub}'. Run \`novahiz progress help\`.\n`);
  process.exitCode = 2;
}
