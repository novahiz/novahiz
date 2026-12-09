// LOT 3 : rehydratation du cache des skills chargees apres un redemarrage du
// serveur. Le parseur est pur ; le cablage (session-state -> cache) est
// verifie par le comportement du plugin en session reelle.
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseSessionState } from "../adapters/opencode/novahiz-plugin.ts";

test("les skills chargees sont relues depuis session-state", () => {
  const stdout = JSON.stringify({ session: "ses_x", loaded: ["novahiz-plan", "novahiz-gate"], categories: [] });
  assert.deepEqual(parseSessionState(stdout), ["novahiz-plan", "novahiz-gate"]);
});

test("une sortie illisible ou sans loaded ne rend rien", () => {
  assert.deepEqual(parseSessionState("pas du json"), []);
  assert.deepEqual(parseSessionState(JSON.stringify({ session: "x" })), []);
  assert.deepEqual(parseSessionState(JSON.stringify({ loaded: "novahiz-plan" })), []);
  assert.deepEqual(parseSessionState(""), []);
});

test("un nom hors format est ignore, jamais injecte", () => {
  const stdout = JSON.stringify({ loaded: ["novahiz-plan", "../evil", "a,b", "", 42, "ok.name-1"] });
  assert.deepEqual(parseSessionState(stdout), ["novahiz-plan", "ok.name-1"]);
});
