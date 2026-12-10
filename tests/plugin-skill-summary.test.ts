// LOT 2 : mode résumé opt-in de skill(). Le résumé garde le routeur
// (description) et la carte des sections, et pointe toujours vers le fichier.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { resolveSkillFile, skillSummary } from "../adapters/opencode/novahiz-plugin.ts";

const sample = `---
name: novahiz-demo
description: |
  Does a thing for a reader
  and triggers on: demo.
license: Apache-2.0
---

# novahiz-demo

## First section

text

## Second section

text
`;

test("le résumé garde le routeur et la carte des sections", () => {
  const summary = skillSummary(sample, "C:/skills/novahiz-demo/SKILL.md");
  assert.match(summary, /novahiz-demo/);
  assert.match(summary, /Does a thing for a reader and triggers on: demo/);
  assert.match(summary, /First section \| Second section/);
  assert.match(summary, /Full text: C:\/skills\/novahiz-demo\/SKILL\.md/);
});

test("sur une skill longue, le résumé tient en quelques pourcents du texte", () => {
  const long = `---\nname: long\ndescription: a long skill\n---\n${"## section\n" + "x".repeat(500) + "\n".repeat(1)}`.repeat(20);
  const summary = skillSummary(long, "C:/skills/long/SKILL.md");
  assert.ok(summary.length < long.length / 10, `résumé ${summary.length} vs ${long.length}`);
});

test("un texte sans frontmatter rend quand même un résumé borné", () => {
  const summary = skillSummary("# Titre\n## A\n## B", null, 200);
  assert.match(summary, /A \| B/);
  assert.match(summary, /read the SKILL\.md/);
});

test("un texte trop long est coupé et pointe toujours vers le fichier", () => {
  const long = `---\nname: x\ndescription: ${"d".repeat(2000)}\n---\n## A\n`;
  const summary = skillSummary(long, "C:/x/SKILL.md", 300);
  assert.ok(summary.length <= 320, `borne: ${summary.length}`);
  assert.match(summary, /C:\/x\/SKILL\.md/);
});

test("resolveSkillFile trouve la skill dans la racine du home et refuse un id invalide", () => {
  const home = mkdtempSync(join(tmpdir(), "novahiz-home-"));
  try {
    mkdirSync(join(home, "skills", "novahiz-demo"), { recursive: true });
    writeFileSync(join(home, "skills", "novahiz-demo", "SKILL.md"), "x");
    assert.equal(resolveSkillFile("novahiz-demo", home), join(home, "skills", "novahiz-demo", "SKILL.md"));
    assert.equal(resolveSkillFile("skill-absente-partout-42", home), null);
    assert.equal(resolveSkillFile("../evil", home), null);
    assert.equal(resolveSkillFile("a,b", home), null);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// P8 : un résumé qui jette les règles rend le mode dangereux.
test("P8 : les lignes de règle survivent à la compaction", () => {
  const body = `---\nname: rules\ndescription: une skill avec des règles\n---\n
## Règles

- NEVER bypass the gate with NOVAHIZ_GATE.
- Tu ne dois JAMAIS écrire un secret dans un slot.
- MUST run the tests before claiming done.
${"## Section de remplissage\n" + "prose sans marqueur. ".repeat(60) + "\n"}
`;
  const summary = skillSummary(body, "C:/skills/rules/SKILL.md", 600);
  assert.match(summary, /Rule: NEVER bypass the gate/);
  assert.match(summary, /Rule: Tu ne dois JAMAIS écrire un secret/);
  assert.ok(summary.length <= 600, `borne: ${summary.length}`);
  assert.match(summary, /Full text: C:\/skills\/rules\/SKILL\.md/);
});

test("P8 : sous forte pression, les règles passent avant la description et les sections", () => {
  const body = `---\nname: p\n${"description: " + "d".repeat(400) + "\n"}---\n## A\n## B\n${"- MUST keep me\n".repeat(20)}`;
  const summary = skillSummary(body, null, 260);
  assert.match(summary, /Rule: MUST keep me/);
  assert.ok(summary.length <= 260, `borne: ${summary.length}`);
  assert.match(summary, /read the SKILL\.md/);
});
