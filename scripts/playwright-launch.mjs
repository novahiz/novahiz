#!/usr/bin/env node
// Lanceur Playwright de Novahiz : UNE seule instance de navigateur, UN seul
// profil persistant, et un onglet par session.
//
//   node scripts/playwright-launch.mjs --browser=msedge [--user-data-dir=<base>]
//   node scripts/playwright-launch.mjs --status          # navigateur + sessions
//   node scripts/playwright-launch.mjs --release <pid>   # libere un bail perime
//   node scripts/playwright-launch.mjs --stop            # ferme le navigateur partage
//
// Pourquoi : un profil Chromium ne peut être tenu que par un processus. La
// réponse n'est pas un profil de plus par session (ancienne conception LOT 1 :
// plusieurs instances, un état de connexion éclaté), c'est UN navigateur
// partagé : la première session le lance avec le profil, les suivantes s'y
// attachent par CDP et ouvrent leur propre onglet. Aucune session ne tue le
// navigateur ni ne ferme les onglets d'une autre.
//
// Limite assumée et dite : une connexion CDP expose tout le contexte. La
// séparation des onglets est coopérative (règle de l'agent : ouvrir son onglet
// avant d'agir, ne jamais fermer un onglet qu'on n'a pas ouvert). Sur une
// plateforme sans CDP (WebKit sous Linux/macOS), le profil unique est conservé
// et les sessions sont sérialisées : la seconde est refusée, jamais un profil
// parallèle.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  acquireBrowserLock,
  acquireSession,
  browserStateLive,
  clearBrowserState,
  leaseDir,
  lockIsStale,
  profileLocked,
  readBrowserState,
  releaseBrowserLock,
  releaseSession,
  sessionInventory,
  writeBrowserState
} from "../dist/playwright-lease.js";

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, "..", "vendor", "mcp", "playwright", "cli.js");
const args = process.argv.slice(2);
const dir = leaseDir();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function baseProfile() {
  const flag = args.find((a) => a.startsWith("--user-data-dir="));
  if (flag) return flag.slice("--user-data-dir=".length);
  if (process.env.NOVAHIZ_PLAYWRIGHT_PROFILE) return process.env.NOVAHIZ_PLAYWRIGHT_PROFILE;
  return join(homedir(), ".opencode", "playwright-profile");
}

function edgeCandidates() {
  const override = process.env.NOVAHIZ_EDGE_PATH;
  const list = [];
  if (override) list.push(override);
  if (process.platform === "win32") {
    const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    for (const root of roots) list.push(join(root, "Microsoft", "Edge", "Application", "msedge.exe"));
  } else if (process.platform === "darwin") {
    list.push("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
  } else {
    list.push("/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable", "/opt/microsoft/msedge/microsoft-edge");
  }
  return list.filter((candidate) => existsSync(candidate));
}

function printStatus() {
  const state = readBrowserState(dir);
  if (!state) {
    console.log("navigateur : aucun processus partagé enregistré");
  } else {
    const live = browserStateLive(state);
    console.log(`navigateur : pid ${state.pid}  CDP ${state.port}  depuis ${state.startedAt}${live ? "" : "  PERIME (pid mort)"}`);
  }
  const { attached, stale } = sessionInventory(dir);
  for (const session of attached) console.log(`session ${session.pid}  attachée depuis ${session.startedAt}${session.label ? `  (${session.label})` : ""}`);
  for (const session of stale) console.log(`session ${session.pid}  PERIMEE  ${session.startedAt}`);
  if (!state && attached.length === 0 && stale.length === 0) console.log("aucun état");
}

if (args.includes("--status")) {
  printStatus();
  process.exit(0);
}

if (args.includes("--stop")) {
  const state = readBrowserState(dir);
  if (!state) {
    console.log("navigateur : rien à arrêter");
    process.exit(0);
  }
  let stopped = false;
  if (browserStateLive(state)) {
    try {
      process.kill(state.pid);
      stopped = true;
    } catch {
      stopped = false;
    }
  }
  // Le pid enregistré peut mourir avant le navigateur (Edge se relance) :
  // la fermeture par CDP couvre ce cas, sur toutes les plateformes.
  if (!stopped) stopped = await closeBrowserViaCdp(state.port);
  if (!stopped) {
    // La fermeture peut couper la socket avant un close propre : ce qui compte
    // est le résultat observable, pas le code de retour de la socket.
    await sleep(500);
    stopped = !(await cdpReachable(state.port));
  }
  console.log(
    stopped
      ? `navigateur arrêté (pid enregistré ${state.pid}, CDP ${state.port})`
      : `navigateur non joignable (pid ${state.pid}, CDP ${state.port}) : état effacé`
  );
  clearBrowserState(dir);
  process.exit(0);
}

const releaseIndex = args.indexOf("--release");
if (releaseIndex !== -1) {
  const pid = Number(args[releaseIndex + 1]);
  console.log(releaseSession(dir, pid) ? `session ${pid} libérée` : `session ${pid} : aucun bail`);
  process.exit(0);
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function cdpReachable(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Ferme le navigateur par CDP plutôt que par pid : Edge peut relancer son
 * processus et le pid enregistré au lancement n'est alors plus le bon.
 */
async function closeBrowserViaCdp(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) });
    const version = await response.json();
    const url = version.webSocketDebuggerUrl;
    if (typeof url !== "string" || url.length === 0) return false;
    return await new Promise((resolve) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => {
        try {
          socket.close();
        } catch {
          /* déjà fermé */
        }
        resolve(false);
      }, 4000);
      socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: "Browser.close" }));
      socket.onclose = () => {
        clearTimeout(timer);
        resolve(true);
      };
      socket.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

