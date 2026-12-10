// P7 — le message de rechargement doit dire la vérité.
//
// Un blocage qui demande de charger une skill déjà chargée, ou une skill que
// l'index ne connaît pas, fait tourner l'agent en boucle : il recharge, la
// décision ne change pas, et le même message revient. Ces tests fixent ce que
// le message a le droit d'affirmer, et vérifient que la copie inlinée dans le
// plugin dit exactement la même chose que le module source.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildRepairDirective, parseGateFailure, type GateFailure } from "../src/gate-repair.ts";

const plugin = await import("../adapters/opencode/novahiz-plugin.ts");

const absentReason = (skill: string) =>
  `required skill absent from index, still enforced: ${skill} — run "novahiz skills sync" to realign`;

function failure(overrides: Partial<GateFailure> = {}): GateFailure {
  return {
    tool: "edit",
    missingSkills: [],
    reasons: [],
    error: null,
    unavailableSkills: [],
    ...overrides
  };
}

describe("P7: truthful gate reload messages", () => {
  test("l'absence dans l'index est lue depuis les raisons, sans doublon", () => {
    const parsed = parseGateFailure(
      JSON.stringify({
        tool: "edit",
        missingSkills: ["novahiz-x", "novahiz-y"],
        reasons: [absentReason("novahiz-x"), absentReason("novahiz-x"), "autre raison"],
        error: null
      })
    );
    assert.ok(parsed);
    assert.deepEqual(parsed!.unavailableSkills, ["novahiz-x"]);
    assert.deepEqual(parsed!.missingSkills, ["novahiz-x", "novahiz-y"]);
    assert.equal(parseGateFailure("pas du json"), null);
  });

  test("tentative 1 : on ne charge que ce qui peut changer la décision", () => {
    const message = buildRepairDirective(failure({ missingSkills: ["novahiz-implement"] }), 1);
    assert.match(message, /GATE RELOAD/);
    assert.match(message, /1\. skill\(\{id:"novahiz-implement"\}\)/);
    assert.match(message, /2\. skill\(\{id:"novahiz-gate"\}\)/);
    assert.match(message, /3\. Retry this exact edit call once/);

    // novahiz-gate déjà chargée : on ne la redemande pas.
    const withoutGate = buildRepairDirective(failure({ missingSkills: ["novahiz-implement"] }), 1, {
      loaded: ["novahiz-gate"]
    });
    assert.ok(!withoutGate.includes('skill({id:"novahiz-gate"})'), withoutGate);
    assert.match(withoutGate, /2\. Retry this exact edit call once/);
  });

  test("une skill déjà chargée n'est jamais redemandée", () => {
    const message = buildRepairDirective(failure({ missingSkills: ["novahiz-implement"] }), 1, {
      loaded: ["novahiz-implement"]
    });
    assert.ok(!message.includes('skill({id:"novahiz-implement"})'), message);
    assert.match(message, /Nothing can be loaded to clear this/);
    assert.match(message, /Already loaded in this session: novahiz-implement/);
    assert.match(message, /novahiz doctor/);
    // Pas de promesse de retry qui ne peut pas aboutir.
    assert.ok(!/Retry this exact/.test(message), message);
  });

  test("une skill absente de l'index envoie vers sync, pas vers un chargement", () => {
    const message = buildRepairDirective(
      failure({ missingSkills: ["novahiz-x"], reasons: [absentReason("novahiz-x")], unavailableSkills: ["novahiz-x"] }),
      1
    );
    assert.ok(!message.includes('skill({id:"novahiz-x"})'), message);
    assert.match(message, /Not in the installed index, so a load cannot count: novahiz-x/);
    assert.match(message, /novahiz sync/);
  });

  test("cas mixte : on charge le possible, on nomme l'impossible", () => {
    const message = buildRepairDirective(
      failure({
        missingSkills: ["novahiz-x", "novahiz-y"],
        reasons: [absentReason("novahiz-x")],
        unavailableSkills: ["novahiz-x"]
      }),
      1
    );
    assert.match(message, /1\. skill\(\{id:"novahiz-y"\}\)/);
    assert.match(message, /2\. skill\(\{id:"novahiz-gate"\}\)/);
    assert.ok(!message.includes('skill({id:"novahiz-x"})'), message);
    assert.match(message, /Not in the installed index/);
  });

  test("sans skill manquante, aucun protocole de rechargement n'est promis", () => {
    const message = buildRepairDirective(
      failure({ reasons: [], error: null, missingSkills: [] }),
      1
    );
    assert.match(message, /Blocked by a rule, not by a missing skill: no reason reported/);
    assert.ok(!message.includes("GATE RELOAD"), message);
  });

  test("tentative 2 : diagnostic, avec les faits déjà connus", () => {
    const message = buildRepairDirective(
      failure({
        missingSkills: ["novahiz-x"],
        reasons: [absentReason("novahiz-x")],
        unavailableSkills: ["novahiz-x"]
      }),
      2,
      { loaded: ["novahiz-x"] }
    );
    assert.match(message, /GATE RELOAD FAILED on attempt 2/);
    assert.match(message, /Not in the installed index: novahiz-x/);
    assert.match(message, /Already loaded in this session: novahiz-x/);
    assert.ok(!/Retry this exact/.test(message), message);
  });

  test("la copie du plugin dit exactement la même chose que le module", () => {
    const payloads = [
      JSON.stringify({ tool: "edit", missingSkills: ["a", "b"], reasons: [], error: null }),
      JSON.stringify({ tool: "bash", missingSkills: ["a"], reasons: [absentReason("a")] }),
      JSON.stringify({ tool: "write", missingSkills: [], reasons: ["r1", "r2"], error: null }),
      JSON.stringify({ tool: "edit", missingSkills: ["novahiz-gate"], reasons: [] })
    ];
    for (const payload of payloads) {
      assert.deepEqual(plugin.parseGateFailure(payload), parseGateFailure(payload), payload);
    }
    const cases: Array<[Partial<GateFailure>, number, { loaded?: string[] }]> = [
      [{ missingSkills: ["a", "b"] }, 1, {}],
      [{ missingSkills: ["a"], loaded: undefined } as Partial<GateFailure>, 1, { loaded: ["a"] }],
      [{ missingSkills: ["a"], unavailableSkills: ["a"], reasons: [absentReason("a")] }, 1, {}],
      [{ missingSkills: ["a"] }, 2, {}],
      [{ missingSkills: [], error: "boom" }, 1, {}]
    ];
    for (const [overrides, attempt, options] of cases) {
      assert.equal(
        plugin.buildRepairDirective(failure(overrides), attempt, options),
        buildRepairDirective(failure(overrides), attempt, options),
        JSON.stringify({ overrides, attempt, options })
      );
    }
  });
});
