import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { applyRoadmapPrecedence, classify } from "../src/classify.ts";
import { isSafeRegexPattern } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const spec = loadSpec(repoRoot);

test("les motifs ReDoS imbriqués sont refusés avant compilation", () => {
  for (const pattern of ["(a+)+", "(a*)*", "(a|aa)+", "(a{1,100})+", "((a+)+)+"]) {
    assert.equal(isSafeRegexPattern(pattern), false, pattern);
  }
  assert.equal(isSafeRegexPattern("\\d+"), true);
  assert.equal(isSafeRegexPattern("^fix\\s+"), true);
});

test("la catégorie o2switch-cpanel est supersedée par o2switch", () => {
  const result = applyRoadmapPrecedence([
    { id: "o2switch", score: 0.9, confidence: 0.9, margin: 0.3, terms: [], negatives: [], pathSignals: [] },
    { id: "o2switch-cpanel", score: 0.6, confidence: 0.6, margin: 0.1, terms: [], negatives: [], pathSignals: [] }
  ]);
  assert.deepEqual(result.active.map((entry) => entry.id), ["o2switch"]);
  assert.ok(result.superseded.includes("o2switch-cpanel"));
});

test("classify n'annonce que les skills de la catégorie primaire", () => {
  const result = classify(spec, "corriger le gate et le supabase client", { files: ["src/gate.ts"] });
  const primary = result.categories[0];
  assert.ok(primary);
  const category = spec.categories.find((entry) => entry.id === primary.id);
  assert.ok(category);
  const expected = (category.roadmap?.steps ?? []).flatMap((step) => step.requireSkills ?? []);
  for (const skill of result.requiredSkills) {
    assert.ok(expected.includes(skill), `${skill} n'appartient pas à la catégorie primaire ${primary.id}`);
  }
});
