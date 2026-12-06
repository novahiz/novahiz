// Verdict deterministe : prouver que la complétude et les constats priment
// sur le score et sur la phrase "SAFE" du rapport.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { after, describe, test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "scripts", "skill-report-verdict.mjs");
const sandbox = mkdtempSync(join(homedir(), ".novahiz-verdict-test-"));

function run(report: unknown, args: string[] = []) {
  const path = join(sandbox, `report-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(path, typeof report === "string" ? report : JSON.stringify(report), "utf8");
  const result = spawnSync(process.execPath, [script, path, ...args], { encoding: "utf8", windowsHide: true });
  return { status: result.status, stdout: result.stdout ?? "", json: JSON.parse(result.stdout || "{}") };
}

function safeReport(overrides = {}) {
  return {
    execution_successful: true,
    analysis_completeness: { status: "complete", is_complete: true },
    risk_assessment: { score: 5, severity: "LOW", recommendation: "SAFE" },
    issues: [],
    suppressed_count: 0,
    llm_used: false,
    scan_mode: "static",
    ...overrides,
  };
}

after(() => rmSync(sandbox, { recursive: true, force: true }));

describe("skill-report-verdict", () => {
  test("un rapport complet et propre donne APPROVE avec le code 0", () => {
    const r = run(safeReport());
    assert.equal(r.status, 0);
    assert.equal(r.json.verdict, "APPROVE");
    assert.equal(r.json.evidence.isComplete, true);
  });

  test("un rapport incomplet passe en CAUTION meme avec un score de 0", () => {
    const r = run(safeReport({ analysis_completeness: { status: "partial", is_complete: false }, risk_assessment: { score: 0 } }));
    assert.equal(r.status, 1);
    assert.equal(r.json.verdict, "CAUTION");
    assert.match(r.json.reasons.join(" "), /incomplete/i);
  });

  test("un champ de completion absent est refuse fail-closed", () => {
    const r = run({ execution_successful: true, risk_assessment: { score: 0 }, issues: [] });
    assert.equal(r.status, 2);
    assert.equal(r.json.verdict, "REJECT");
    assert.match(r.json.reasons.join(" "), /is_complete absent/);
  });

  test("un score superieur a 50 est refuse", () => {
    const r = run(safeReport({ risk_assessment: { score: 78 } }));
    assert.equal(r.status, 2);
    assert.equal(r.json.verdict, "REJECT");
  });

  test("un constat CRITICAL actif est refuse", () => {
    const r = run(safeReport({ issues: [{ severity: "CRITICAL", rule: "AST1" }] }));
    assert.equal(r.status, 2);
    assert.match(r.json.reasons.join(" "), /CRITICAL/);
  });

  test("un constat HIGH actif exige une derogation humaine", () => {
    const r = run(safeReport({ issues: [{ severity: "HIGH", rule: "E2" }] }));
    assert.equal(r.status, 2);
    assert.match(r.json.reasons.join(" "), /derogation humaine/);
  });

  test("un constat supprime par baseline ne suffit pas a approuver", () => {
    const r = run(safeReport({ suppressed_count: 3 }));
    assert.equal(r.status, 1);
    assert.match(r.json.reasons.join(" "), /baseline a revoir/);
  });

  test("--require-llm refuse un scan purement statique", () => {
    const r = run(safeReport(), ["--require-llm"]);
    assert.equal(r.status, 1);
    assert.match(r.json.reasons.join(" "), /semantique demandee/);
  });

  test("un rapport avec llm_used true satisfait --require-llm", () => {
    const r = run(safeReport({ llm_used: true, scan_mode: "llm" }), ["--require-llm"]);
    assert.equal(r.status, 0);
    assert.equal(r.json.evidence.llmUsed, true);
  });

  test("un contenu principal non pris en charge est fatal", () => {
    const r = run(safeReport({ analysis_completeness: { status: "complete", is_complete: true, reasons: ["unsupported_primary_content"] } }));
    assert.equal(r.status, 2);
    assert.match(r.json.reasons.join(" "), /non pris en charge/);
  });

  test("un JSON invalide est refuse, sans exception non gerée", () => {
    const r = run("{ pas du json");
    assert.equal(r.status, 2);
    assert.equal(r.json.verdict, "REJECT");
    assert.match(r.json.reasons.join(" "), /illisible/);
  });

  test("sans argument, le script refuse au lieu de deviner", () => {
    const result = spawnSync(process.execPath, [script], { encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 2);
    assert.equal(JSON.parse(result.stdout).verdict, "REJECT");
  });
});
