import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { evaluateGate } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";
import { checkTool, detectStack, qualityCheck, qualityInit } from "../src/quality.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const spec = loadSpec(repoRoot);

function tempProject(withDeps: boolean): string {
  const root = mkdtempSync(join(tmpdir(), "novahiz-quality-"));
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify(
      withDeps
        ? { name: "probe", devDependencies: { prettier: "3.10.2", eslint: "9.0.0", oxlint: "1.96.0" } }
        : { name: "probe" },
      null,
      2
    )
  );
  writeFileSync(join(root, "app.tsx"), "export const Probe = () => <div>probe</div>;\n");
  return root;
}

test("détection de stack et outils requis", () => {
  const root = tempProject(false);
  try {
    const stack = detectStack(root);
    assert.ok(stack.includes("js"));
    assert.ok(stack.includes("ts"));
    assert.ok(stack.includes("react"));
    const report = qualityCheck(root);
    assert.ok(report.tools.some((tool) => tool.id === "prettier"));
    assert.ok(report.tools.some((tool) => tool.id === "eslint"));
    assert.equal(report.ready, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("qualityInit écrit la configuration sans installer", () => {
  const root = tempProject(false);
  try {
    const result = qualityInit(root);
    for (const name of [".prettierrc.json", ".prettierignore", ".editorconfig", ".novahiz/quality.json"]) {
      assert.ok(result.written.includes(name), `${name} doit être écrit`);
    }
    assert.ok(result.installCommands.some((command) => command.includes("prettier")));
    assert.equal(checkTool(root, "prettier").configured, true);
    assert.equal(checkTool(root, "prettier").ready, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("un projet configuré et dépendant est conforme", () => {
  const root = tempProject(true);
  try {
    qualityInit(root);
    writeFileSync(join(root, "eslint.config.mjs"), "export default [];\n");
    const report = qualityCheck(root);
    assert.ok(report.ready, JSON.stringify(report.tools));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("R41 exige novahiz-format quand Prettier manque", () => {
  const root = tempProject(false);
  qualityInit(root);
  try {
    const requiredSkills = new Set(["novahiz-format", "novahiz-code-quality"]);
    const blocked = evaluateGate({
      tool: "edit",
      filePath: join(root, "app.tsx"),
      content: "x".repeat(400),
      categories: ["code"],
      loadedSkills: [],
      installedSkills: requiredSkills,
      installedIndexAvailable: true,
      spec
    });
    assert.ok(blocked.requiredSkills.includes("novahiz-format"), JSON.stringify(blocked.requiredSkills));

    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ name: "probe", devDependencies: { prettier: "3.10.2", eslint: "9.0.0", oxlint: "1.96.0" } })
    );
    writeFileSync(join(root, "eslint.config.mjs"), "export default [];\n");
    const clean = evaluateGate({
      tool: "edit",
      filePath: join(root, "app.tsx"),
      content: "x".repeat(400),
      categories: ["code"],
      loadedSkills: [],
      installedSkills: requiredSkills,
      installedIndexAvailable: true,
      spec
    });
    assert.ok(!clean.requiredSkills.includes("novahiz-format"), JSON.stringify(clean.requiredSkills));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
