// Profil d'autonomie et distribution des agents (install/lib.mjs + install.mjs).
// Ces tests verrouillent les deux corrections livre es avec 0.13.2 : un profil
// d'autonomie ajoute sans ecraser la config existante, et le dossier d'agents
// complet (et non le seul novahiz.md) copie chez l'utilisateur.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import {
  AUTONOMY_PERMISSIONS,
  AUTONOMY_POLICIES,
  reconcileAutonomyPolicy
} from "../install/lib.mjs";
import { grantsQuestionIn } from "../src/commands/doctor.ts";
import { manifestHealth, writeManifest } from "../src/manifest.ts";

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

  test("le lockfile est livre sous un alias, npm ne le publiant pas", () => {
    assert.equal(existsSync(join(root, "novahiz-package-lock.json")), true);
    assert.match(source, /"novahiz-package-lock\.json"/);
    assert.match(source, /item === "novahiz-package-lock\.json" \? "package-lock\.json"/);
  });

  test("le CLI installe par le script officiel est detecte hors PATH", () => {
    assert.match(source, /harnessCliPresent\(name\)/);
  });

  test("un seul agent primaire est livre : l'orchestrateur a ete fusionne", () => {
    const agentDir = join(root, "adapters", "opencode", "agent");
    assert.equal(existsSync(join(agentDir, "novahiz-orchestrator.md")), false);
    const agent = readFileSync(join(agentDir, "novahiz.md"), "utf8");
    for (const worker of [
      "novahiz-executor",
      "novahiz-researcher",
      "novahiz-reviewer",
      "novahiz-verifier",
      "novahiz-docs-auditor"
    ]) {
      assert.match(agent, new RegExp(`resource: ${worker}`));
    }
    assert.match(agent, /permissions:/);
    assert.doesNotMatch(agent, /^permission:/m);
    assert.doesNotMatch(agent, /^temperature:/m);
    const retired = JSON.parse(readFileSync(join(root, "install", "retired.json"), "utf8"));
    assert.ok(retired.files.some((entry: { path: string }) => entry.path.endsWith("novahiz-orchestrator.md")));
  });

  test("l'agent Lea est livre comme sous-agent de Novahiz, avec des permissions V2 ordonnees", () => {
    // Git peut livrer le fichier en CRLF sur Windows : normaliser avant les regex.
    const lea = readFileSync(join(root, "adapters", "opencode", "agent", "lea.md"), "utf8").replace(/\r\n/g, "\n");
    assert.match(lea, /^description:.*[Ll]ea/m);
    assert.match(lea, /^mode: subagent/m);
    assert.match(lea, /- action: question\n\s+resource: "\*"\n\s+effect: deny/);
    assert.match(lea, /Validations requises/);
    assert.match(lea, /browser_navigate/);
    assert.doesNotMatch(lea, /^permission:\n\s+question:/m);
    // Le primaire doit pouvoir l'appeler.
    const novahiz = readFileSync(join(root, "adapters", "opencode", "agent", "novahiz.md"), "utf8").replace(/\r\n/g, "\n");
    assert.match(novahiz, /resource: lea\n\s+effect: allow/);
  });

  test("un fichier retire n'est pas une derive du manifeste natif", () => {
    const dir = mkdtempSync(join(tmpdir(), "novahiz-manifest-retired-"));
    try {
      const agentDir = join(dir, "adapters", "opencode", "agent");
      mkdirSync(agentDir, { recursive: true });
      writeFileSync(join(agentDir, "old-agent.md"), "contenu publie", "utf8");
      writeManifest(dir);
      rmSync(join(agentDir, "old-agent.md"));
      assert.equal(manifestHealth(dir).ok, false);
      const health = manifestHealth(dir, ["adapters/opencode/agent/old-agent.md"]);
      assert.equal(health.ok, true);
      assert.match(health.detail, /1 retired/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("le nettoyage retire aussi la copie configDir d'un agent retire", () => {
    assert.match(source, /join\(configDir, "agent", name\)/);
    assert.match(source, /normalisedSha256\(readFileSync\(target\)\)/);
  });

  test("le doctor reconnait la permission question en V1 et en V2", () => {
    assert.equal(grantsQuestionIn("permission:\n  question: allow\n"), true);
    assert.equal(
      grantsQuestionIn('permissions:\n  - action: question\n    resource: "*"\n    effect: allow\n'),
      true
    );
    assert.equal(
      grantsQuestionIn('permissions:\n  - action: question\n    resource: "*"\n    effect: deny\n'),
      false
    );
  });
});
