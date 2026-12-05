// `novahiz shortcuts` : ledgers des raccourcis marqués dans le code.

import { emit, asString, flagOn, type Parsed } from "./context.ts";
import { collectShortcuts, recordShortcutLedger, renderShortcuts } from "../shortcuts.ts";

export function commandShortcuts(parsed: Parsed): number {
  const root = asString(parsed.flags["root"]) || parsed.positionals[1] || process.cwd();
  const options = { includeTests: flagOn(parsed, "include-tests") };

  if (flagOn(parsed, "apply")) {
    const result = recordShortcutLedger(root, options);
    emit(parsed, result, () =>
      result.error
        ? `shortcut ledger : echec — ${result.error}`
        : `shortcut ledger : ${result.count} entree(s) dans ${result.path}`,
    );
    return result.error ? 1 : 0;
  }

  const { entries, skipped } = collectShortcuts(root, options);
  emit(
    parsed,
    { root, count: entries.length, skipped, entries },
    () => renderShortcuts(entries, skipped).trimEnd(),
  );
  return 0;
}