async function waitForCdp(port, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await cdpReachable(port)) return true;
    await sleep(150);
  }
  return false;
}

/** One launch at a time: wait for a live holder, break a dead one. */
async function takeLock(timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (acquireBrowserLock(dir)) return true;
    if (lockIsStale(dir)) {
      releaseBrowserLock(dir);
      continue;
    }
    await sleep(150);
  }
  return false;
}

async function ensureSharedBrowser(profile) {
  await takeLock();
  try {
    const state = readBrowserState(dir);
    // La vie se prouve par le point CDP, pas par le pid : Edge peut relancer
    // son processus et laisser un pid mort derrière un navigateur vivant.
    if (state && (await cdpReachable(state.port))) return { port: state.port, launched: false };
    if (state) clearBrowserState(dir);

    const executable = edgeCandidates()[0];
    if (!executable) return { error: "Microsoft Edge introuvable (NOVAHIZ_EDGE_PATH pour le désigner)" };
    const port = await freePort();
    const child = spawn(
      executable,
      [
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "about:blank"
      ],
      { detached: true, stdio: "ignore", windowsHide: false }
    );
    child.unref();
    if (!(await waitForCdp(port))) {
      return {
        error:
          `Edge n'écoute pas le CDP sur ${port}. Un Edge déjà ouvert sur ce profil (ou un ancien processus) garde le dossier : ` +
          `ferme ses fenêtres puis relance, ou \`node scripts/playwright-launch.mjs --stop\`.`
      };
    }
    writeBrowserState(dir, { pid: child.pid, port, startedAt: new Date().toISOString(), executable });
    return { port, launched: true };
  } finally {
    releaseBrowserLock(dir);
  }
}

const passthrough = args.filter((a) => !a.startsWith("--user-data-dir=") && !a.startsWith("--cdp-endpoint="));
const profile = baseProfile();
const session = acquireSession(dir, process.pid, new Date(), process.env.NOVAHIZ_SESSION_LABEL ?? "");
console.error(`novahiz: navigateur partagé, profil unique ${profile} (session ${session.pid})`);

let spawnArgs;
if (process.platform === "win32" || edgeCandidates().length > 0) {
  const shared = await ensureSharedBrowser(profile);
  if (shared.error) {
    console.error(`novahiz: ${shared.error}`);
    releaseSession(dir, process.pid);
    process.exit(1);
  }
  if (shared.launched) console.error(`novahiz: navigateur partagé lancé sur le port CDP ${shared.port}`);
  else console.error(`novahiz: attaché au navigateur partagé (port CDP ${shared.port})`);
  spawnArgs = [cli, ...passthrough.filter((a) => !a.startsWith("--browser=")), `--cdp-endpoint=http://127.0.0.1:${shared.port}`];
} else {
  // Pas de CDP hors Chromium : profil unique, une session à la fois.
  if (profileLocked(profile)) {
    console.error(`novahiz: le profil ${profile} est déjà tenu par une autre session.`);
    console.error("novahiz: une seule instance de navigateur est autorisée ; attends sa fin ou libère-la (--status).");
    releaseSession(dir, process.pid);
    process.exit(1);
  }
  spawnArgs = [cli, ...passthrough];
}

const child = spawn(process.execPath, spawnArgs, { stdio: "inherit", windowsHide: true });

let released = false;
function releaseOnce() {
  if (released) return;
  released = true;
  releaseSession(dir, process.pid);
}
process.on("exit", releaseOnce);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    child.kill(signal);
  });
}
child.on("exit", (code) => {
  releaseOnce();
  process.exit(code ?? 1);
});
child.on("error", (error) => {
  console.error(`novahiz: impossible de démarrer Playwright: ${error.message}`);
  releaseOnce();
  process.exit(1);
});
