// Entree MCP skillspector portee par l'installateur. Tests unitaires sur les
// helpers, contrat source sur install.mjs, et runs reels avec manifest garde.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { after, before, describe, test } from "node:test";

import { reconcileSkillspectorMcp, skillspectorCommand } from "../install/lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const installer = join(root, "install", "install.mjs");
const manifestPath = join(root, ".novahiz-install.json");
const manifestBackup = existsSync(manifestPath) ? readFileSync(manifestPath) : null;
const sandbox = mkdtempSync(join(homedir(), ".novahiz-mcp-test-"));

function writeConfig(path: string, body: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body, "utf8");
  return path;
}

function runInstaller(configDir: string, extraEnv: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, OPENCODE_CONFIG_DIR: configDir, ...extraEnv };
  delete env.npm_lifecycle_event;
  // --harness opencode: the manifest on the developer machine keeps the last
  // chosen harness, and these tests describe OpenCode behaviour.
  const result = spawnSync(process.execPath, [installer, "--core", "--harness", "opencode"], {
    encoding: "utf8",
    cwd: configDir,
    env,
    windowsHide: true,
    timeout: 180000,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

after(() => {
  if (manifestBackup === null) rmSync(manifestPath, { force: true });
  else writeFileSync(manifestPath, manifestBackup);
  rmSync(sandbox, { recursive: true, force: true });
});

describe("skillspectorCommand", () => {
  test("une surcharge explicite existante est utilisee", () => {
    const binary = join(sandbox, "bin", "skillspector-custom");
    mkdirSync(dirname(binary), { recursive: true });
    writeFileSync(binary, "", "utf8");
    assert.equal(skillspectorCommand({ NOVAHIZ_SKILLSPECTOR_BIN: binary }, "win32"), binary);
  });

  test("une surcharge inexistante echoue ferme sans retomber sur un autre binaire", () => {
    const missing = join(sandbox, "absent.exe");
    assert.equal(skillspectorCommand({ NOVAHIZ_SKILLSPECTOR_BIN: missing }, "win32"), null);
  });

  test("une chaine vide desactive explicitement le serveur", () => {
    assert.equal(skillspectorCommand({ NOVAHIZ_SKILLSPECTOR_BIN: "" }, "win32"), null);
  });
});

describe("reconcileSkillspectorMcp", () => {
  test("sans binaire, aucune ecriture", () => {
    const path = writeConfig(join(sandbox, "no-bin", "opencode.jsonc"), "{}\n");
    assert.deepEqual(reconcileSkillspectorMcp(path, null), { state: "absent" });
    assert.equal(readFileSync(path, "utf8"), "{}\n");
  });

  test("ajoute le serveur sans toucher aux autres entrees", () => {
    const path = writeConfig(join(sandbox, "add", "opencode.jsonc"), '{"mcp":{"games":{}}}\n');
    assert.equal(reconcileSkillspectorMcp(path, "/usr/bin/skillspector").state, "corrige");
    const config = JSON.parse(readFileSync(path, "utf8"));
    assert.deepEqual(config.mcp.games, {});
    assert.deepEqual(config.mcp.skillspector.command, ["/usr/bin/skillspector", "mcp"]);
    assert.equal(config.mcp.skillspector.timeout, 120000);
  });

  test("idempotent sur une config deja pourvue", () => {
    const path = writeConfig(join(sandbox, "idem", "opencode.jsonc"), '{"mcp":{"skillspector":{"type":"local"}}}\n');
    assert.equal(reconcileSkillspectorMcp(path, "/usr/bin/skillspector").state, "inchange");
    assert.match(readFileSync(path, "utf8"), /"type":"local"/);
  });

  test("un JSONC commente n'est pas reecrit", () => {
    const body = '{\n  // config locale\n  "mcp": {}\n}\n';
    const path = writeConfig(join(sandbox, "jsonc", "opencode.jsonc"), body);
    assert.equal(reconcileSkillspectorMcp(path, "/usr/bin/skillspector").state, "illisible");
    assert.equal(readFileSync(path, "utf8"), body);
  });
});

describe("installateur : config neuve", () => {
  const dir = join(sandbox, "fresh");
  const binary = join(sandbox, "bin", "skillspector-fresh");
  let result: ReturnType<typeof runInstaller>;

  before(() => {
    mkdirSync(dir, { recursive: true });
    mkdirSync(dirname(binary), { recursive: true });
    writeFileSync(binary, "", "utf8");
    result = runInstaller(dir, { NOVAHIZ_SKILLSPECTOR_BIN: binary });
  });

  test("le passage reussit", () => {
    assert.equal(result.status, 0, result.stderr.slice(0, 600));
  });

  test("la config neuve contient le serveur MCP", () => {
    const config = JSON.parse(readFileSync(join(dir, "opencode.jsonc"), "utf8"));
    assert.equal(config.mcp.skillspector.type, "local");
    assert.deepEqual(config.mcp.skillspector.command, [binary, "mcp"]);
  });
});

describe("installateur : config existante", () => {
  const dir = join(sandbox, "existing");
  let result: ReturnType<typeof runInstaller>;

  before(() => {
    writeConfig(join(dir, "opencode.jsonc"), '{\n  "mcp": { "games": { "type": "local" } }\n}\n');
    const binary = join(sandbox, "bin", "skillspector-fresh");
    result = runInstaller(dir, { NOVAHIZ_SKILLSPECTOR_BIN: binary });
  });

  test("le serveur est ajoute et le precedent conserve", () => {
    assert.equal(result.status, 0, result.stderr.slice(0, 600));
    const config = JSON.parse(readFileSync(join(dir, "opencode.jsonc"), "utf8"));
    assert.deepEqual(config.mcp.games, { type: "local" });
    assert.ok(config.mcp.skillspector, "serveur absent apres mise a jour");
    assert.match(result.stdout, /skillspector: serveur MCP ajoute/);
  });
});

describe("installateur : binaire absent", () => {
  const dir = join(sandbox, "no-binary");

  before(() => {
    mkdirSync(dir, { recursive: true });
    runInstaller(dir, { NOVAHIZ_SKILLSPECTOR_BIN: "" });
  });

  test("aucune entree MCP n'est ecrite", () => {
    const config = JSON.parse(readFileSync(join(dir, "opencode.jsonc"), "utf8"));
    assert.equal(config.mcp.skillspector, undefined);
  });
});
