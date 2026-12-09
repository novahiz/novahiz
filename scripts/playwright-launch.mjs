#!/usr/bin/env node
// Lanceur Playwright de Novahiz (LOT 1) : attribue un profil libre a cette
// session avant de demarrer le serveur MCP, et rend le bail a la sortie.
//
//   node scripts/playwright-launch.mjs --browser=msedge [--user-data-dir=<base>]
//   node scripts/playwright-launch.mjs --status          # qui tient quoi
//   node scripts/playwright-launch.mjs --release <slot>  # libere un bail perime
//
// Le premier occupant prend le profil de base (persistant) ; les sessions
// concurrentes prennent des profils freres numerotes, eux aussi persistants.
// Aucun navigateur n'est tue par ce script.
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { acquire, inventory, leaseDir, profileForSlot, purgeStale, readLeases, reclaimStale, release } from "../dist/playwright-lease.js";

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, "..", "vendor", "mcp", "playwright", "cli.js");
const args = process.argv.slice(2);
const dir = leaseDir();

function baseProfile() {
  const flag = args.find((a) => a.startsWith("--user-data-dir="));
  if (flag) return flag.slice("--user-data-dir=".length);
  if (process.env.NOVAHIZ_PLAYWRIGHT_PROFILE) return process.env.NOVAHIZ_PLAYWRIGHT_PROFILE;
  return join(homedir(), ".opencode", "playwright-profile");
}

function printInventory() {
  const { active, stale } = inventory(dir);
  for (const lease of active) {
    console.log(`slot ${lease.slot}  pid ${lease.pid}  depuis ${lease.startedAt}  ${lease.profile}${lease.label ? `  (${lease.label})` : ""}`);
  }
  for (const lease of stale) {
    console.log(`slot ${lease.slot}  PERIME (pid ${lease.pid} mort)  ${lease.profile}`);
  }
  if (active.length === 0 && stale.length === 0) console.log("aucun bail actif");
}

if (args.includes("--status")) {
  printInventory();
  process.exit(0);
}

const releaseIndex = args.indexOf("--release");
if (releaseIndex !== -1) {
  const slot = Number(args[releaseIndex + 1]);
  const leases = readLeases(dir);
  const { active, stale } = reclaimStale(leases);
  const target = leases.find((lease) => lease.slot === slot);
  if (!target) {
    console.log(`slot ${slot} : aucun bail`);
    process.exit(1);
  }
  if (active.some((lease) => lease.slot === slot) && !args.includes("--force")) {
    console.log(`slot ${slot} tenu par le pid ${target.pid} vivant : --force pour le liberer quand meme`);
    process.exit(1);
  }
  purgeStale(dir, stale);
  release(dir, slot, target.pid);
  console.log(`slot ${slot} libere`);
  process.exit(0);
}

const passthrough = args.filter((a) => !a.startsWith("--user-data-dir="));
const base = baseProfile();
const lease = acquire(dir, base, process.pid, new Date(), undefined, undefined, process.env.NOVAHIZ_SESSION_LABEL ?? "");
if (!lease) {
  console.error(`novahiz: aucun profil Playwright libre (${dir}).`);
  printInventory();
  console.error("novahiz: libere un bail perime avec --release <slot>, ou ferme la session qui tient le navigateur.");
  process.exit(1);
}

console.error(`novahiz: profil Playwright slot ${lease.slot} -> ${lease.profile}`);

const child = spawn(process.execPath, [cli, ...passthrough, `--user-data-dir=${lease.profile}`], {
  stdio: "inherit",
  windowsHide: true
});

let released = false;
function releaseOnce() {
  if (released) return;
  released = true;
  release(dir, lease.slot, process.pid);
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
  console.error(`novahiz: impossible de demarrer Playwright: ${error.message}`);
  releaseOnce();
  process.exit(1);
});
