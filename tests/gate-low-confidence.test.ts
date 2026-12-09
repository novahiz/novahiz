// LOT 3 : classification à faible confiance. Les règles dures (sécurité,
// qualité) restent appliquées ; la roadmap de la catégorie n'est pas
// verrouillée. Le test lit le vrai catalogue du dépôt.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { evaluateGate } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const spec = loadSpec(repoRoot);

function evalDesign(lowConfidence: boolean) {
  return evaluateGate({
    tool: "edit",
    filePath: join(repoRoot, "page.css"),
    content: "body { color: red; }",
    prompt: "design a landing page",
    categories: ["design-ui"],
    loadedSkills: [],
    spec,
    ...(lowConfidence ? { lowConfidence: true } : {})
  });
}

test("faible confiance : les règles dures restent, la roadmap est levée", () => {
  const normal = evalDesign(false);
  const low = evalDesign(true);

  assert.ok(normal.requiredSkills.includes("novahiz-wireframe"), "roadmap normalement imposée");
  assert.equal(low.requiredSkills.includes("novahiz-wireframe"), false, `roadmap levée en faible confiance: ${low.requiredSkills.join(",")}`);
  assert.ok(
    low.requiredSkills.includes("novahiz-wcag-audit"),
    `règle R11 conservée: rules=${low.matchedRules.join(",")} skills=${low.requiredSkills.join(",")}`
  );
  assert.equal(low.roadmap, null);
  assert.ok(low.reasons.some((reason) => /low-confidence/.test(reason)));
});

test("sans faible confiance, le comportement ne change pas", () => {
  const normal = evalDesign(false);
  assert.equal(normal.reasons.some((reason) => /low-confidence/.test(reason)), false);
  assert.equal(normal.roadmap, "design");
});
