// P1 — le gate juge le fichier cible, pas seulement le prompt.
//
// Incident : traduire des libellés dans trois `lang/*.json` a exigé
// novahiz-keyword-intent, novahiz-seo-technical, novahiz-seo-onpage et
// novahiz-geo-aeo. Quatre skills sans rapport, plusieurs tours perdus. Ces
// tests verrouillent la portée par fichier : un catalogue de traduction ne
// déclenche plus les skills de contenu, une vue Blade déclenche bien le design.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  contentRulesWithoutFileCriteria,
  isTranslationCatalog,
  isUiSourcePath,
} from "../src/content-scope.ts";
import { evaluateGate } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const spec = loadSpec(repoRoot);

// A project where the quality policy is satisfied, so a P1 assertion is never
// polluted by R41/R42/R44. Real quality rules, real temp root, real disk.
function fixtureProject(): { root: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), "novahiz-p1-"));
  mkdirSync(join(root, "lang"), { recursive: true });
  mkdirSync(join(root, "resources", "views"), { recursive: true });
  mkdirSync(join(root, "node_modules", ".bin"), { recursive: true });
  writeFileSync(join(root, "package.json"), '{"name":"p1-fixture"}\n', "utf8");
  writeFileSync(join(root, ".prettierrc.json"), "{}\n", "utf8");
  writeFileSync(
    join(root, "eslint.config.mjs"),
    "export default [];\n",
    "utf8",
  );
  writeFileSync(join(root, ".oxlintrc.json"), "{}\n", "utf8");
  // The Blade view makes this a PHP stack: without a configured formatter R43
  // would legitimately add novahiz-code-quality and hide the P1 assertion.
  writeFileSync(join(root, "composer.json"), "{}\n", "utf8");
  writeFileSync(
    join(root, ".php-cs-fixer.php"),
    "<?php return (new PhpCsFixer\\Config())->setRules([]);\n",
    "utf8",
  );
  for (const bin of ["prettier", "eslint", "oxlint"]) {
    // The quality check probes the shim the platform actually runs: `.cmd` on
    // Windows, the bare name on POSIX. Writing only `.cmd` made R41/R42/R44
    // fire on Linux CI and hid the P1 assertion behind novahiz-format and
    // novahiz-code-quality.
    writeFileSync(join(root, "node_modules", ".bin", `${bin}.cmd`), "", "utf8");
    writeFileSync(join(root, "node_modules", ".bin", bin), "", "utf8");
  }
  writeFileSync(
    join(root, "lang", "en.json"),
    '{"welcome":"Welcome"}\n',
    "utf8",
  );
  writeFileSync(
    join(root, "resources", "views", "welcome.blade.php"),
    "<div>{{ $user->name }}</div>\n",
    "utf8",
  );
  return {
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

// 300 characters: above R13/R14's minChange of 200, below R17's 800, so the
// design craft rules are the only thing under test.
const DESIGN_BODY = [
  '<section class="hero">',
  "  <h1>Bienvenue</h1>",
  "  <p>Un paragraphe assez long pour depasser le seuil de deux cents caracteres et laisser les regles de design s'appliquer sans que la garde de trivialite ne les ecarte avant evaluation.</p>",
  "</section>",
].join("\n");

const CONTENT_SKILLS = [
  "novahiz-keyword-intent",
  "novahiz-seo-technical",
  "novahiz-seo-onpage",
  "novahiz-geo-aeo",
  "novahiz-wcag-audit",
  "novahiz-humanizer",
  "ui-slop-remover",
  "ui-craft-rules",
  "impeccable",
  "novahiz-wireframe",
  "novahiz-web-extract",
  "novahiz-webperf-audit",
];

const INDEX = new Set(CONTENT_SKILLS);

function gate(
  filePath: string,
  categories: string[],
  content: string,
  prompt: string,
) {
  return evaluateGate({
    tool: "edit",
    filePath,
    content,
    prompt,
    categories,
    tier: "full",
    loadedSkills: [],
    installedSkills: INDEX,
    installedIndexAvailable: true,
    spec,
  });
}

describe("P1: portee par fichier du gate", () => {
  test("un .json de traduction avec un prompt seo-geo n'exige aucune skill de contenu", () => {
    const project = fixtureProject();
    try {
      const result = gate(
        join(project.root, "lang", "en.json"),
        ["seo-geo"],
        '{"welcome":"Bienvenue","login":"Connexion"}\n',
        "traduire les libelles de l'interface en francais",
      );
      assert.deepEqual(
        result.missingSkills,
        [],
        `skills encore exigees: ${result.missingSkills.join(", ")}`,
      );
      assert.equal(
        result.roadmap,
        null,
        "la roadmap seo-geo ne doit pas s'appliquer a un catalogue de traduction",
      );
      for (const rule of [
        "R11-accessibility",
        "R12-web-extract",
        "R13-design-craft",
        "R14-impeccable",
        "R19-web-performance",
      ]) {
        assert.ok(
          !result.matchedRules.includes(rule),
          `${rule} s'est declenchee sur lang/en.json`,
        );
      }
    } finally {
      project.cleanup();
    }
  });

  test("une vue Blade avec un prompt design-ui declenche R13 et R14", () => {
    const project = fixtureProject();
    try {
      const result = gate(
        join(project.root, "resources", "views", "welcome.blade.php"),
        ["design-ui"],
        DESIGN_BODY,
        "ameliorer la mise en page de cette vue",
      );
      assert.ok(
        result.matchedRules.includes("R13-design-craft"),
        "R13 doit viser une vue Blade",
      );
      assert.ok(
        result.matchedRules.includes("R14-impeccable"),
        "R14 doit viser une vue Blade",
      );
      assert.ok(result.missingSkills.includes("novahiz-humanizer"));
      assert.ok(result.missingSkills.includes("impeccable"));
    } finally {
      project.cleanup();
    }
  });

  test("un .tsx avec un prompt design-ui declenche R13 et R14", () => {
    const project = fixtureProject();
    try {
      const result = gate(
        join(project.root, "src", "Hero.tsx"),
        ["design-ui"],
        DESIGN_BODY,
        "retravailler le hero",
      );
      assert.ok(
        result.matchedRules.includes("R13-design-craft"),
        "R13 doit viser un .tsx",
      );
      assert.ok(
        result.matchedRules.includes("R14-impeccable"),
        "R14 doit viser un .tsx",
      );
    } finally {
      project.cleanup();
    }
  });

  test("aucune regle de contenu du catalogue livre ne tire sans critere de fichier", () => {
    assert.deepEqual(contentRulesWithoutFileCriteria(spec.rules), []);
  });

  test("une regle de contenu sans critere de fichier est signalee", () => {
    const offenders = contentRulesWithoutFileCriteria([
      {
        id: "R-test-research",
        description: "x",
        when: { promptCategories: ["research"] },
        require: ["a"],
      },
      {
        id: "R-test-scoped",
        description: "x",
        when: { promptCategories: ["research"], fileClasses: ["text"] },
        require: ["b"],
      },
      {
        id: "R-test-design",
        description: "x",
        when: { promptCategories: ["design-ui"] },
        require: ["c"],
      },
    ]);
    assert.deepEqual(offenders, ["R-test-research"]);
  });

  test("les helpers de chemin distinguent catalogue, vue et surface de contenu", () => {
    assert.equal(isTranslationCatalog("laravel/lang/en.json"), true);
    assert.equal(isTranslationCatalog("src/messages/fr.json"), true);
    assert.equal(isTranslationCatalog("lang/en/messages.php"), true);
    assert.equal(isTranslationCatalog("docs/lang-guide.md"), false);
    assert.equal(isUiSourcePath("resources/views/welcome.blade.php"), true);
    assert.equal(isUiSourcePath("src/Hero.tsx"), true);
    assert.equal(isUiSourcePath("lang/en.json"), false);
  });
});
