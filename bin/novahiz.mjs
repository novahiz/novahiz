#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

// engines: node >=22.18. Node strips types only OUTSIDE node_modules
// (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING), so:
//  - in the repo (or any checkout), run src/cli.ts directly;
//  - under node_modules, run the compiled dist/cli.js shipped by `prepare`.
const [major, minor] = process.versions.node.split(".").map((value) => Number.parseInt(value, 10));
if (major < 22 || (major === 22 && minor < 18)) {
  process.stderr.write(
    `novahiz requires Node 22.18 or later (found ${process.versions.node}). Upgrade Node: https://nodejs.org/\n`
  );
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const underNodeModules = root.replace(/\\/g, "/").toLowerCase().includes("/node_modules/");
const dist = join(root, "dist", "cli.js");

// npm 11.16+ blocks install scripts unless `allowScripts` covers them, and a
// global install (`npm install -g`) has no package.json to record that
// approval in — so the postinstall can be skipped silently and the machine is
// left half configured. The first real `novahiz` run therefore finishes the
// job, in two passes:
//   1. no install manifest -> install the core (skills, plugin, agent, config);
//   2. manifest says extrasPending -> run the network/system extras once
//      (providers, global MCP servers, Obsidian vault, npm refresh).
// Opt out with NOVAHIZ_AUTOINSTALL=0 (both passes) or NOVAHIZ_NO_EXTRAS=1
// (extras only). A repo checkout keeps its explicit `novahiz-install`.
function readManifest(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

if (underNodeModules && process.env.NOVAHIZ_AUTOINSTALL !== "0") {
  const args = process.argv.slice(2);
  const infoOnly = args.length > 0 && args.every((arg) => ["-v", "-V", "--version", "--help", "-h"].includes(arg));
  const home = process.env.NOVAHIZ_HOME ? resolve(process.env.NOVAHIZ_HOME) : join(homedir(), ".config", "novahiz");
  const manifestPath = join(home, ".novahiz-install.json");
  const manifest = readManifest(manifestPath);
  const installer = join(root, "install", "install.mjs");
  const runInstaller = (mode, reason) => {
    process.stderr.write(`novahiz: ${reason}\n`);
    const setup = spawnSync(process.execPath, [installer, "--yes", mode], {
      stdio: "inherit",
      cwd: root,
      env: process.env
    });
    if (setup.status !== 0) {
      process.stderr.write(`novahiz: setup (${mode}) did not complete; re-run it with \`novahiz-install ${mode}\`.\n`);
    }
    return setup.status === 0;
  };
  if (!infoOnly && manifest === null) {
    const coreOk = runInstaller("--core", "first run - installing the core (the npm postinstall was skipped or did not finish).");
    // Meme lancement, deux passes : le premier appel doit tout laisser pret, pas
    // seulement le core. Les extras restent optionnels via NOVAHIZ_NO_EXTRAS=1.
    if (coreOk && process.env.NOVAHIZ_NO_EXTRAS !== "1") {
      runInstaller("--extras", "installing the extras (providers, global MCP servers, Obsidian vault). One time only; skip with NOVAHIZ_NO_EXTRAS=1.");
    }
    // npm 11.16+ bloque les scripts de lifecycle tant que le paquet n'est pas
    // autorise, et une installation globale n'a aucun package.json ou inscrire
    // cette autorisation : le premier lancement fait le travail a la place.
    // Cette ligne dit comment le deplacer dans `npm install` si on le prefere.
    if (coreOk) {
      process.stderr.write(
        "novahiz: to run install scripts during `npm install`, allow this package once: npm config set allow-scripts=novahiz --location=user\n"
      );
    }
  } else if (!infoOnly && manifest?.extrasPending === true && process.env.NOVAHIZ_NO_EXTRAS !== "1") {
    runInstaller("--extras", "finishing the setup installed earlier (providers, global MCP servers, Obsidian vault). One time only; skip with NOVAHIZ_NO_EXTRAS=1.");
  }
}

// The compiled CLI is the portable entrypoint on every platform, not just
// under node_modules: Node 24 on Linux is built without TypeScript support
// (ERR_NO_TYPESCRIPT), and a checkout may not carry the strip-types flag.
// dist/cli.js is produced by `prepare` and copied into the installed home,
// so it works identically on Windows, Linux and macOS.
let target;
if (existsSync(dist)) {
  target = dist;
} else if (underNodeModules) {
  process.stderr.write(
    "novahiz: dist/cli.js is missing from this package copy.\n" +
      "novahiz: npm blocked the `prepare` script (allow-scripts). Reinstall with:\n" +
      "novahiz:   npm install -g --allow-scripts=novahiz novahiz\n"
  );
  process.exit(1);
} else {
  process.stderr.write(
    "novahiz: dist/cli.js is missing from this checkout. Build it with `npm run prepare`.\n"
  );
  process.exit(1);
}

await import(pathToFileURL(target).href);
