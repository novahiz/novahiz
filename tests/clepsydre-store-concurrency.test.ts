// Deux écrivains concurrents (daemon + serveur MCP) partagent tasks.json.
// Sans verrou d'écriture, le dernier écrivain écrase l'ajout de l'autre.
// Le fichier est pré-rempli et les deux processus démarrent au même instant
// pour que les fenêtres lecture/écriture se chevauchent réellement.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadTasks } from "../mcp/clepsydre/src/store.ts";

const storeUrl = pathToFileURL(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "mcp", "clepsydre", "src", "store.ts")
).href;

const WRITES_PER_PROCESS = 15;
const FILLER = 200;

function writer(prefix: string, startAt: number): string {
  return `
const { mutateTasks } = await import(${JSON.stringify(storeUrl)});
const spin = new Int32Array(new SharedArrayBuffer(4));
while (Date.now() < ${startAt}) Atomics.wait(spin, 0, 0, 1);
for (let i = 0; i < ${WRITES_PER_PROCESS}; i++) {
  mutateTasks((tasks) => {
    tasks.push({ id: "${prefix}-" + i, name: "${prefix}-" + i, type: "shell" });
  });
}
`;
}

function runWriter(dir: string, prefix: string, startAt: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ["--experimental-strip-types", "--input-type=module", "-e", writer(prefix, startAt)],
      { env: { ...process.env, CLEPSYDRE_HOME: dir }, timeout: 60_000 },
      (error) => (error ? reject(error) : resolve())
    );
  });
}

describe("écriture concurrente de tasks.json", () => {
  test("deux processus n'écrasent pas leurs ajouts respectifs", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "clepsydre-race-"));
    mkdirSync(dir, { recursive: true });
    try {
      const filler = Array.from({ length: FILLER }, (_, i) => ({
        id: `seed-${i}`,
        name: `seed-${i}`,
        type: "shell"
      }));
      writeFileSync(path.join(dir, "tasks.json"), JSON.stringify({ tasks: filler }));

      const startAt = Date.now() + 1_500;
      await Promise.all([runWriter(dir, "daemon", startAt), runWriter(dir, "mcp", startAt)]);

      const { tasks } = loadTasks(dir);
      const expected = FILLER + WRITES_PER_PROCESS * 2;
      assert.equal(tasks.length, expected, `des tâches ont été perdues (${tasks.length}/${expected})`);
      assert.equal(new Set(tasks.map((task) => task.id)).size, expected, "identifiants dupliqués");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
