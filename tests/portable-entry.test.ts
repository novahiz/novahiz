// Regression : le plugin doit lancer les points d'entree compiles quand ils
// existent. La source TS ne tourne que sur les builds Node avec support
// TypeScript ; sur les autres, classify sortait en exit 1 et le gate refusait
// tous les outils (« prompt classification failed »).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { portableEntry } from "../adapters/opencode/novahiz-plugin.ts";

test("portableEntry: dist gagne des qu'il existe, la source TS reste le repli", () => {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-portable-"));
  try {
    const dist = join(dir, "cli.js");
    const source = join(dir, "cli.ts");
    writeFileSync(source, "// source\n", "utf8");

    // Checkout jamais compile : la source est le seul point d'entree.
    assert.equal(portableEntry(dist, source), source);

    // Installation npm : dist existe et doit gagner, il tourne sans support TS.
    writeFileSync(dist, "// dist\n", "utf8");
    assert.equal(portableEntry(dist, source), dist);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
