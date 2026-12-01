import { describe, test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { classify } from "../src/classify.ts";
import { evaluateGate, projectRootOf } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";
import { projectSkillRoots, readSkillIdsFromRoots } from "../src/catalog.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const spec = loadSpec(repoRoot);

const GLOBAL_INDEX = new Set([
  "novahiz-plan",
  "novahiz-clarify",
  "novahiz-task",
  "novahiz-analyse",
  "novahiz-implement",
  "novahiz-converge",
  "novahiz-code-review"
]);

const roots: string[] = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** Temp Laravel project: `.git` and optionally `artisan` mark the root. */
function makeProject(opts: { artisan: boolean; boostSkill: boolean }): string {
  const root = mkdtempSync(join(tmpdir(), "novahiz-laravel-gate-"));
  roots.push(root);
  mkdirSync(join(root, ".git"));
  if (opts.artisan) writeFileSync(join(root, "artisan"), "#!/usr/bin/env php\n");
  const controllerDir = join(root, "app", "Http", "Controllers");
  mkdirSync(controllerDir, { recursive: true });
  writeFileSync(join(controllerDir, "UserController.php"), "<?php\n");
  if (opts.boostSkill) {
    const skillDir = join(root, ".agents", "skills", "laravel-best-practices");
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(
      join(skillDir, "SKILL.md"),
      "---\nname: laravel-best-practices\ndescription: Laravel best practices test fixture\n---\n"
    );
  }
  return root;
}

function gate(file: string, loaded: string[] = []) {
  return evaluateGate({
    tool: "edit",
    filePath: file,
    content: "<?php\n",
    prompt: "ajoute un contrôleur Laravel",
    categories: ["laravel"],
    loadedSkills: loaded,
    installedSkills: GLOBAL_INDEX,
    installedIndexAvailable: true,
    tier: "trivial",
    spec
  });
}

describe("Laravel integration", () => {
  test("the laravel category ships in the catalogue", () => {
    const category = spec.categories.find((entry) => entry.id === "laravel");
    assert.ok(category, "laravel category missing from catalog/categories.json");
    assert.deepEqual(category!.defaultSkills, ["laravel-best-practices"]);
    const ids = category!.roadmap?.steps.map((step) => step.id) ?? [];
    for (const id of ["plan", "clarify", "tasks", "analyse", "implement", "converge", "review"]) {
      assert.ok(ids.includes(id), `laravel roadmap is missing the ${id} step`);
    }
  });

  test("classify routes a Laravel/Blade prompt to laravel", () => {
    const result = classify(spec, "Ajouter un contrôleur Laravel et une vue Blade");
    assert.equal(result.primary, "laravel");
  });

  test("a blade file carries a laravel path signal", () => {
    const result = classify(spec, "modifie le rendu", { files: ["resources/views/users/index.blade.php"] });
    assert.ok(result.categories.some((entry) => entry.id === "laravel"));
  });

  test("R21-laravel ships with the artisan project selector", () => {
    const rule = spec.rules.find((entry) => entry.id === "R21-laravel");
    assert.ok(rule, "R21-laravel missing from catalog/rules.json");
    assert.deepEqual(rule!.require, ["laravel-best-practices"]);
    assert.deepEqual(rule!.when.projectGlobs, ["artisan"]);
    assert.ok(rule!.when.pathGlobs?.includes("**/*.php"));
  });

  test("projectRootOf recognises a Laravel project by the artisan file", () => {
    const root = makeProject({ artisan: true, boostSkill: false });
    assert.equal(projectRootOf(join(root, "app", "Http", "Controllers", "UserController.php")), root);
  });

  test("project skill roots and ids are read without the global index", () => {
    const root = makeProject({ artisan: true, boostSkill: true });
    const ids = readSkillIdsFromRoots(projectSkillRoots(root));
    assert.ok(ids.has("laravel-best-practices"));
  });

  test("R21 requires laravel-best-practices and finds it in .agents/skills", () => {
    const root = makeProject({ artisan: true, boostSkill: true });
    const file = join(root, "app", "Http", "Controllers", "UserController.php");
    const result = gate(file);
    assert.ok(result.matchedRules.includes("R21-laravel"));
    assert.ok(result.requiredSkills.includes("laravel-best-practices"));
    assert.ok(result.missingSkills.includes("laravel-best-practices"));
    assert.ok(!result.presentButMissingOnDisk.includes("laravel-best-practices"));
  });

  test("loading laravel-best-practices unblocks the edit", () => {
    const root = makeProject({ artisan: true, boostSkill: true });
    const file = join(root, "app", "Http", "Controllers", "UserController.php");
    assert.equal(gate(file, ["laravel-best-practices"]).allow, true);
  });

  test("R21 stays inactive when the project has no artisan file", () => {
    const root = makeProject({ artisan: false, boostSkill: true });
    const file = join(root, "app", "Http", "Controllers", "UserController.php");
    const result = gate(file);
    assert.ok(!result.matchedRules.includes("R21-laravel"));
    assert.ok(!result.requiredSkills.includes("laravel-best-practices"));
  });

  test("R3-supabase keeps only Supabase paths", () => {
    const rule = spec.rules.find((entry) => entry.id === "R3-supabase");
    assert.ok(rule, "R3-supabase missing from catalog/rules.json");
    assert.deepEqual(rule!.when.pathGlobs, ["**/supabase/**"]);
  });

  test("R3-supabase does not apply to Laravel migrations", () => {
    const root = makeProject({ artisan: true, boostSkill: true });
    const file = join(root, "database", "migrations", "2026_11_29_000000_create_users_table.php");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "<?php\n");
    const result = gate(file, ["laravel-best-practices"]);
    assert.ok(!result.matchedRules.includes("R3-supabase"));
  });
});
