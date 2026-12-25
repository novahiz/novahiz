import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import { classify } from "../src/classify.ts";
import { evaluateGate } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";
import {
  buildVersionLayer,
  detectThreeVersion,
  locateThreeSkill,
  readLayerMeta,
  syncThreeLayer,
  threeLayerStatus,
  VERSION_BEGIN,
  VERSION_END
} from "../src/threejs.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const spec = loadSpec(repoRoot);
const localThree = "C:/Users/novah/Documents/GitHub/efficace-concept";
const reference = join(homedir(), "AppData", "Local", "Temp", "opencode", "threejs-skills-audit");

describe("classification threejs", () => {
  test("a 3D prompt selects threejs and demands the Novahiz-authored router skill", () => {
    const result = classify(spec, "Corrige le shader WebGL de mon projet Three.js avec R3F");
    assert.equal(result.primary, "threejs");
    assert.ok(result.requiredSkills.includes("novahiz-threejs"));
  });

  test("path signals classify a 3D asset even when the prompt is silent", () => {
    const result = classify(spec, "ajuste ce fichier", { files: ["src/models/helmet.glb", "src/shaders/sky.glsl"] });
    const three = result.categories.find((entry) => entry.id === "threejs");
    assert.ok(three, `threejs attendu, obtenu : ${result.categories.map((c) => c.id).join(", ")}`);
    assert.ok(three.pathSignals.some((signal) => signal.includes("3D asset path")));
  });

  test("a three-column CSS layout is not mistaken for Three.js", () => {
    const result = classify(spec, "Cree une grille CSS a trois colonnes pour la page de connexion");
    assert.equal(result.primary, "design-ui");
    assert.ok(!result.categories.some((entry) => entry.id === "threejs"));
  });

  test("R55-threejs is present and enforces the router skill", () => {
    const rule = spec.rules.find((entry) => entry.id === "R55-threejs");
    assert.ok(rule, "R55-threejs must exist in catalog/rules.json");
    assert.deepEqual(rule.require, ["novahiz-threejs"]);
    assert.ok(rule.when.promptCategories?.includes("threejs"));
  });

  test("the gate blocks a 3D edit until novahiz-threejs is loaded", () => {
    const base = {
      tool: "edit",
      filePath: join(repoRoot, "src", "scene.ts"),
      content: "x".repeat(400),
      tier: "full" as const,
      categories: ["threejs"],
      installedIndexAvailable: true
    };
    const blocked = evaluateGate({ ...base, loadedSkills: [], installedSkills: new Set<string>(), spec });
    assert.equal(blocked.allow, false);
    assert.ok(blocked.missingSkills.includes("novahiz-threejs"));
    // Load every deterministic requirement the block reported, including the
    // router: the gate must then allow the same edit.
    const loaded = [...new Set([...blocked.missingSkills, "novahiz-threejs"])];
    const allowed = evaluateGate({
      ...base,
      loadedSkills: loaded,
      installedSkills: new Set(loaded),
      spec
    });
    assert.equal(allowed.allow, true, `still missing: ${allowed.missingSkills.join(", ")}`);
  });
});

describe("versioned layer generation", () => {
  test("the catalogue exposes the router and the two stable core skills", () => {
    const category = spec.categories.find((entry) => entry.id === "threejs");
    assert.ok(category);
    assert.deepEqual(category.defaultSkills, [
      "novahiz-threejs",
      "novahiz-threejs-performance",
      "novahiz-threejs-lifecycle"
    ]);
    for (const name of category.defaultSkills) {
      assert.ok(existsSync(join(repoRoot, "skills", name, "SKILL.md")), `${name} SKILL.md present`);
      assert.ok(existsSync(join(repoRoot, "skills", name, "evals.json")), `${name} evals.json present`);
    }
  });

  test("the router ships with version markers and a non-generated placeholder", () => {
    const text = readFileSync(join(repoRoot, "skills", "novahiz-threejs", "SKILL.md"), "utf8");
    assert.ok(text.includes(VERSION_BEGIN) && text.includes(VERSION_END));
    assert.ok(!text.includes("generatedAt:"), "no generated layer is committed to the repo");
    assert.ok(!text.includes(homedir().replace(/\\/g, "/")), "no machine path in the shipped skill");
  });

  test("sync succeeds against a real installed three package and is idempotent", () => {
    if (!existsSync(localThree)) return; // dev machine fixture, absent on CI
    const dir = mkdtempSync(join(tmpdir(), "threejs-home-"));
    try {
      mkdirSync(join(dir, "skills", "novahiz-threejs"), { recursive: true });
      writeFileSync(
        join(dir, "skills", "novahiz-threejs", "SKILL.md"),
        readFileSync(join(repoRoot, "skills", "novahiz-threejs", "SKILL.md"), "utf8"),
        "utf8"
      );
      const homeSpec = loadSpec(dir);
      assert.equal(locateThreeSkill(homeSpec), join(dir, "skills", "novahiz-threejs", "SKILL.md"));
      const first = syncThreeLayer(localThree, homeSpec);
      assert.equal(first.ok, true);
      assert.equal(first.state, "corrige");
      assert.equal(first.version, "0.188.0");
      assert.ok(first.exportsChecked > 1000);
      assert.ok(first.addonsChecked > 100);
      assert.ok(first.deprecations.length > 0);
      const second = syncThreeLayer(localThree, homeSpec);
      assert.equal(second.state, "inchange");
      assert.equal(readLayerMeta(join(dir, "skills", "novahiz-threejs", "SKILL.md"))?.version, "0.188.0");
      const status = threeLayerStatus(localThree, homeSpec);
      assert.equal(status.upToDate, true);
      const layer = readFileSync(join(dir, "skills", "novahiz-threejs", "SKILL.md"), "utf8");
      assert.ok(!layer.includes(homedir().replace(/\\/g, "/")), "no absolute machine path in generated layer");
      assert.ok(layer.includes("HDRLoader.js"), "addon loaders resolved as addons, not core");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("sync fails closed when no three package is installed", () => {
    const dir = mkdtempSync(join(tmpdir(), "threejs-empty-"));
    try {
      mkdirSync(join(dir, "skills", "novahiz-threejs"), { recursive: true });
      writeFileSync(
        join(dir, "skills", "novahiz-threejs", "SKILL.md"),
        readFileSync(join(repoRoot, "skills", "novahiz-threejs", "SKILL.md"), "utf8"),
        "utf8"
      );
      const report = buildVersionLayer(dir);
      assert.equal(report.ok, false);
      assert.ok(report.errors.some((line) => line.includes("no installed three package")));
      const sync = syncThreeLayer(dir, loadSpec(dir));
      assert.equal(sync.state, "verification-failed");
      assert.equal(detectThreeVersion(dir), null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("zero plagiarism", () => {
  test("authored skills share no 8-gram with the audited third-party corpus", () => {
    if (!existsSync(reference)) return; // temporary audit directory, dev machine only
    for (const name of ["novahiz-threejs", "novahiz-threejs-performance", "novahiz-threejs-lifecycle"]) {
      const run = spawnSync(process.execPath, ["scripts/threejs-originality.mjs", join("skills", name), reference], {
        cwd: repoRoot,
        encoding: "utf8"
      });
      assert.equal(run.status, 0, `${name}: ${run.stdout} ${run.stderr}`);
      const result = JSON.parse(run.stdout);
      assert.equal(result.verdict, "PASS", `${name}: ${JSON.stringify(result)}`);
      assert.equal(result.sharedGrams, 0, `${name}: no shared prose`);
    }
  });
});
