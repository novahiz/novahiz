import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { agentDesktopHeadedFlag, reconcileAgentDesktopCommand } from "../install/lib.mjs";

/**
 * agent-desktop est livre en mode headed, sans exception.
 *
 * En headless le binaire refuse l'ouverture du menu Demarrer, l'injection de
 * frappe et le clic : un parcours utilisateur casse a mi-chemin. Ces tests
 * figent le drapeau dans l'installation neuve et dans les installations
 * anterieures, pour qu'un `upgrade` ne ramene jamais une entree headless.
 */

const avecAgent = (command: string[]): string =>
  JSON.stringify({ mcp: { "agent-desktop": { type: "local", command, timeout: 120000 } } }, null, 2);

function dansUnDossier(contenu: string): { fichier: string; nettoyer: () => void } {
  const dossier = mkdtempSync(join(tmpdir(), "novahiz-agent-headed-"));
  const fichier = join(dossier, "opencode.jsonc");
  writeFileSync(fichier, contenu, "utf8");
  return { fichier, nettoyer: () => rmSync(dossier, { recursive: true, force: true }) };
}

test("le drapeau livre vaut --headed", () => {
  assert.equal(agentDesktopHeadedFlag(), "--headed");
});

test("une entree sans --headed est corrigee", () => {
  const { fichier, nettoyer } = dansUnDossier(
    avecAgent(["node", "/home/u/.config/novahiz/mcp/agent-desktop/index.mjs"]),
  );
  try {
    const resultat = reconcileAgentDesktopCommand(fichier);
    assert.equal(resultat.state, "corrige");
    const relu = JSON.parse(readFileSync(fichier, "utf8"));
    assert.deepEqual(relu.mcp["agent-desktop"].command.at(-1), "--headed");
    assert.equal(relu.mcp["agent-desktop"].timeout, 120000, "le reste de l'entree doit etre preserve");
  } finally {
    nettoyer();
  }
});

test("une entree deja headed n'est pas reecrite", () => {
  const { fichier, nettoyer } = dansUnDossier(
    avecAgent(["node", "/chemin/index.mjs", "--headed"]),
  );
  try {
    const avant = readFileSync(fichier, "utf8");
    assert.equal(reconcileAgentDesktopCommand(fichier).state, "inchange");
    assert.equal(readFileSync(fichier, "utf8"), avant);
  } finally {
    nettoyer();
  }
});

test("sans bloc agent, rien n'est cree", () => {
  const { fichier, nettoyer } = dansUnDossier(JSON.stringify({ mcp: { playwright: {} } }));
  try {
    assert.equal(reconcileAgentDesktopCommand(fichier).state, "absent");
    const ecrit = readFileSync(fichier, "utf8");
    assert.ok(!ecrit.includes('"agent"'));
    assert.ok(!ecrit.includes('"agent-desktop"'));
  } finally {
    nettoyer();
  }
});

test("l'ancienne entree mcp.agent est migree sous mcp.agent-desktop", () => {
  const { fichier, nettoyer } = dansUnDossier(
    JSON.stringify({ mcp: { agent: { type: "local", command: ["node", "/chemin/index.mjs"] } } }),
  );
  try {
    const resultat = reconcileAgentDesktopCommand(fichier);
    assert.equal(resultat.state, "corrige");
    const relu = JSON.parse(readFileSync(fichier, "utf8"));
    assert.equal(relu.mcp.agent, undefined, "l'ancien nom ne doit pas survivre");
    assert.deepEqual(relu.mcp["agent-desktop"].command, ["node", "/chemin/index.mjs", "--headed"]);
  } finally {
    nettoyer();
  }
});

test("un fichier avec commentaires n'est pas reecrit", () => {
  const { fichier, nettoyer } = dansUnDossier(
    `{\n  // configuration manuelle\n  "mcp": { "agent": { "command": ["node"] } }\n}`,
  );
  try {
    assert.equal(reconcileAgentDesktopCommand(fichier).state, "illisible");
  } finally {
    nettoyer();
  }
});

test("un fichier absent est signale absent", () => {
  assert.equal(reconcileAgentDesktopCommand(join(tmpdir(), "novahiz-inexistant-xyz.jsonc")).state, "absent");
});
