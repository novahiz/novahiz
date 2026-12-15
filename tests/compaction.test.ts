// Auto-compaction de session : décision (quand), handover structuré (quoi),
// identifiant et ledger (traçabilité). Aucun modèle, aucun navigateur.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";

import {
  buildHandover,
  compactionDecision,
  compactionId,
  contextTokens,
  extractHandoverFacts,
  handoverDir,
  latestHandover,
  readHandoverIndex,
  renderResumeBlock,
  writeHandover
} from "../src/compaction.ts";

describe("compaction : quand compacter", () => {
  test("l'occupation compte l'entrée et le cache, pas la sortie", () => {
    assert.equal(contextTokens({ input: 100, output: 50, cache: { read: 20, write: 5 } }), 125);
    assert.equal(contextTokens(null), 0);
    assert.equal(contextTokens({ input: Number.NaN }), 0);
  });

  test("déclenche au seuil, pas avant, et jamais sous le minimum de tokens", () => {
    const limit = 200_000;
    assert.equal(compactionDecision({ limitContext: limit, tokens: { input: 100_000 }, armed: true }).action, "wait");
    const at = compactionDecision({ limitContext: limit, tokens: { input: 131_000 }, armed: true });
    assert.equal(at.action, "compact");
    assert.match(at.reason, /65\.5% ≥ seuil 65%/);
    // 65% d'un petit contexte ne doit pas compacter une session courte.
    assert.equal(
      compactionDecision({ limitContext: 10_000, tokens: { input: 6_600 }, armed: true }).action,
      "wait"
    );
  });

  test("une seule compaction par franchissement : réarmement seulement après baisse", () => {
    const limit = 200_000;
    assert.equal(compactionDecision({ limitContext: limit, tokens: { input: 150_000 }, armed: false }).action, "wait");
    assert.equal(compactionDecision({ limitContext: limit, tokens: { input: 70_000 }, armed: false }).action, "rearm");
    assert.equal(compactionDecision({ limitContext: limit, tokens: { input: 150_000 }, armed: true }).action, "compact");
  });

  test("sans limite ou sans usage, la décision est inconnue, jamais un déclenchement", () => {
    assert.equal(compactionDecision({ limitContext: null, tokens: { input: 1 }, armed: true }).action, "unknown");
    assert.equal(compactionDecision({ limitContext: 100, tokens: null, armed: true }).action, "unknown");
  });

  test("les seuils sont bornés et configurables", () => {
    const decision = compactionDecision({
      limitContext: 100_000,
      tokens: { input: 50_000 },
      armed: true,
      options: { at: 0.5, minTokens: 1_000 }
    });
    assert.equal(decision.action, "compact");
    // Un seuil absurde est ramené dans [5%, 95%].
    assert.equal(
      compactionDecision({ limitContext: 100, tokens: { input: 99 }, armed: true, options: { at: 2, minTokens: 0 } }).action,
      "compact"
    );
  });
});

describe("compaction : identifiant et handover", () => {
  test("l'identifiant est stable, lisible et distinct par session ou par date", () => {
    const at = new Date("2026-12-15T04:55:00Z");
    const id = compactionId("ses_a", at);
    assert.match(id, /^cmp-20261215-045500-[0-9a-f]{6}$/);
    assert.equal(compactionId("ses_a", at), id);
    assert.notEqual(compactionId("ses_b", at), id);
    assert.notEqual(compactionId("ses_a", new Date("2026-12-15T04:56:00Z")), id);
  });

  test("les faits extraits sont bornés, dédupliqués et ordonnés", () => {
    const facts = extractHandoverFacts([
      { role: "assistant", text: "j'édite src/gate.ts puis src/gate.ts encore", tools: ["edit", "read"] },
      { role: "assistant", text: "Decision: garder le fail-closed", tools: ["edit"] },
      { role: "user", text: "relis docs/GATE.md" }
    ]);
    assert.deepEqual(facts.tools, [
      { name: "edit", n: 2 },
      { name: "read", n: 1 }
    ]);
    assert.deepEqual(facts.files, ["src/gate.ts", "docs/GATE.md"]);
    assert.deepEqual(facts.decisions, ["Decision: garder le fail-closed"]);
  });

  test("le handover porte le tableau, le schéma et la règle anti-hallucination", () => {
    const handover = buildHandover({
      session: "ses_a",
      reason: "65.5% ≥ seuil 65% (131000/200000 tokens)",
      at: new Date("2026-12-15T04:55:00Z"),
      limitContext: 200_000,
      tokensBefore: 131_000,
      messages: [
        { role: "assistant", text: "fix src/gate.ts", tools: ["edit"] },
        { role: "user", text: "Decision: P6 exempte les commandes de réparation" }
      ],
      open: ["mcp-docs-query instable sous charge"],
      next: "publier 0.24.2"
    });
    assert.equal(handover.id, "cmp-20261215-045500-" + compactionId("ses_a", new Date("2026-12-15T04:55:00Z")).slice(-6));
    assert.equal(handover.messages, 2);
    assert.equal(handover.files.length, 1);
    assert.match(handover.markdown, /\| Contexte avant \| 131000 \/ 200000 \(65\.5%\) \|/);
    assert.match(handover.markdown, /## Ce que ce résumé ne porte pas/);
    assert.match(handover.markdown, /ne pas le deviner/);
    assert.match(handover.markdown, /publier 0\.24\.2/);
  });

  test("le bloc de reprise est court, identifié et interdit de deviner", () => {
    const handover = buildHandover({
      session: "ses_a",
      reason: "seuil",
      messages: [{ role: "assistant", text: "x", tools: ["bash"] }]
    });
    const block = renderResumeBlock(handover, "C:/p/.novahiz/compactions/x.md");
    assert.match(block, new RegExp(`\\[Compaction ${handover.id}\\]`));
    assert.match(block, /Handover complet: C:\/p\/\.novahiz\/compactions\/x\.md/);
    assert.match(block, /ne se devine pas/);
    assert.ok(block.length < 700, `bloc trop long: ${block.length}`);
  });
});

describe("compaction : ledger sur disque", () => {
  test("écrit le fichier, tient l'index, et retrouve le plus récent", () => {
    const root = mkdtempSync(join(tmpdir(), "novahiz-compaction-"));
    try {
      const dir = handoverDir(root);
      const older = buildHandover({ session: "s", reason: "a", at: new Date("2026-12-15T04:00:00Z"), messages: [] });
      const newer = buildHandover({ session: "s", reason: "b", at: new Date("2026-12-15T05:00:00Z"), messages: [] });
      const first = writeHandover(dir, older);
      writeHandover(dir, newer);
      assert.ok(readFileSync(first.path, "utf8").startsWith(`# Compaction ${older.id}`));
      const index = readHandoverIndex(dir);
      assert.equal(index.length, 2);
      assert.match(index[1], new RegExp(newer.id));
      assert.equal(latestHandover(dir)?.id, newer.id);
      assert.equal(latestHandover(join(root, "absent")), null);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
