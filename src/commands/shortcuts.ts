// `novahiz shortcuts` : ledgers des raccourcis marqués dans le code.

import { emit, asString, type Parsed } from "./context.ts";
import { collectShortcuts, renderShortcuts } from "../shortcuts.ts";

export function commandShortcuts(parsed: Parsed): number {
  const root = asString(parsed.flags["root"]) || parsed.positionals[1] || process.cwd();
  const { entries, skipped } = collectShortcuts(root);
  emit(
    parsed,
    { root, count: entries.length, skipped, entries },
    () => renderShortcuts(entries, skipped).trimEnd(),
  );
  return 0;
}
