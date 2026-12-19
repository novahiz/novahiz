// Entree MCP Composio portee par l'installateur. Tests unitaires sur les
// helpers et contrat source sur install.mjs, puis un run reel avec manifest garde.
//
// Ce que ces tests verrouillent : l'authentification Composio est OAuth
// (navigateur), donc aucun secret n'est ecrit dans la config ; le serveur est
// opt-in ; une entree deja posee appartient a l'utilisateur et n'est pas touchee.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { after, describe, test } from "node:test";

import { COMPOSIO_MCP, composioMcpEntry, reconcileComposioMcp } from "../install/lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const installer = join(root, "install", "install.mjs");
const manifestPath = join(root, ".novahiz-install.json");
const manifestBackup = existsSync(manifestPath) ? readFileSync(manifestPath) : null;
const sandbox = mkdtempSync(join(homedir(), ".novahiz-composio-test-"));

function writeConfig(path: string, body: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body, "utf8");
  return path;
}

after(() => {
  if (manifestBackup === null) rmSync(manifestPath, { force: true });
  else writeFileSync(manifestPath, manifestBackup);
  rmSync(sandbox, { recursive: true, force: true });
});

describe("composioMcpEntry", () => {
  test("une entree distante sans en-tete : l'OAuth du navigateur fait l'auth", () => {
    const entry = composioMcpEntry();
    assert.equal(entry.type, "remote");
    assert.equal(entry.url, COMPOSIO_MCP.url);
    assert.equal("headers" in entry, false);
  });
});

describe("reconcileComposioMcp", () => {
  test("desactive, aucune ecriture", () => {
    const path = writeConfig(join(sandbox, "off", "opencode.jsonc"), "{}\n");
    assert.deepEqual(reconcileComposioMcp(path, false), { state: "absent" });
    assert.equal(readFileSync(path, "utf8"), "{}\n");
  });

  test("ajoute le serveur sans toucher aux autres entrees", () => {
    const path = writeConfig(join(sandbox, "add", "opencode.jsonc"), '{"mcp":{"games":{}}}\n');
    const result = reconcileComposioMcp(path, true);
    assert.equal(result.state, "corrige");
    assert.deepEqual(result.changes, ["mcp.composio"]);
    const config = JSON.parse(readFileSync(path, "utf8"));
    assert.deepEqual(config.mcp.games, {});
    assert.deepEqual(config.mcp.composio, composioMcpEntry());
  });

  test("une entree deja posee n'est jamais touchee", () => {
    const body = '{"mcp":{"composio":{"type":"remote","url":"https://mine"}}}\n';
    const path = writeConfig(join(sandbox, "own", "opencode.jsonc"), body);
    assert.equal(reconcileComposioMcp(path, true).state, "inchange");
    assert.equal(readFileSync(path, "utf8"), body);
  });

  test("un JSONC commente n'est pas reecrit et un fichier absent est sans effet", () => {
    const body = '{\n  // config locale\n  "mcp": {}\n}\n';
    const path = writeConfig(join(sandbox, "jsonc", "opencode.jsonc"), body);
    assert.equal(reconcileComposioMcp(path, true).state, "illisible");
    assert.equal(readFileSync(path, "utf8"), body);
    assert.equal(reconcileComposioMcp(join(sandbox, "missing", "opencode.jsonc"), true).state, "absent");
  });
});

describe("contrat installateur : serveur MCP composio", () => {
  const source = readFileSync(join(root, "install", "install.mjs"), "utf8");

  test("l'opt-in vient de COMPOSIO_MCP et l'entree ne porte aucun secret", () => {
    assert.match(source, /process\.env\.COMPOSIO_MCP/);
    assert.match(source, /mcp\["composio"\] = composioMcpEntry\(\)/);
    // L'endpoint est OAuth : une cle en en-tete a ete refusee en 401.
    assert.doesNotMatch(source, /x-consumer-api-key/);
    assert.doesNotMatch(source, /COMPOSIO_API_KEY/);
  });

  test("une config existante passe par reconcileComposioMcp", () => {
    assert.match(source, /reconcileComposioMcp\(configPath, composioEnabled\)/);
  });
});

describe("installateur : config neuve avec opt-in", () => {
  const dir = join(sandbox, "fresh");

  test("le serveur MCP est ecrit sans en-tete", () => {
    mkdirSync(dir, { recursive: true });
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      OPENCODE_CONFIG_DIR: dir,
      COMPOSIO_MCP: "1",
    };
    delete env.npm_lifecycle_event;
    const result = spawnSync(process.execPath, [installer, "--core"], {
      encoding: "utf8",
      cwd: dir,
      env,
      windowsHide: true,
      timeout: 180000,
    });
    assert.equal(result.status, 0, (result.stderr ?? "").slice(0, 600));
    const config = JSON.parse(readFileSync(join(dir, "opencode.jsonc"), "utf8"));
    assert.equal(config.mcp.composio.type, "remote");
    assert.equal(config.mcp.composio.url, COMPOSIO_MCP.url);
    assert.equal("headers" in config.mcp.composio, false);
  });
});
