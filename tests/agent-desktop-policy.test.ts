import assert from "node:assert/strict";
import { test } from "node:test";

import {
  commandeAgentDesktop,
  verifierPolitiqueAgentDesktop
} from "../src/agent-desktop-policy.ts";

/**
 * La politique agent-desktop est verifyée sur la commande réellement installée.
 * Mesuré le 2026-11-30 sur ce poste : en headless, `open-system-surface`, `type`
 * et `press` sont refusés, ce qui casse un parcours utilisateur au milieu.
 */

test("une commande headed est conforme", () => {
  const commande = commandeAgentDesktop(["node", "/x/mcp/agent-desktop/index.mjs", "--headed"]);
  assert.deepEqual(verifierPolitiqueAgentDesktop(commande), []);
});

test("une commande sans --headed est signalée", () => {
  const commande = commandeAgentDesktop(["node", "/x/mcp/agent-desktop/index.mjs"]);
  const problemes = verifierPolitiqueAgentDesktop(commande);
  assert.equal(problemes.length, 1);
  assert.match(problemes[0], /--headed absent/);
});

test("--headless est refusé", () => {
  const problemes = verifierPolitiqueAgentDesktop(["node", "index.mjs", "--headed", "--headless"]);
  assert.ok(problemes.some((p) => /--headless/.test(p)));
});

test("une entrée absente est signalée sans planter", () => {
  assert.equal(commandeAgentDesktop(undefined), null);
  assert.equal(commandeAgentDesktop([]), null);
  assert.match(verifierPolitiqueAgentDesktop(null)[0], /absente/);
});

test("les jetons non textuels sont ignorés", () => {
  assert.deepEqual(commandeAgentDesktop(["node", 42, "--headed"]), ["node", "--headed"]);
});
