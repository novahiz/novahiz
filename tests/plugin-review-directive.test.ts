import assert from "node:assert/strict";
import { describe, test } from "node:test";

const REPO_ROOT = new URL("../", import.meta.url);
const { reviewDirectiveFromGate } = await import("../adapters/opencode/novahiz-plugin.ts");

describe("plugin: signal de revue du ledger rendu actionnable", () => {
  test("un warning plan review due devient une directive novahiz_task action=review", () => {
    const stdout = JSON.stringify({
      allow: true,
      warnings: [
        "plan review due (0 edits, 5 todos since last review; cadence 10 edits / 5 todos). Reconcile with `novahiz task review`."
      ]
    });
    const directive = reviewDirectiveFromGate(stdout);
    assert.ok(directive);
    assert.match(directive!, /plan review due/);
    assert.match(directive!, /novahiz_task action=review/);
  });

  test("sans warning, aucune directive n'est injectee", () => {
    assert.equal(reviewDirectiveFromGate(JSON.stringify({ allow: true, warnings: [] })), null);
    assert.equal(reviewDirectiveFromGate(JSON.stringify({ allow: true })), null);
  });

  test("une sortie non JSON ne fait pas echouer le hook", () => {
    assert.equal(reviewDirectiveFromGate("not json"), null);
    assert.equal(reviewDirectiveFromGate(""), null);
  });

  test("un avertissement sans rapport n'est pas transforme en directive", () => {
    const stdout = JSON.stringify({ allow: true, warnings: ["skills index unreadable"] });
    assert.equal(reviewDirectiveFromGate(stdout), null);
  });
});
