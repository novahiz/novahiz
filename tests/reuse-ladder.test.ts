// Contrats des mécanismes transférés dans Novahiz : échelle de réutilisation,
// marqueur shortcut et clause de clôture. Ces tests empêchent une mise à jour
// de skill de faire disparaître une règle sans que personne ne la remarque.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skill = (name: string) => readFileSync(join(root, "skills", name, "SKILL.md"), "utf8");

describe("échelle de réutilisation", () => {
  const implement = skill("novahiz-implement");

  test("novahiz-implement porte les sept rungs dans l'ordre", () => {
    const section = implement.split("## The reuse ladder")[1]?.split("## The gate will trigger")[0] ?? "";
    const rungs = [...section.matchAll(/^([1-7])\. /gm)].map((match) => match[1]);
    assert.deepEqual(rungs, ["1", "2", "3", "4", "5", "6", "7"]);
    for (const token of ["need to exist", "already in this repository", "standard library", "platform or the framework", "dependency already installed", "one line", "minimum"]) {
      assert.ok(section.includes(token), `rung manquant : ${token}`);
    }
  });

  test("les garde-fous ne peuvent pas être coupés", () => {
    assert.match(implement, /Never cut these to save lines/);
    for (const token of ["trust boundary", "data-loss", "security", "accessibility", "calibration"]) {
      assert.ok(implement.includes(token), `garde-fou manquant : ${token}`);
    }
  });

  test("novahiz-code-quality vérifie la réutilisation avant la correction", () => {
    const quality = skill("novahiz-code-quality");
    assert.match(quality, /Réutilisation d'abord/);
    assert.match(quality, /novahiz shortcuts/);
    const order = quality.indexOf("Réutilisation d'abord");
    const format = quality.indexOf("Formatage ensuite");
    assert.ok(order >= 0 && format > order, "la réutilisation doit précéder le formatage");
  });
});

describe("clause de clôture", () => {
  test("novahiz-converge exige skipped, unchecked et risk", () => {
    const converge = skill("novahiz-converge");
    assert.match(converge, /what was deliberately skipped/);
    assert.match(converge, /Not checked.*not the same as.*checked and fine/s);
    assert.match(converge, /novahiz shortcuts/);
  });

  test("les instructions injectées rappellent l'échelle et la clôture", () => {
    const instructions = readFileSync(join(root, "adapters", "opencode", "instructions.md"), "utf8");
    assert.match(instructions, /reuse ladder in `novahiz-implement`/);
    assert.match(instructions, /Close every task with what was skipped/);
    assert.match(instructions, /novahiz shortcuts/);
  });
});

describe("commande CLI", () => {
  test("le dispatch expose shortcuts", () => {
    const cli = readFileSync(join(root, "src", "cli.ts"), "utf8");
    assert.match(cli, /case "shortcuts"/);
    assert.match(cli, /commandShortcuts/);
  });
});
