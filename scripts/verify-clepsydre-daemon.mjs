// Preuve d'autonomie : le daemon clepsydre execute une tache planifiee
// sans aucun client MCP connecte (aucun stdin), dans un CLEPSYDRE_HOME isole.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const home = path.join(os.tmpdir(), `clepsydre-daemon-${process.pid}`);
const marker = path.join(home, "proof.txt");
rmSync(home, { recursive: true, force: true });
mkdirSync(home, { recursive: true });

const now = new Date().toISOString();
writeFileSync(
  path.join(home, "tasks.json"),
  JSON.stringify({
    tasks: [
      {
        id: "proof-daemon",
        name: "proof-daemon",
        type: "shell",
        schedule: "every 5s",
        enabled: true,
        command: process.execPath,
        args: ["-e", `require('node:fs').appendFileSync(${JSON.stringify(marker)}, 'run\\n')`],
        createdAt: now,
        updatedAt: now,
        runCount: 0,
        lastRunAt: null,
        nextRunAt: null,
        lastStatus: null
      }
    ]
  })
);

const child = spawn(
  process.execPath,
  ["--experimental-strip-types", path.join(root, "mcp", "clepsydre", "index.mjs"), "--daemon"],
  { env: { ...process.env, CLEPSYDRE_HOME: home }, stdio: ["ignore", "pipe", "pipe"] }
);
let stderr = "";
child.stderr.on("data", (chunk) => {
  stderr += String(chunk);
});

const runs = () => (existsSync(marker) ? readFileSync(marker, "utf8").trim().split("\n").filter(Boolean).length : 0);
const deadline = Date.now() + 25_000;
while (Date.now() < deadline && runs() < 1) {
  await new Promise((resolve) => setTimeout(resolve, 500));
}
const executed = runs();
child.kill();
await new Promise((resolve) => child.on("exit", resolve));

if (executed < 1) {
  console.error(stderr.slice(-600));
  throw new Error(`AUTONOMIE KO : aucune execution planifiee (runs=${executed})`);
}
if (!stderr.includes("daemon demarre")) throw new Error("le daemon n'a pas journalise son demarrage");
console.log(`DAEMON_OK runs=${executed} sans client MCP`);
rmSync(home, { recursive: true, force: true });
