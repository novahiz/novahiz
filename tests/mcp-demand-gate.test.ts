// MCP demand in the gate (2026-12-21): when a capability's server is switched
// off in the project config, the related work must load the gate doctrine
// first (and turn the server on) instead of silently working without it.
//
// The gate stays a pure function: the caller passes the project's effective
// MCP state (opencode.json) as `mcpEnabled`. Unknown state never blocks.

import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { evaluateGate } from "../src/gate.ts";
import { loadSpec } from "../src/spec.ts";

// The repository's own catalog, not the installed home: the rule under test
// ships with this tree.
const repoRoot = resolve(fileURLToPath(import.meta.url), "..", "..");
const spec = loadSpec(repoRoot);
const emptyIndex = new Set<string>();

function input(overrides: Record<string, unknown> = {}) {
  return {
    spec,
    tool: "edit",
    filePath: "C:/Users/demo/proj/src/hero.tsx",
    content: "export const Hero = () => null;\n",
    prompt: "fais un rendu video",
    categories: ["studio"],
    loadedSkills: [],
    installedSkills: emptyIndex,
    installedIndexAvailable: false,
    ...overrides,
  } as Parameters<typeof evaluateGate>[0];
}

test("le catalogue porte R54 avec un selecteur mcpDisabled", () => {
  const rule = spec.rules.find((entry) => entry.id === "R54-mcp-demand");
  assert.ok(rule, "R54-mcp-demand absent du catalogue");
  assert.deepEqual(rule.when.mcpDisabled, ["playwright", "novahiz-studio"]);
  assert.ok(rule.require.includes("novahiz-gate"));
});

test("un serveur MCP desactive declenche R54 et exige novahiz-gate", () => {
  const result = evaluateGate(input({ mcpEnabled: { playwright: false } }));
  assert.ok(result.matchedRules.includes("R54-mcp-demand"), `regles: ${result.matchedRules.join(", ")}`);
  assert.ok(result.missingSkills.includes("novahiz-gate"), `manquantes: ${result.missingSkills.join(", ")}`);
  assert.ok(result.reasons.some((reason) => /MCP server disabled for this project: playwright/.test(reason)), result.reasons.join(" | "));
});

test("un serveur actif ou inconnu ne declenche pas R54", () => {
  for (const mcpEnabled of [{ playwright: true }, {}, { "agent-desktop": false }]) {
    const result = evaluateGate(input({ mcpEnabled }));
    assert.ok(!result.matchedRules.includes("R54-mcp-demand"), `mcpEnabled=${JSON.stringify(mcpEnabled)}`);
  }
});

test("R54 ne s'applique qu'aux domaines concernes", () => {
  const result = evaluateGate(
    input({ prompt: "corrige une faute de frappe", categories: ["code"], mcpEnabled: { playwright: false } })
  );
  assert.ok(!result.matchedRules.includes("R54-mcp-demand"));
});

test("le studio desactive declenche R54 sur une tache studio", () => {
  const result = evaluateGate(
    input({ prompt: "fais un rendu video", categories: ["studio"], mcpEnabled: { "novahiz-studio": false } })
  );
  assert.ok(result.matchedRules.includes("R54-mcp-demand"));
  assert.ok(result.reasons.some((reason) => /novahiz-studio/.test(reason)));
});
