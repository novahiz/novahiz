// Intégration de novahiz-skill-inspector : catégorie, roadmap, règles de gate,
// contrat de skill et classification. Sans ces tests, une règle peut exister
// dans le catalogue sans jamais être déclenchée.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));
const categories = readJson("catalog/categories.json");
const rules = readJson("catalog/rules.json");
const category = categories.find((entry: { id: string }) => entry.id === "skill-security");

describe("novahiz-skill-inspector : intégration", () => {
  test("la catégorie skill-security porte une roadmap dédiée", () => {
    assert.ok(category, "catégorie absente du catalogue");
    assert.equal(category.roadmap.id, "skill-audit");
    assert.deepEqual(category.roadmap.steps.map((step: { id: string }) => step.id), [
      "inventory",
      "static-scan",
      "triage",
      "decision",
      "verify",
    ]);
    assert.equal(category.roadmap.steps.at(-1).kind, "verify");
    assert.ok(category.defaultSkills.includes("novahiz-skill-inspector"));
  });

  test("la catégorie couvre les déclencheurs utiles", () => {
    for (const keyword of ["skillspector", "scan skill", "mcp", "prompt injection", "baseline"]) {
      assert.ok(category.keywords.includes(keyword), `mot-clé manquant : ${keyword}`);
    }
  });

  test("les quatre règles de gate sont présentes et exigeantes", () => {
    for (const id of ["R45-skill-audit", "R46-skill-install", "R47-scan-completeness", "R48-baseline-review"]) {
      const rule = rules.find((entry: { id: string }) => entry.id === id);
      assert.ok(rule, `règle absente : ${id}`);
      assert.ok(rule.description.length > 30, `description trop courte : ${id}`);
      assert.ok(rule.require.includes("novahiz-skill-inspector"), `inspecteur requis manquant : ${id}`);
      assert.deepEqual(rule.when.match, "any");
    }
    assert.ok(rules.find((entry: { id: string }) => entry.id === "R46-skill-install").when.promptCategories.includes("skill-security"));
    assert.ok(rules.find((entry: { id: string }) => entry.id === "R48-baseline-review").when.pathGlobs.some((glob: string) => glob.includes("baseline")));
  });

  test("le SKILL.md respecte le contrat skill-craft", () => {
    const path = join(root, "skills", "novahiz-skill-inspector", "SKILL.md");
    // Un checkout Windows (core.autocrlf) livre le fichier en CRLF : les
    // ancres ^...$ du contrat ne doivent pas échouer sur un \r final.
    const source = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
    const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    assert.ok(match, "frontmatter absent");
    const frontmatter = match[1];
    assert.match(frontmatter, /^name: novahiz-skill-inspector$/m);
    assert.match(frontmatter, /^license: Apache-2\.0$/m);
    const description = frontmatter.match(/^description: (.*)$/m)?.[1] ?? "";
    assert.ok(description.length > 80 && description.length <= 1024, `description : ${description.length} caracteres`);
    assert.ok(match[2].split(/\r?\n/).length <= 500, "corps trop long");
  });

  test("le skill documente la complétude, les baselines v2 et l'injection indirecte", () => {
    const source = readFileSync(join(root, "skills", "novahiz-skill-inspector", "SKILL.md"), "utf8");
    for (const token of ["execution_successful", "is_complete", "baseline v2", "injection indirecte", "--recursive", "OWASP"]) {
      assert.ok(source.includes(token), `section manquante : ${token}`);
    }
    assert.doesNotMatch(source, /`--recursive` pour un dossier de plusieurs skills, `--baseline`/);
  });

  test("les evals et la référence OWASP sont présents", () => {
    const evals = readJson("skills/novahiz-skill-inspector/evals.json");
    assert.equal(evals.skill_name, "novahiz-skill-inspector");
    assert.ok(evals.evals.length >= 3);
    for (const item of evals.evals) {
      assert.ok(item.prompt && item.expected_output && item.expectations.length > 0);
    }
    const reference = readFileSync(join(root, "skills", "novahiz-skill-inspector", "references", "owasp-mapping.md"), "utf8");
    for (let i = 1; i <= 10; i++) {
      assert.ok(reference.includes(`ASI${String(i).padStart(2, "0")}`), `ASI${i} absent`);
    }
  });

  test("le script de verdict est appelable et refuse un rapport illisible", () => {
    const script = join(root, "scripts", "skill-report-verdict.mjs");
    assert.equal(existsSync(script), true);
    const result = spawnSync(process.execPath, [script], { encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 2);
    assert.equal(JSON.parse(result.stdout).verdict, "REJECT");
  });

  test("le classifier route un audit de skill vers la nouvelle catégorie", () => {
    const node = process.execPath;
    const cli = join(root, "src", "cli.ts");
    const result = spawnSync(
      node,
      ["--experimental-strip-types", cli, "classify", "est-ce que ce skill est sur avant de l'installer ?"],
      { encoding: "utf8", windowsHide: true },
    );
    assert.equal(result.status, 0, result.stderr.slice(0, 400));
    const classified = JSON.parse(result.stdout);
    assert.ok(
      classified.categories.some((entry: { id: string }) => entry.id === "skill-security"),
      `catégories obtenues : ${JSON.stringify(classified.categories)}`,
    );
    assert.ok((classified.requiredSkills ?? []).includes("novahiz-skill-inspector"));
  });
});
