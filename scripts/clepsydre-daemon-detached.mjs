// Demarre le daemon clepsydre totalement detache (aucun pipe parent, aucun
// arbre de processus partage) : il survit a la fermeture du lanceur.
import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, statSync, renameSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = process.env.CLEPSYDRE_HOME ?? path.join(os.homedir(), ".novahiz", "clepsydre");
mkdirSync(dataDir, { recursive: true });

const logFile = path.join(dataDir, "daemon.log");
if (existsSync(logFile) && statSync(logFile).size > 5 * 1024 * 1024) {
  renameSync(logFile, path.join(dataDir, "daemon.log.1"));
}
const fd = openSync(logFile, "a");

const child = spawn(
  process.execPath,
  ["--experimental-strip-types", path.join(root, "mcp", "clepsydre", "index.mjs"), "--daemon"],
  { detached: true, stdio: ["ignore", fd, fd], windowsHide: true, env: process.env }
);
child.unref();
closeSync(fd);
console.log(`DAEMON_PID=${child.pid}`);
