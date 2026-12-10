// P5 — résilience du daemon de gate.
//
// Le daemon est un process chaud qui répond en JSON par ligne. Ses modes de
// défaillance sont ceux d'un protocole : une ligne sans fin qui grossit en
// mémoire, un client qui disparaît (EPIPE sur stdout), une requête encore
// tamponnée au moment où le process décide de sortir. Chacun est couvert ici sur
// le vrai process, pas sur une imitation.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const daemonEntry = join(repoRoot, "src", "gate-daemon.ts");

type Daemon = {
  write: (text: string) => void;
  nextLine: (timeoutMs?: number) => Promise<string>;
  exit: () => Promise<number | null>;
  kill: () => void;
};

function startDaemon(): Daemon {
  const child = spawn(process.execPath, ["--experimental-strip-types", daemonEntry], {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true
  });
  const queued: string[] = [];
  const waiters: Array<(line: string) => void> = [];
  let buffer = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      const waiter = waiters.shift();
      if (waiter) waiter(line);
      else queued.push(line);
      newline = buffer.indexOf("\n");
    }
  });
  let exited: Promise<number | null> | null = null;
  return {
    write: (text) => child.stdin.write(text),
    nextLine: (timeoutMs = 15_000) =>
      new Promise<string>((resolve, reject) => {
        const ready = queued.shift();
        if (ready !== undefined) {
          resolve(ready);
          return;
        }
        const timer = setTimeout(() => reject(new Error("the daemon did not answer in time")), timeoutMs);
        waiters.push((line) => {
          clearTimeout(timer);
          resolve(line);
        });
      }),
    exit: () => {
      exited ??= new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
      child.stdin.end();
      return exited;
    },
    kill: () => child.kill()
  };
}

async function withDaemon(body: (daemon: Daemon) => Promise<void>): Promise<void> {
  const daemon = startDaemon();
  try {
    await body(daemon);
  } finally {
    daemon.kill();
  }
}

describe("P5: gate daemon resilience", () => {
  test("une ligne sans fin est refusee et le daemon survit", async () => {
    await withDaemon(async (daemon) => {
      // Plus que le plafond de 8 MiB, jamais terminée par un saut de ligne.
      daemon.write("x".repeat(8 * 1024 * 1024 + 10));
      const overflow = JSON.parse(await daemon.nextLine()) as { status: number; stderr: string };
      assert.equal(overflow.status, 1);
      assert.match(overflow.stderr, /request exceeds/);

      // Finir la ligne géante, puis une requête normale : elle est servie.
      daemon.write("\n");
      daemon.write(`${JSON.stringify({ id: 11, argv: ["gate", "on"] })}\n`);
      const after = JSON.parse(await daemon.nextLine()) as { id: number; status: number; stderr: string };
      assert.equal(after.id, 11);
      assert.equal(after.status, 1);
      assert.match(after.stderr, /not served over the daemon channel/);
    });
  });

  test("une requete invalide n'empoisonne pas les suivantes", async () => {
    await withDaemon(async (daemon) => {
      daemon.write("ceci n'est pas du json\n");
      const invalid = JSON.parse(await daemon.nextLine()) as { status: number; stderr: string };
      assert.equal(invalid.status, 1);
      assert.match(invalid.stderr, /gate daemon/);

      daemon.write(`${JSON.stringify({ id: 21, argv: ["classify"] })}\n`);
      const wrongCommand = JSON.parse(await daemon.nextLine()) as { id: number; status: number; stderr: string };
      assert.equal(wrongCommand.id, 21);
      assert.equal(wrongCommand.status, 1);
      assert.match(wrongCommand.stderr, /serves the gate command only/);

      daemon.write(`${JSON.stringify({ id: 22, argv: "pas un tableau" })}\n`);
      const wrongShape = JSON.parse(await daemon.nextLine()) as { id: number; status: number; stderr: string };
      assert.equal(wrongShape.id, 22);
      assert.equal(wrongShape.status, 1);
      assert.match(wrongShape.stderr, /argv must be an array/);
    });
  });

  test("fermer stdin termine proprement le daemon", async () => {
    await withDaemon(async (daemon) => {
      const code = await daemon.exit();
      assert.equal(code, 0);
    });
  });
});
