// Un seul proprietaire du declencheur d'auto-compaction : le plugin Novahiz.
// Le bloc `compaction` pose par l'installateur desactive donc le declencheur
// natif et les resumes d'arriere-plan, et `reconcileCompactionConfig` remplace
// l'ancienne forme auto/prune/reserved des installations existantes.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import { COMPACTION_CONFIG, reconcileCompactionConfig } from "../install/lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function withConfig(body: string | null, run: (path: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-compaction-config-"));
  try {
    const path = join(dir, "opencode.jsonc");
    if (body !== null) writeFileSync(path, body, "utf8");
    run(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("COMPACTION_CONFIG", () => {
  test("desactive le declencheur natif et les resumes d'arriere-plan", () => {
    assert.equal(COMPACTION_CONFIG.auto, false);
    assert.equal(COMPACTION_CONFIG.background, false);
    assert.deepEqual(COMPACTION_CONFIG.keep, { tokens: 15000 });
    assert.equal("prune" in COMPACTION_CONFIG, false);
    assert.equal("reserved" in COMPACTION_CONFIG, false);
  });
});

describe("reconcileCompactionConfig", () => {
  test("un bloc absent est ecrit en forme V2 sans toucher au reste", () => {
    withConfig('{"mcp":{"games":{}}}\n', (path) => {
      const result = reconcileCompactionConfig(path);
      assert.equal(result.state, "corrige");
      assert.deepEqual(result.changes, ["compaction"]);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.compaction, COMPACTION_CONFIG);
      assert.deepEqual(parsed.mcp.games, {});
    });
  });

  test("l'ancienne forme auto/prune/reserved est remplacee", () => {
    withConfig('{"compaction":{"auto":true,"prune":true,"reserved":10000}}\n', (path) => {
      const result = reconcileCompactionConfig(path);
      assert.equal(result.state, "corrige");
      const change = result.changes?.[0] ?? "";
      assert.match(change, /ancienne forme/);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.compaction, COMPACTION_CONFIG);
    });
  });

  test("un bloc V2 ecrit par l'utilisateur n'est jamais touche", () => {
    const body = '{"compaction":{"auto":true,"keep":{"tokens":5000}}}\n';
    withConfig(body, (path) => {
      assert.equal(reconcileCompactionConfig(path).state, "inchange");
      assert.equal(readFileSync(path, "utf8"), body);
    });
  });

  test("un JSONC commente n'est pas reecrit et un fichier absent est sans effet", () => {
    const body = '{\n  // config locale\n  "compaction": {}\n}\n';
    withConfig(body, (path) => {
      assert.equal(reconcileCompactionConfig(path).state, "illisible");
      assert.equal(readFileSync(path, "utf8"), body);
    });
    withConfig(null, (path) => {
      assert.equal(reconcileCompactionConfig(path).state, "absent");
      assert.equal(existsSync(path), false);
    });
  });
});

describe("contrat installateur : bloc compaction", () => {
  const source = readFileSync(join(root, "install", "install.mjs"), "utf8");

  test("la config neuve utilise COMPACTION_CONFIG et aucun ancien bloc", () => {
    assert.match(source, /"compaction": COMPACTION_CONFIG/);
    assert.doesNotMatch(source, /"prune": true/);
    assert.doesNotMatch(source, /"reserved": 10000/);
  });

  test("une config existante passe par reconcileCompactionConfig", () => {
    assert.match(source, /reconcileCompactionConfig\(configPath\)/);
  });
});
