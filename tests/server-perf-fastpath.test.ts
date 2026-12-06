// Contrat minimal du détecteur de performance serveur : sortie JSON valide,
// signaux vides sur un projet sans Next.js, pas de crash sur un dossier vide.

import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { after, describe, test } from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "skills", "novahiz-server-perf-fastpath", "scripts", "audit-server-perf.mjs");
const sandbox = mkdtempSync(join(homedir(), ".novahiz-perf-test-"));

after(() => rmSync(sandbox, { recursive: true, force: true }));

describe("audit-server-perf", () => {
  test("sortie JSON valide sur un projet vide", () => {
    const dir = join(sandbox, "empty");
    mkdirSync(dir, { recursive: true });
    const result = spawnSync(process.execPath, [script, dir], { encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, result.stderr.slice(0, 400));
    const report = JSON.parse(result.stdout);
    assert.equal(Array.isArray(report.signals), true);
    // Un projet vide déclenche au minimum le signal PWA incomplet.
    assert.ok(report.signals.some((signal: { id: string }) => signal.id === "pwa-incomplete"), "pwa-incomplete manquant");
    assert.equal(report.pwa.manifest, false);
  });

  test("détecte un self-fetch dans un Server Component", () => {
    const dir = join(sandbox, "selffetch");
    mkdirSync(join(dir, "app"), { recursive: true });
    writeFileSync(join(dir, "app", "page.tsx"), "export default async function Page() { const r = await fetch('/api/products'); return null; }\n", "utf8");
    const result = spawnSync(process.execPath, [script, dir], { encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, result.stderr.slice(0, 400));
    const report = JSON.parse(result.stdout);
    assert.ok(report.signals.some((signal: { id: string }) => signal.id === "server-self-fetch"), "self-fetch non détecté");
  });
});
