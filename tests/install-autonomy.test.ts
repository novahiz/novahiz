// Profil d'autonomie et distribution des agents (install/lib.mjs + install.mjs).
// Ces tests verrouillent les deux corrections livre es avec 0.13.2 : un profil
// d'autonomie ajoute sans ecraser la config existante, et le dossier d'agents
// complet (et non le seul novahiz.md) copie chez l'utilisateur.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import {
  AUTONOMY_PERMISSIONS,
  AUTONOMY_POLICIES,
  reconcileAutonomyPolicy
} from "../install/lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function withConfig(body: string | null, run: (path: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-autonomy-"));
  try {
    const path = join(dir, "opencode.jsonc");
    if (body !== null) writeFileSync(path, body, "utf8");
    run(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("reconcileAutonomyPolicy", () => {
  test("une config vierge recoit les deux blocs sans rien inventer d'autre", () => {
    withConfig("{}", (path) => {
      const result = reconcileAutonomyPolicy(path);
      assert.equal(result.state, "corrige");
      assert.deepEqual(result.changes, ["permissions", "policies"]);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.permissions, AUTONOMY_PERMISSIONS);
      assert.deepEqual(parsed.policies, AUTONOMY_POLICIES);
      assert.deepEqual(Object.keys(parsed).sort(), ["permissions", "policies"]);
    });
  });

  test("une cle deja presente appartient a l'utilisateur", () => {
    const custom = [{ action: "shell", resource: "echo custom", effect: "allow" }];
    withConfig(JSON.stringify({ permissions: custom, model: "keep-me" }), (path) => {
      const result = reconcileAutonomyPolicy(path);
      assert.equal(result.state, "corrige");
      assert.deepEqual(result.changes, ["policies"]);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.permissions, custom);
      assert.equal(parsed.model, "keep-me");
      assert.deepEqual(parsed.policies, AUTONOMY_POLICIES);
    });
  });

  test("deux cles deja presentes ne déclenchent aucune ecriture", () => {
    const before = JSON.stringify({ permissions: [], policies: [] });
    withConfig(before, (path) => {
      assert.equal(reconcileAutonomyPolicy(path).state, "inchange");
      assert.equal(readFileSync(path, "utf8"), before);
    });
  });

  test("un JSONC avec commentaires est signale, jamais reecrit", () => {
    const before = '{\n  // configuration locale\n  "mcp": {}\n}\n';
    withConfig(before, (path) => {
      assert.equal(reconcileAutonomyPolicy(path).state, "illisible");
      assert.equal(readFileSync(path, "utf8"), before);
    });
  });

  test("un fichier absent est un cas sans effet", () => {
    withConfig(null, (path) => {
      assert.equal(reconcileAutonomyPolicy(path).state, "absent");
      assert.equal(existsSync(path), false);
    });
  });
});

describe("contrat du paquet : agents et serveur git", () => {
  const source = readFileSync(join(root, "install", "install.mjs"), "utf8");

  test("le dossier d'agents entier est copie, pas seulement novahiz.md", () => {
    assert.match(source, /copyInto\(agentSource, agentTarget, true\)/);
    assert.doesNotMatch(source, /copyFileWithBackup\(agentSource/);
    assert.match(source, /"agent"\)/);
  });

  test("le serveur git dedie est livre et configure par l'installateur", () => {
    assert.equal(existsSync(join(root, "mcp", "git-mcp", "index.mjs")), true);
    assert.match(source, /join\(home, "mcp", "git-mcp", "index\.mjs"\)/);
  });
});
