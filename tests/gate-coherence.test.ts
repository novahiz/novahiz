import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { evaluateGate } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";

/**
 * Audit 2026-12-03 : un index d'installation périmé ne doit pas désactiver le
 * gate, et `reasons` ne doit pas citer une règle que `matchedRules` a filtrée.
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const spec = loadSpec(repoRoot);

test("un skill absent de l'index reste exigé (fail-closed)", () => {
  const result = evaluateGate({
    tool: "edit",
    filePath: join(repoRoot, "src", "probe.ts"),
    content: "x".repeat(400),
    tier: "full",
    categories: ["general"],
    loadedSkills: [],
    installedSkills: new Set<string>(),
    installedIndexAvailable: true,
    spec,
  });

  assert.equal(result.allow, false);
  assert.ok(result.unmatchedRequired.length > 0);
  assert.ok(result.missingSkills.length > 0);
  assert.ok(
    result.reasons.some((reason) => reason.includes("still enforced")),
    "l'écart d'index doit être annoncé comme contraignant"
  );
});

test("reasons n'impute pas une règle filtrée à une skill manquante", () => {
  const result = evaluateGate({
    tool: "edit",
    filePath: join(repoRoot, "tests", "theme.test.css"),
    content: "x".repeat(400),
    categories: ["design-ui"],
    loadedSkills: [],
    installedSkills: new Set<string>(),
    installedIndexAvailable: true,
    spec,
  });

  assert.ok(!result.matchedRules.includes("R17-wireframe"));
  assert.ok(
    !result.reasons.some((reason) => reason.includes("R17-wireframe")),
    "une règle exclue par pathExcludes ne doit pas apparaître dans reasons"
  );
});
