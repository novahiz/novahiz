// P15 — PROGRESS.md structuré et append-only.
//
// Écrit à la main, le fichier dérive : une réécriture complète perd les étapes
// précédentes, une commande relancée duplique son entrée. Ce module possède le
// format, et le test prouve l'ajout, la création, la section manquante et
// l'idempotence.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { appendProgress, normalizeProgressText, progressPath, readProgress } from "../src/progress-log.ts";

const roots: string[] = [];
function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), "novahiz-progress-"));
  roots.push(root);
  return root;
}
process.on("exit", () => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("P15: structured PROGRESS.md", () => {
  test("crée le fichier et son dossier avec l'en-tête, puis ajoute à la suite", () => {
    const root = workspace();
    const first = appendProgress(root, { kind: "step", text: "P15 start", at: new Date("2026-12-10T10:00:00Z") });
    assert.equal(first.appended, true);
    const second = appendProgress(root, { kind: "decision", text: "keep it append-only", at: new Date("2026-12-10T10:01:00Z") });
    assert.equal(second.appended, true);
    const content = readFileSync(progressPath(root), "utf8");
    assert.match(content, /^# PROGRESS\n/);
    assert.match(content, /## Log/);
    assert.ok(content.indexOf("P15 start") < content.indexOf("keep it append-only"), "l'ordre d'ajout est conservé");
    assert.deepEqual(readProgress(root), [first.line, second.line]);
  });

  test("un doublon consécutif n'est pas réécrit (commande relancée)", () => {
    const root = workspace();
    appendProgress(root, { kind: "blocker", text: "attente du panneau", at: new Date("2026-12-10T10:00:00Z") });
    const retry = appendProgress(root, { kind: "blocker", text: "attente du panneau", at: new Date("2026-12-10T10:05:00Z") });
    assert.equal(retry.appended, false);
    assert.equal(readProgress(root).length, 1);
    // Le même texte plus tard, après une autre entrée, reste une information.
    appendProgress(root, { kind: "step", text: "panneau disponible" });
    const later = appendProgress(root, { kind: "blocker", text: "attente du panneau" });
    assert.equal(later.appended, true);
  });

  test("une entrée est une ligne bornée, et vide elle est refusée", () => {
    assert.equal(normalizeProgressText("  a\n b\t c  "), "a b c");
    assert.equal(normalizeProgressText("x".repeat(600)).length, 500);
    const root = workspace();
    assert.throws(() => appendProgress(root, { kind: "step", text: "   " }), /empty/);
  });

  test("un fichier existant sans section Log la reçoit avant l'entrée", () => {
    const root = workspace();
    mkdirSync(join(root, ".novahiz"), { recursive: true });
    writeFileSync(progressPath(root), "# Notes\n\n- ancienne note\n", "utf8");
    appendProgress(root, { kind: "done", text: "après coup" });
    const content = readFileSync(progressPath(root), "utf8");
    assert.match(content, /## Log/);
    assert.ok(content.indexOf("## Log") > content.indexOf("ancienne note"), "la section suit le contenu existant");
    assert.ok(content.trimEnd().endsWith("[done] après coup"), content);
  });
});
