// P16 — boucle d'apprentissage de fin de tâche.
//
// Le brouillon est dérivé de ce que le ledger a réellement enregistré, jamais
// inventé, et il n'écrit rien : il rend la phrase durable et la commande qui la
// persisterait. Un test par règle, plus le cas « rien à retenir ».
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { buildLessonDraft } from "../src/learn.ts";
import type { SessionStats } from "../src/session-stats.ts";

function stats(overrides: Partial<SessionStats> = {}): SessionStats {
  return {
    session: "ses_learn",
    found: true,
    gateCalls: 10,
    allowed: 8,
    blocked: 2,
    byTool: [],
    topMissing: [],
    skillsLoaded: [],
    roadmapDone: 0,
    tasks: [],
    evidence: 0,
    evidenceFailed: 0,
    claims: 0,
    firstAt: null,
    lastAt: null,
    ...overrides
  };
}

describe("P16: end-of-task learning draft", () => {
  test("une skill manquante récurrente devient la leçon principale", () => {
    const draft = buildLessonDraft(stats({ topMissing: [{ skill: "novahiz-converge", n: 4 }] }));
    assert.match(String(draft.headline), /novahiz-converge/);
    assert.match(String(draft.persistCommand), /^novahiz memory global write --section journal --text "/);
    assert.ok(draft.lessons.some((lesson) => /a manqué 4 fois/.test(lesson)));
  });

  test("une seule occurrence n'est pas une leçon", () => {
    const draft = buildLessonDraft(stats({ topMissing: [{ skill: "novahiz-x", n: 1 }] }));
    assert.equal(draft.headline, null);
    assert.equal(draft.persistCommand, null);
  });

  test("preuves en échec, tâches ouvertes et claims sont nommés", () => {
    const draft = buildLessonDraft(
      stats({
        evidence: 3,
        evidenceFailed: 2,
        claims: 1,
        tasks: [{ id: "tsk_1", title: "Refonte", status: "active", done: 1, open: 2 }]
      })
    );
    assert.ok(draft.lessons.some((lesson) => /2 preuve\(s\) en échec sur 3/.test(lesson)));
    assert.ok(draft.lessons.some((lesson) => /tsk_1 « Refonte » \(2 todo\(s\)\)/.test(lesson)));
    assert.ok(draft.lessons.some((lesson) => /1 claim\(s\) encore posé/.test(lesson)));
    assert.match(String(draft.headline), /preuve en échec/);
  });

  test("beaucoup de blocages signale une roadmap mal calibrée", () => {
    const draft = buildLessonDraft(stats({ gateCalls: 9, allowed: 2, blocked: 7 }));
    assert.ok(draft.lessons.some((lesson) => /7 blocages pour 2 autorisation/.test(lesson)));
  });

  test("une session sans incident ne produit aucune leçon", () => {
    const draft = buildLessonDraft(stats());
    assert.deepEqual(draft.lessons, []);
    assert.equal(draft.headline, null);
    assert.equal(draft.persistCommand, null);
  });
});
