#!/usr/bin/env node
import { cpSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
// Resolveur partage avec le lanceur MCP : l'installateur ne declare le serveur
// `agent` que si un binaire est vraiment present pour l'OS de l'utilisateur.
import { resolveAgentDesktopBinary } from "../mcp/agent-desktop/resolve.mjs";
import {
  AUTONOMY_PERMISSIONS,
  AUTONOMY_POLICIES,
  antigravityAgentMarkdown,
  antigravityMcpServers,
  claudeCodeAgentMarkdown,
  claudeCodeMcpConfigPath,
  claudeCodeMcpServers,
  canStripTypes,
  cleanupPreviousInstall,
  cliEntryChoice,
  COMPACTION_CONFIG,
  copyFileWithBackup,
  copyInto,
  defaultConfig,
  deferOpencodePhase,
  detectedHarnesses,
  HARNESS_IDS,
  HARNESS_LABELS,
  agentDesktopHeadedFlag,
  findNpmAncestorPid,
  harnessCliPresent,
  harnessConfigDir,
  installMode,
  loadManifest,
  mergeBackups,
  mergeCreated,
  nodeVersionOk,
  normalisedSha256,
  NovahizHome,
  opencodeConfigDir,
  parseArgs,
  playwrightBrowserFlag,
  playwrightLauncherPath,
  playwrightProfileDir,
  playwrightProfileFlag,
  readJson,
  reconcileAgentDesktopCommand,
  reconcileAntigravityMcp,
  reconcileClaudeCodeMcp,
  reconcileClaudeCodeGateHook,
  reconcileClaudeCodePermissions,
  reconcileAutonomyPolicy,
  reconcileCompactionConfig,
  reconcileGlobalMemory,
  reconcilePlaywrightCommand,
  reconcileSkillspectorMcp,
  reconcileSkillRoots,
  repoRoot,
  retiredSkillDirs,
  saveManifest,
  shellSetting,
  skillNamesIn,
  skillspectorCommand,
  spawnHost,
  waitForDeferredPhase,
  writeJson
} from "./lib.mjs";
import { createPrompt } from "./prompt.mjs";
import { createInstallerUI } from "./ui.mjs";

// Retourne les arguments complets pour spawnSync afin d'exécuter le CLI
// Novahiz depuis le home. Préfère dist/cli.js (JS compilé, fonctionne sur
// tous les builds Node, y compris ceux sans support TypeScript compilé) et
// tombe sur src/cli.ts avec --experimental-strip-types si dist manque.
// Derniere modification de l'arbre source. Comparer `src/cli.ts` ne suffit pas :
// une commande vit dans `src/commands/*.ts`, donc on peut editer la source sans
// bouger l'entree — constate en reel, `memory global` reste rejete en "unknown
// subcommand" alors que la source le porte.
function newestMtime(dir) {
  let newest = 0;
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else {
        const modified = statSync(path).mtimeMs;
        if (modified > newest) newest = modified;
      }
    }
  };
  walk(dir);
  return newest;
}

function cliSpawnArgs(home, ...args) {
  const cliJs = join(home, "dist", "cli.js");
  const cliTs = join(home, "src", "cli.ts");
  const srcDir = join(home, "src");
  const hasJs = existsSync(cliJs);
  const hasTs = existsSync(cliTs) && existsSync(srcDir);
  // `dist` est un artefact de build : dans un checkout de developpement il peut
  // dater de plusieurs heures, et l'installateur executerait alors un CLI sans
  // les commandes qu'il vient d'ajouter. On prend la source quand elle est plus
  // recente, mais seulement si ce Node sait lire TypeScript : sur un build sans
  // support (Kali, Debian), --experimental-strip-types meurt sur
  // ERR_NO_TYPESCRIPT et un dist legerement ancien vaut mieux qu'aucun CLI.
  const choice = cliEntryChoice({
    hasJs,
    hasTs,
    sourceNewer: hasJs && hasTs ? newestMtime(srcDir) > statSync(cliJs).mtimeMs : false,
    strippable: canStripTypes()
  });
  if (choice === "source") return [process.execPath, "--experimental-strip-types", cliTs, ...args];
  if (choice === "dist") return [process.execPath, cliJs, ...args];
  return null;
}

// Etapes visibles par l'utilisateur, dans l'ordre reel d'execution. La barre
// de progression se base sur cette liste : toute section ajoutee ici doit
// appeler ui.step() une fois (les sauts conditionnels passent par
// ui.finishStep("skip")).
const STEPS = [
  "Preflight & harnesses",
  "Core files",
  "Skills",
  "Plugin, agent & commands",
  "Configuration",
  "Catalog & dependencies",
  "MCP servers",
  "Harness config",
  "Obsidian vault (second-memory)",
  "Finalize",
  "Cleanup previous install"
];

/**
 * Inventaire des fichiers retires du paquet (`install/retired.json`).
 *
 * Le manifeste d'installation ne peut pas connaitre ce qu'une version
 * anterieure a copie avant que ce champ existe : cet inventaire comble le trou.
 * Il est lu depuis le paquet installe, jamais depuis le home, pour qu'une
 * installation ne puisse pas elargir elle-meme la liste de ce qu'elle efface.
 * Un fichier absent ou illisible rend une liste vide : le nettoyage retombe
 * alors sur le seul manifeste, jamais sur une supposition.
 */
function readRetired() {
  const parsed = readJson(join(repoRoot(import.meta.url), "install", "retired.json"), { files: [] });
  return Array.isArray(parsed?.files) ? parsed : { files: [] };
}

const CORE_ITEMS = [
  "src",
  "catalog",
  "bin",
  "install",
  "mcp",
  "adapters",
  "skills",
  "vendor",
  "docs",
  "scripts",
  "dist",
  "package.json",
  // npm ne publie jamais `package-lock.json`. Le lockfile est donc livre sous
  // un alias et restaure sous son vrai nom dans le home: sans lui, le rapport
  // de sante npm annonce trois dependances manquantes avant meme que
  // `npm install` n'ait tourne (observe sous WSL avec 0.13.2).
  "novahiz-package-lock.json",
  "tsconfig.json",
  "LICENSE",
  "README.md",
  "NOTICE.md",
  "CHANGELOG.md",
  // Le registre des correctifs mesures, cite par le CHANGELOG : une maison
  // installee doit pouvoir le lire, pas seulement un checkout.
  "improvements.md",
  "novahiz.config.example.json"
];

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const dryRun = Boolean(flags["dry-run"]);
  // Phase harness rejetee hors du cycle de vie npm (voir lib.mjs) : sous
  // postinstall, le passage synchronise n'ecrit plus que dans NOVAHIZ_HOME —
  // jamais dans le dossier de config du harness que le serveur surveille.
  const deferOpencode = deferOpencodePhase(flags);
  const force = Boolean(flags.force);
  // --clean : efface, a la fin du passage, les fichiers poses par une
  // installation precedente qui ne sont plus livres. Par defaut inactif : une
  // premiere installation ne doit pas declencher de suppression. C'est
  // `novahiz upgrade --apply` qui l'active.
  const clean = Boolean(flags.clean);
  // Deux modes, deux moments. Le postinstall npm passe --core : un
  // `npm install -g` ne doit jamais attendre un mot de passe sudo, un brew ou
  // un telechargement. Le premier lancement de `novahiz` rejoue --extras. Sans
  // drapeau, `novahiz-install` fait tout, comme avant.
  const mode = installMode(flags);
  const runCore = mode.core;
  const runExtras = mode.extras;
  const withSkills = !flags["no-skills"];
  const root = repoRoot(import.meta.url);
  const home = NovahizHome(flags);
  const yes = Boolean(flags.yes) || Boolean(flags["yes"]);
  const interactive = !yes && !dryRun && (Boolean(flags.interactive) || process.stdin.isTTY === true);

  // Un seul installateur, un seul harness a la fois. Chaque harness a son
  // dossier : ~/.config/opencode pour OpenCode, ~/.gemini/config pour
  // Antigravity (App, CLI et IDE lisent ce dossier personnel). `--scope=project`
  // ne concerne qu'OpenCode : Antigravity n'a pas de dossier de harness local.
  const dirFor = (name) => {
    if (flags.scope === "project") {
      if (name === "antigravity") return resolve(".agents");
      if (name === "claude-code") return resolve(".claude");
      return resolve(".opencode");
    }
    const inherited = process.env.NOVAHIZ_HARNESS_CONFIGDIR;
    if (inherited && process.env.NOVAHIZ_HARNESS === name) return inherited;
    return harnessConfigDir(name);
  };
  const harnessDirs = {
    opencode: dirFor("opencode"),
    antigravity: dirFor("antigravity"),
    "claude-code": dirFor("claude-code")
  };
  // Antigravity s'installe par son programme officiel, jamais via npm.
  const harnessPackages = { opencode: "opencode-ai" };
  const detected = detectedHarnesses(harnessDirs);

  // Choix du harness : --harness > choix enregistre (phase differee, rejeu
  // d'extras, manifeste) > question au terminal > detection > OpenCode.
  // La question est posee meme avec --yes : ce drapeau ne concerne que les
  // confirmations de providers, pas le harness cible.
  const flagHarness = typeof flags.harness === "string" ? flags.harness.trim().toLowerCase() : "";
  const manifestHarness = String(loadManifest(home)?.harness ?? "").toLowerCase();
  const savedHarness = HARNESS_IDS.includes(manifestHarness) ? manifestHarness : "";
  const deferredHarness = String(process.env.NOVAHIZ_HARNESS ?? "").toLowerCase();
  const canAskHarness = !dryRun && (Boolean(flags.interactive) || process.stdin.isTTY === true);
  const suggested = detected[0] ?? "opencode";
  let harnessChoice = "";
  if (HARNESS_IDS.includes(flagHarness)) harnessChoice = flagHarness;
  else if (HARNESS_IDS.includes(deferredHarness)) harnessChoice = deferredHarness;
  else if (savedHarness) harnessChoice = savedHarness;
  else if (canAskHarness) {
    const prompt = createPrompt();
    harnessChoice = await prompt.choose(
      "Which harness should Novahiz be installed on?",
      HARNESS_IDS,
      suggested
    );
    prompt.close();
  } else harnessChoice = suggested;
  const configured = [harnessChoice];
  const configDir = harnessDirs[harnessChoice];
  const harnessLabel = HARNESS_LABELS[harnessChoice];
  const skillsDir = join(configDir, "skills");
  const pluginsDir = join(configDir, "plugins");

  // Banniere + journal d'etape : ui.note route l'ancien note() (prefixe
  // dry-run gere par ui), ui.step decoupe le flux en sections affichees.
  const ui = createInstallerUI({ steps: STEPS, dryRun });
  ui.banner();

  const note = (message) => ui.note(String(message).replace(/^\n+/, ""));

  note(`novahiz home: ${home}`);
  note(`${harnessLabel} config: ${configDir}`);
  note(
    mode.mode === "core"
      ? "mode: core (providers, vault and MCP globals run at the first novahiz call)"
      : mode.mode === "extras"
        ? "mode: extras (core already installed, replaying providers, vault and MCP globals)"
        : "mode: all (core and extras in one pass)"
  );

  if (!nodeVersionOk()) {
    const message = `Node ${process.versions.node} is too old. Node 22.18 or later is required.`;
    if (dryRun) {
      // postinstall (`npm install novahiz`) runs this in dry-run mode and must
      // never fail the parent install on an older Node — warn and keep going.
      note(`WARNING: ${message} The novahiz CLI will not run until Node is upgraded.`);
    } else {
      process.stderr.write(`${message}\n`);
      process.exit(1);
    }
  }

  // Phase differee, spawn des le debut du postinstall : l'enfant attendra la
  // mort de ce postinstall puis de npm avant d'ecrire quoi que ce soit dans
  // la config du harness. Detache tot (detached + unref) : un redemarrage
  // du harness qui tuerait npm ne l'atteint plus.
  const deferLogPath = deferOpencode && !dryRun ? join(home, "install-deferred.log") : null;
  if (deferLogPath) {
    mkdirSync(home, { recursive: true });
    const npmAncestor = findNpmAncestorPid();
    const logFd = openSync(deferLogPath, "a");
    // argv[1] du parent = ce meme script : l'enfant doit le recevoir, sinon
    // node interprete --yes comme une option sienne ("bad option: --yes").
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), "--deferred-opencode"], {
      // cwd = home, NOT the inherited package dir: a process whose cwd sits
      // inside node_modules\novahiz makes any npm retire of that directory
      // fail with EBUSY on Windows (that is what let the nested-update
      // rollback restore the old package). The child lives for minutes, so
      // it must never hold the package dir. ConfigDir is therefore passed in
      // the environment so the child keeps the exact same harness choice.
      cwd: home,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: {
        ...process.env,
        NOVAHIZ_DEFERRED: "1",
        NOVAHIZ_HARNESS: harnessChoice,
        NOVAHIZ_HARNESS_CONFIGDIR: configDir,
        NOVAHIZ_WAIT_PARENT_PID: String(process.pid),
        NOVAHIZ_WAIT_PID: npmAncestor === null ? "" : String(npmAncestor),
      },
      windowsHide: true,
    });
    child.unref();
    closeSync(logFd);
    note(`${harnessLabel} config phase deferred (npm still running) - log: ${deferLogPath}`);
  }

  let providersChoice = null;

  if (interactive) {
    const prompt = createPrompt();
    const providers = readJson(join(root, "catalog", "providers.json"), []);
    process.stdout.write("\nnovahiz setup\n");
    process.stdout.write(`  Home:            ${home}\n`);
    process.stdout.write(`  ${harnessLabel} config: ${configDir}\n`);
    process.stdout.write(`  Skills:          ${skillsDir}\n`);
    process.stdout.write(`  Agent:           ${join(configDir, "agent", "novahiz.md")}\n`);
    process.stdout.write("\nProviders (optional, installed on your machine, never copied into the repo):\n");
    for (const provider of providers) {
      const source = provider.source ? ` ${provider.source}` : "";
      process.stdout.write(`  [${provider.kind}] ${provider.id} - ${provider.purpose ?? ""}${source}\n`);
    }
    process.stdout.write("\n");
    const proceed = await prompt.confirm("Install the Novahiz core (skills, plugin, agent)?", true);
    if (!proceed) {
      prompt.close();
      process.stdout.write("Aborted. Nothing was written.\n");
      return;
    }
    providersChoice = await prompt.confirm("Install provider packages and their prerequisites now?", true);
    prompt.close();
  }

  // Harness resolution: --harness flag > saved choice > terminal question >
  // detection (fallback opencode so a fresh machine still gets a baseline).
  // `configured` holds exactly one harness: nothing of the other one is ever
  // installed, detected into the catalog, or written to disk.
  ui.step("Preflight & harnesses");
  note(`Harness to configure: ${harnessLabel}`);

  // Auto-install the CLI of every selected harness that is entirely absent
  // (no config dir and no binary). A harness already on the machine - CLI or
  // desktop config dir - is left alone, and a harness that was not selected
  // is never installed nor configured. Failures stay non-blocking, like the
  // historical opencode behaviour.
  for (const name of configured) {
    const hasCli = harnessCliPresent(name);
    const hasDir = existsSync(harnessDirs[name]);
    if (hasCli) {
      note(`${name} detected.`);
      continue;
    }
    if (hasDir) {
      note(`${name} config present in ${harnessDirs[name]}; ${name} CLI not on PATH (optional).`);
      continue;
    }
    const pkg = harnessPackages[name];
    if (!pkg) {
      note(`${name} CLI not found. Install it from its official installer; Novahiz will configure it when present. (non-blocking)`);
      continue;
    }
    if (!runExtras) {
      note(`${name} not detected. Global install deferred (extras run at the first novahiz call).`);
      continue;
    }
    if (dryRun) {
      note(`Would install ${name} globally (npm install -g ${pkg}).`);
      continue;
    }
    note(`${name} not detected. Global installation...`);
    // stdio:inherit : l'enfant ecrit directement dans le terminal — la ligne
    // vivante est suspendue pour eviter tout chevauchement.
    ui.suspend();
    const installResult = spawnHost("npm", ["install", "-g", pkg], { stdio: "inherit" });
    ui.resume();
    if (installResult.status !== 0) {
      note(`WARNING: Failed to install ${name} automatically (non-blocking). Run: npm install -g ${pkg}`);
    } else {
      note(`${name} installed successfully.`);
    }
  }

  if (!dryRun && !deferOpencode) {
    for (const name of configured) {
      if (!existsSync(harnessDirs[name])) mkdirSync(harnessDirs[name], { recursive: true });
    }
  }

  const created = [];
  const backups = [];
  let coreCopied = false;
  let configCreated = false;
  // Cause d'arret du nettoyage final. Une exception empeche deja d'atteindre la
  // fin du script ; ce drapeau couvre le cas qu'une exception ne signale pas :
  // un sous-processus qui sort sur un code non nul (catalogue, dependances).
  let stepFailure = null;
  let freshInstall = false;

  const sameRoot = resolve(root) === resolve(home);
  ui.step("Core files");
  if (!runCore) {
    note("Core copy skipped (--extras): the core is already in place.");
    ui.finishStep("skip", "extras mode");
  }
  if (runCore && !sameRoot) {
    note(`Copying core to ${home}`);
    if (!dryRun) mkdirSync(home, { recursive: true });
    for (const item of CORE_ITEMS) {
      const source = join(root, item);
      if (!existsSync(source)) continue;
      if (dryRun) {
        note(`  + ${item === "novahiz-package-lock.json" ? "package-lock.json" : item}`);
        continue;
      }
      const targetName = item === "novahiz-package-lock.json" ? "package-lock.json" : item;
      const target = join(home, targetName);
      // Audit 2026-10-13: le home du novahiz est une COPIE du paquet npm.
      // Sauvegarder les anciens fichiers du paquet ne peut rien sauver (npm en
      // possede l'original) et ne fait qu'accumuler du litter: 235 des 320
      // *.novahiz-bak de l'installation venaient de la. Seul catalog/ garde sa
      // sauvegarde: c'est de la configuration editee par l'utilisateur
      // (categories, rules, providers, overrides, vault-structure) qui n'est
      // recuperable nulle part ailleurs. Les copies vers le configDir opencode
      // (skills, plugin, agent, commands) gardent, elles, leurs sauvegardes:
      // ce sont elles que `novahiz uninstall` restaure.
      const itemBackup = item === "catalog";
      if (statSync(source).isDirectory()) {
        const result = copyInto(source, target, itemBackup);
        created.push(...result.created);
        backups.push(...result.backups);
      } else {
        const result = copyFileWithBackup(source, target, itemBackup);
        if (result.created) created.push(result.created);
        if (result.backup) backups.push(result.backup);
      }
    }
    // npm never publishes a node_modules folder, even inside a vendored
    // directory. The Playwright MCP dependency closure is shipped as
    // `lib-deps`; materialise it as node_modules in the installed home so
    // `require()` resolves exactly as in the package we tested.
    const libDeps = join(root, "vendor", "mcp", "playwright", "lib-deps");
    const vendoredModules = join(home, "vendor", "mcp", "playwright", "node_modules");
    if (!dryRun && existsSync(libDeps) && !existsSync(vendoredModules)) {
      const result = copyInto(libDeps, vendoredModules, false);
      created.push(...result.created);
      note(`  vendor deps: ${relative(home, vendoredModules)} (${result.total} files)`);
    }
    coreCopied = true;
  }

  ui.step("Skills");
  if (!runCore) {
    note("Skills copy skipped (--extras).");
    ui.finishStep("skip", "extras mode");
  }
  if (runCore && deferOpencode) {
    note(`${harnessLabel} skills copy deferred to the post-npm phase.`);
    ui.finishStep("skip", "deferred");
  }
  if (runCore && !deferOpencode && withSkills) {
    const skillsSource = existsSync(join(home, "skills")) ? join(home, "skills") : join(root, "skills");
    if (existsSync(skillsSource)) {
      // Dedup only against roots the catalog actually scans (see
      // skillRoots): ~/.agents/skills is the only external root.
      const externalRoots = [join(homedir(), ".agents", "skills")];
      const alreadyInstalled = skillNamesIn(externalRoots);
      // renamed: the outer `force` (--force, config overwrite) lives in the
      // same function scope — shadowing it here was correct but unreadable.
      const forceSkills = Boolean(flags["force-skills"]);
      const entries = readdirSync(skillsSource, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .sort((a, b) => (a.name < b.name ? -1 : 1));
      const skipped = forceSkills
        ? []
        : entries.filter((entry) => alreadyInstalled.has(entry.name)).map((entry) => entry.name);
      const toCopy = entries.filter((entry) => !skipped.includes(entry.name));
      note(`Installing skills in ${skillsDir} (${toCopy.length} to copy, ${skipped.length} already present elsewhere)`);
      if (!dryRun) {
        let total = 0;
        let added = 0;
        let saved = 0;
        for (const entry of toCopy) {
          const result = copyInto(join(skillsSource, entry.name), join(skillsDir, entry.name), true);
          created.push(...result.created);
          backups.push(...result.backups);
          total += result.total;
          added += result.created.length;
          saved += result.backups.length;
        }
        note(`  ${total} files, ${added} new, ${saved} backups`);
      }
      if (skipped.length > 0) {
        note(`  already present in another root, not copied: ${skipped.join(", ")}`);
        note("  Restart with --force-skills to copy them anyway.");
      }
    } else {
      note(`No skills folder found at ${skillsSource}`);
    }
  }

  // opencode charge automatiquement les .ts de <config>/plugins. Preuve E2E:
  // le tableau "plugin" de la config pointait vers ce depôt alors que les
  // plugins charges venaient de <config>/plugins — le tableau est donc retire
  // du modele de config, une entree fichier y declenchait l'avertissement
  // "configured plugin path must be a directory" a chaque demarrage.
  ui.step("Plugin, agent & commands");
  if (!runCore) {
    note("Plugin, agent and commands skipped (--extras).");
    ui.finishStep("skip", "extras mode");
  }
  if (runCore && deferOpencode) {
    note("Plugin, agent & commands deferred to the post-npm phase.");
    ui.finishStep("skip", "deferred");
  }
  for (const pluginFile of ["novahiz-plugin.ts", "novahiz-token-economy.ts"]) {
    const pluginSource = join(home, "adapters", "opencode", pluginFile);
    const pluginTarget = join(pluginsDir, pluginFile);
    if (runCore && !deferOpencode && configured.includes("opencode") && existsSync(pluginSource)) {
      note(`Installing opencode plugin in ${pluginTarget}`);
      if (!dryRun) {
        const result = copyFileWithBackup(pluginSource, pluginTarget, true);
        if (result.created) created.push(result.created);
        if (result.backup) backups.push(result.backup);
      }
    }
  }

  // Copier tout le dossier, pas seulement novahiz.md : les agents dedies
  // (orchestrateur, executant, chercheur, reviseur) font partie du paquet et
  // doivent arriver chez l'utilisateur au meme titre que les commandes.
  const agentSource = existsSync(join(home, "adapters", "opencode", "agent"))
    ? join(home, "adapters", "opencode", "agent")
    : join(root, "adapters", "opencode", "agent");
  const agentTarget = join(configDir, "agent");
  if (runCore && !deferOpencode && configured.includes("opencode") && existsSync(agentSource)) {
    note(`Installing Novahiz agents in ${agentTarget}`);
    if (!dryRun) {
      const result = copyInto(agentSource, agentTarget, true);
      created.push(...result.created);
      backups.push(...result.backups);
    }
  }

  const commandsSource = existsSync(join(home, "adapters", "opencode", "commands"))
    ? join(home, "adapters", "opencode", "commands")
    : join(root, "adapters", "opencode", "commands");
  const commandsTarget = join(configDir, "commands");
  if (runCore && !deferOpencode && configured.includes("opencode") && existsSync(commandsSource)) {
    note(`Installing Novahiz commands in ${commandsTarget}`);
    if (!dryRun) {
      const result = copyInto(commandsSource, commandsTarget, true);
      created.push(...result.created);
      backups.push(...result.backups);
    }
  }

  // Antigravity has no TypeScript plugin loader: its equivalent is an
  // always-on rule plus custom subagents under ~/.gemini/config/. Both are
  // written only when Antigravity is the chosen harness.
  if (runCore && !deferOpencode && configured.includes("antigravity")) {
    const rulesSource = existsSync(join(home, "adapters", "antigravity", "rules"))
      ? join(home, "adapters", "antigravity", "rules")
      : join(root, "adapters", "antigravity", "rules");
    const rulesTarget = join(configDir, "rules");
    if (existsSync(rulesSource)) {
      note(`Installing Novahiz rule in ${rulesTarget}`);
      if (!dryRun) {
        const result = copyInto(rulesSource, rulesTarget, true);
        created.push(...result.created);
        backups.push(...result.backups);
      }
    }
    const agentsTarget = join(configDir, "agents");
    if (existsSync(agentSource)) {
      note(`Installing Novahiz custom subagents in ${agentsTarget}`);
      if (!dryRun) {
        mkdirSync(agentsTarget, { recursive: true });
        let converted = 0;
        for (const entry of readdirSync(agentSource, { withFileTypes: true })) {
          if (!entry.isDirectory() && entry.name.endsWith(".md")) {
            const text = readFileSync(join(agentSource, entry.name), "utf8");
            const name = entry.name.replace(/\.md$/, "");
            const markdown = antigravityAgentMarkdown(text, name, name === "novahiz");
            if (!markdown) continue;
            const target = join(agentsTarget, entry.name);
            if (!existsSync(target)) {
              writeFileSync(target, markdown, "utf8");
              created.push(target);
              converted += 1;
            }
          }
        }
        note(`  ${converted} custom subagents`);
      }
    }
  }

  // Claude Code has no TypeScript plugin loader: its equivalent is an
  // always-on rule plus custom subagents under ~/.claude/. Both are written
  // only when Claude Code is the chosen harness.
  if (runCore && !deferOpencode && configured.includes("claude-code")) {
    const rulesSource = existsSync(join(home, "adapters", "claude-code", "rules"))
      ? join(home, "adapters", "claude-code", "rules")
      : join(root, "adapters", "claude-code", "rules");
    const rulesTarget = join(configDir, "rules");
    if (existsSync(rulesSource)) {
      note(`Installing Novahiz rule in ${rulesTarget}`);
      if (!dryRun) {
        const result = copyInto(rulesSource, rulesTarget, true);
        created.push(...result.created);
        backups.push(...result.backups);
      }
    }
    const agentsTarget = join(configDir, "agents");
    if (existsSync(agentSource)) {
      note(`Installing Novahiz custom subagents in ${agentsTarget}`);
      if (!dryRun) {
        mkdirSync(agentsTarget, { recursive: true });
        let converted = 0;
        for (const entry of readdirSync(agentSource, { withFileTypes: true })) {
          if (!entry.isDirectory() && entry.name.endsWith(".md")) {
            const text = readFileSync(join(agentSource, entry.name), "utf8");
            const name = entry.name.replace(/\.md$/, "");
            const markdown = claudeCodeAgentMarkdown(text, name, name === "novahiz");
            if (!markdown) continue;
            const target = join(agentsTarget, entry.name);
            if (!existsSync(target)) {
              writeFileSync(target, markdown, "utf8");
              created.push(target);
              converted += 1;
            }
          }
        }
        note(`  ${converted} custom subagents`);
      }
    }
    // The gate hook is Claude Code's only enforcement point: without it the
    // gate stays a doctrine the model may ignore.
    const hooksSource = existsSync(join(home, "adapters", "claude-code", "hooks"))
      ? join(home, "adapters", "claude-code", "hooks")
      : join(root, "adapters", "claude-code", "hooks");
    const hooksTarget = join(configDir, "hooks");
    if (existsSync(hooksSource)) {
      note(`Installing Novahiz gate hook in ${hooksTarget}`);
      if (!dryRun) {
        const result = copyInto(hooksSource, hooksTarget, true);
        created.push(...result.created);
        backups.push(...result.backups);
      }
    }
  }

  ui.step("Configuration");
  const configPath = join(home, "novahiz.config.json");
  if (!runCore) {
    note("Configuration skipped (--extras): the config is part of the core.");
    ui.finishStep("skip", "extras mode");
  }
  if (runCore && (force || !existsSync(configPath))) {
    note(`Writing ${configPath}`);
    if (!dryRun) {
      const existedBefore = existsSync(configPath);
      if (existedBefore) {
        const backup = `${configPath}.novahiz-bak`;
        if (!existsSync(backup)) cpSync(configPath, backup);
        backups.push({ path: configPath, backup });
      }
      writeJson(configPath, defaultConfig(harnessChoice));
      configCreated = !existedBefore;
    }
  } else if (runCore) {
    note(`Existing config preserved: ${configPath}`);
  }
  if (runCore && !dryRun) {
    const roots = reconcileSkillRoots(configPath, harnessChoice);
    if (roots.state === "corrige") note(`  skillRoots aligned on ${harnessLabel} (${roots.changes.join(", ")})`);
  }

  if (!dryRun) {
    const previous = loadManifest(home);
    const pkgVersion = readJson(join(root, "package.json"), {}).version ?? "0.0.0";
    // Une installation neuve laisse les extras au premier lancement du CLI. Une
    // mise a jour (manifeste deja present) ne les rejoue pas : l'utilisateur a
    // deja un environnement configure, un `npm install` ne doit pas declencher
    // de telechargement a sa place. `novahiz-install --extras` reste explicite.
    freshInstall = previous.version === undefined;
    saveManifest(home, {
      version: pkgVersion,
      installedAt: new Date().toISOString(),
      harness: harnessChoice,
      harnesses: [...configured],
      configDir,
      home,
      coreCopied: previous.coreCopied || coreCopied,
      configCreated: previous.configCreated || configCreated,
      created: mergeCreated(previous.created, created),
      backups: mergeBackups(previous.backups, backups),
      // Un passage --extras solde le drapeau qu'il reussisse ou non : sinon
      // chaque appel de `novahiz` retenterait un telechargement reseau. La
      // reprise se fait explicitement avec `novahiz-install --extras`.
      extrasPending: freshInstall && runCore && !runExtras
    });
  }

  ui.step("Catalog & dependencies");
  if (!runCore) {
    note("Catalog rebuild skipped (--extras): already built by the core pass.");
  }
  if (runCore && !dryRun) {
    const cmd = cliSpawnArgs(home, "sync");
    if (cmd) {
      note("Building catalog (sync)");
      const result = spawnSync(cmd[0], cmd.slice(1), {
        encoding: "utf8",
        env: { ...process.env, NOVAHIZ_HOME: home }
      });
      if (result.stdout) ui.raw(result.stdout);
      if (result.status !== 0 && result.stderr) ui.raw(result.stderr);
      if (result.status !== 0) stepFailure = stepFailure ?? "catalog sync";
    }
  }

  // Baseline natif (audit 2026-11-05) : sur une installation neuve, le doctor
  // signalait "Native manifest absent", "Backups none yet" et "Evolution
  // registry absent" alors que la maison venait d'etre posee. On enregistre
  // ici le manifeste de reference et un snapshot natif pour que `novahiz
  // doctor` soit vert des le premier lancement. Reserve aux installations
  // neuves : une mise a jour ne doit pas redefinir le baseline sur des
  // fichiers modifies par l'utilisateur.
  if (runCore && !dryRun && freshInstall) {
    const manifestCmd = cliSpawnArgs(home, "manifest", "sync");
    if (manifestCmd) {
      note("Recording native manifest (baseline)");
      const m = spawnSync(manifestCmd[0], manifestCmd.slice(1), {
        encoding: "utf8",
        env: { ...process.env, NOVAHIZ_HOME: home }
      });
      if (m.stdout) ui.raw(m.stdout);
      if (m.status !== 0 && m.stderr) ui.raw(m.stderr);
    }
    const backupCmd = cliSpawnArgs(home, "backup", "create", "--kind", "native");
    if (backupCmd) {
      note("Creating native backup (baseline snapshot)");
      const b = spawnSync(backupCmd[0], backupCmd.slice(1), {
        encoding: "utf8",
        env: { ...process.env, NOVAHIZ_HOME: home }
      });
      if (b.stdout) ui.raw(b.stdout);
      if (b.status !== 0 && b.stderr) ui.raw(b.stderr);
    }
    const evolutionCmd = cliSpawnArgs(home, "evolution", "append", "--kind", "install", "--target", "novahiz", "--reason", "initial npm install", "--provenance", "native", "--verdict", "applied");
    if (evolutionCmd) {
      note("Recording install in evolution registry");
      const e = spawnSync(evolutionCmd[0], evolutionCmd.slice(1), {
        encoding: "utf8",
        env: { ...process.env, NOVAHIZ_HOME: home }
      });
      if (e.stdout) ui.raw(e.stdout);
      if (e.status !== 0 && e.stderr) ui.raw(e.stderr);
    }
  } else if (runCore && !dryRun) {
    note("Baseline already recorded (update): native manifest/backup left untouched.");
  }

  if (!runExtras) {
    note("Dependency and provider installs deferred (extras run at the first novahiz call).");
    ui.finishStep("skip", "extras deferred");
  }
  if (runExtras && !dryRun) {
    const config = readJson(join(home, "novahiz.config.json"), {});
    // Installation automatique des dependances par defaut (2026-10-12):
    // - providers.acceptes (ou config autoInstall, defaut true) -> tout part
    //   (toolchain + npm + providers + skills);
    // - providers refuses -> le toolchain systeme (python, uv) et la sante npm
    //   partent quand meme: ce sont des dependances du SYSTEME novahiz, pas des
    //   providers optionnels;
    // - --no-deps-install coupe les deux canaux.
    const depsEnabled = !flags["no-deps-install"];
    const autoInstall =
      providersChoice !== null
        ? providersChoice
        : Boolean(flags["install-providers"]) || config?.providers?.autoInstall !== false;
    note("Checking dependencies");
    const checkArgs = cliSpawnArgs(home, "deps");
    const check = spawnSync(checkArgs[0], checkArgs.slice(1), {
      encoding: "utf8",
      env: { ...process.env, NOVAHIZ_HOME: home }
    });
    if (check.stdout) ui.raw(check.stdout);
    if (!depsEnabled) {
      note("Automatic dependency installation skipped (--no-deps-install).");
    } else if (deferOpencode) {
      note("Dependency/provider install deferred to the post-npm phase (skills and commands write into the opencode config).");
    } else {
      const args = autoInstall ? ["deps", "--install", "--yes"] : ["deps", "--install", "--yes", "--core-only"];
      note(autoInstall
        ? "Installing dependencies and providers (toolchain, MCP, skills, commands)"
        : "Installing core system dependencies (toolchain: python, uv — npm health)");
      const installArgs = cliSpawnArgs(home, ...args);
      const result = spawnSync(installArgs[0], installArgs.slice(1), {
        encoding: "utf8",
        env: { ...process.env, NOVAHIZ_HOME: home }
      });
      if (result.stdout) ui.raw(result.stdout);
      if (result.status !== 0 && result.stderr) process.stderr.write(result.stderr);
      // Arbitrage assumé: installation et mise à jour restent deux commandes.
      // `deps --install` est idempotent — un pack déjà présent n'est jamais
      // rafraîchi ici, sinon une réinstallation écraserait les retouches
      // locales. C'est documenté dans docs/PROVIDERS.md; on le dit aussi à
      // l'écran plutôt que de laisser le paquet sembler à jour sans l'être.
      if (autoInstall && result.status === 0) {
        note("Skills are vendored in the package: all packs are present offline. Refresh them with `novahiz update --all`.");
      }
    }
  }

  // Seed de l'index documentaire (audit 2026-10-08) : sans ce remplissage,
  // read_docs repond « index vide » a chaque consultation — src/ingest.ts
  // n'avait aucun point d'entree. Le bouquet core couvre les piles de la
  // maison (web + dart/flutter/expo). Non bloquant : hors ligne, l'install
  // reussit quand meme et `novahiz docs ingest <id>` reste disponible.
  // Reseau -> extras.
  if (runExtras && !dryRun) {
    const docsIndex = join(home, "mcp", "novahiz-docs", "index.mjs");
    const docsCore = ["react", "nextjs", "typescript", "nodejs", "tailwindcss", "dart", "flutter", "expo"];
    if (existsSync(docsIndex)) {
      note(`Filling docs index (core: ${docsCore.join(", ")})`);
      const result = spawnSync(process.execPath, [docsIndex, "--ingest", docsCore.join(",")], {
        encoding: "utf8",
        env: { ...process.env, NOVAHIZ_HOME: home },
        timeout: 240000
      });
      if (result.stdout) ui.raw(result.stdout);
      if (result.status !== 0) note("docs seed incomplete — run `novahiz docs ingest <id>` when online");
    }
  }

  // Install MCP servers globally.
  // 2026-10-05: security-mcp was removed on purpose and the mcp-cron shim
  // before it — reinstating either would resurrect a removed server against
  // the user's explicit decision (never reinstall, ever). The purge below
  // enforces the removal on every run, and providers.disabled in
  // Playwright MCP is vendored in vendor/mcp/playwright and copied into the
  // home with the core: no global npm install, no npx download, no version
  // drift. The plugin, the installer and the doctor resolve the same file.
  ui.step("MCP servers");
  const vendoredPlaywright = join(root, "vendor", "mcp", "playwright", "cli.js");
  const installedPlaywright = join(home, "vendor", "mcp", "playwright", "cli.js");
  // `novahiz-docs`, `lodestone`, `clepsydre`, `novahiz-scan`, `git-mcp` and
  // `novahiz-gate` are local files run through `node`: no npm, no shim.

  if (!dryRun) {
    note(
      existsSync(installedPlaywright)
        ? `\nMCP servers: Playwright MCP vendored at ${relative(home, installedPlaywright)}.`
        : `\nMCP servers: WARNING - vendored Playwright MCP missing at ${relative(home, installedPlaywright)}.`
    );
    if (!existsSync(vendoredPlaywright) && !existsSync(installedPlaywright)) {
      note("  Reinstall Novahiz 0.15.0 or newer: the tarball must include vendor/mcp/playwright.");
    }

    // Removed on purpose: purge any trace of the removed servers on every run
    // so a stray reinstall cannot survive (security-mcp, former mcp-cron).
    for (const pkg of ["security-mcp", "mcp-cron"]) {
      const probe = spawnSync(process.platform === "win32" ? "where" : "which", [pkg], {
        encoding: "utf8",
        stdio: "pipe"
      });
      if (probe.status === 0) {
        note(`  ${pkg} found but removed on purpose — uninstalling (never reinstall)...`);
        ui.suspend();
        const removal = spawnHost("npm", ["uninstall", "-g", pkg], { stdio: "inherit" });
        ui.resume();
        note(removal.status === 0 ? `  ${pkg} uninstalled` : `  WARNING: could not uninstall ${pkg} — run: npm uninstall -g ${pkg}`);
      }
    }

    // Edge n'existe pas sur Linux/macOS : le navigateur de repli WebKit et ses
    // bibliotheques sont installes ici, depuis la copie locale de Playwright.
    // `install-deps` peut demander un mot de passe sudo : c'est la seule
    // interaction possible pendant cette commande d'installation unique.
    if (runExtras && process.platform !== "win32") {
      const pwCli = join(home, "vendor", "mcp", "playwright", "node_modules", "playwright", "cli.js");
      if (existsSync(pwCli)) {
        note("  Installing the WebKit browser (vendored Playwright)...");
        const browser = spawnSync(process.execPath, [pwCli, "install", "webkit"], { stdio: "inherit" });
        note(browser.status === 0 ? "  WebKit browser installed" : "  WARNING: WebKit browser download failed");
        // install-deps is a Linux-only command: macOS ships the libraries.
        if (process.platform === "linux") {
          note("  Installing WebKit system libraries (may ask for your sudo password)...");
          const deps = spawnSync(process.execPath, [pwCli, "install-deps", "webkit"], {
            stdio: "inherit",
            timeout: 60000
          });
          note(deps.status === 0 ? "  WebKit system libraries installed" : "  WARNING: WebKit system libraries could not be installed");
        }
      }
    }
    if (!runExtras) ui.finishStep("skip", "extras deferred");
  }

  // Optional official Flutter/Dart skill packs (upstream install, never vendored).
  const skillPacks = [
    { id: "flutter-skills", repo: "flutter/agent-plugins" },
    { id: "dart-skills", repo: "dart-lang/skills" },
  ];
  if (!dryRun && flags["flutter-skills"] && deferOpencode) {
    note("\nFlutter/Dart skill packs deferred to the post-npm phase.");
  } else if (!dryRun && flags["flutter-skills"]) {
    note("\nInstalling official Flutter/Dart skill packs...");
    for (const pack of skillPacks) {
      note(`  ${pack.repo}...`);
      ui.suspend();
      const result = spawnHost(
        "npx",
        ["-y", "skills", "add", pack.repo, "--skill", "*", "-g", "-a", "opencode", "-y"],
        { stdio: "inherit" }
      );
      ui.resume();
      if (result.status !== 0) {
        note(`  WARNING: Failed to install ${pack.repo} (non-blocking)`);
      }
    }
  } else if (!dryRun) {
    note("\nSkipping Flutter/Dart skill packs (pass --flutter-skills to install from official repos).");
  }

  // Install opencode plugins globally.
  // 2026-09-26: intentionally empty — @mohak34/opencode-notifier and
  // @tarquinen/opencode-dcp were uninstalled on purpose; reinstating them
  // would resurrect a removed compression/notify stack against the user's
  // decision. Keep this list empty unless a new plugin is explicitly wanted.
  const plugins = [];

  if (!dryRun && plugins.length > 0) {
    note("\nInstalling opencode plugins...");
    for (const plugin of plugins) {
      note(`  Installing ${plugin}...`);
      ui.suspend();
      const result = spawnHost("npm", ["install", "-g", plugin], {
        stdio: "inherit"
      });
      ui.resume();
      if (result.status !== 0) {
        note(`  WARNING: Failed to install ${plugin} (non-blocking)`);
      } else {
        note(`  ${plugin} installed`);
      }
    }
  }

  // Generate the config of the chosen harness only.
  ui.step("Harness config");
  if (!runCore) {
    note("Harness config skipped (--extras): it is written by the core pass.");
    ui.finishStep("skip", "extras mode");
  }
  if (configured.includes("antigravity")) {
    note(`Configuring Antigravity in ${configDir} (opencode config left untouched).`);
  }
  if (runCore && !configured.includes("opencode")) {
    note("Skipping opencode.jsonc (opencode not selected).");
  }
  if (runCore && !dryRun && deferOpencode && configured.includes("antigravity")) {
    note("\nmcp_config.json generation deferred to the post-npm phase.");
  }
  if (runCore && !dryRun && !deferOpencode && configured.includes("antigravity")) {
    const mcpConfigPath = join(configDir, "mcp_config.json");
    const servers = antigravityMcpServers({
      home,
      nodeBin: process.execPath,
      env: { PATH: process.env.PATH ?? process.env.Path ?? "" },
      skillspectorBin: skillspectorCommand(process.env, process.platform),
      agentDesktop: Boolean(resolveAgentDesktopBinary())
    });
    const mcpReconcile = reconcileAntigravityMcp(mcpConfigPath, servers);
    note(`\n${mcpConfigPath}: ${mcpReconcile.state} (${mcpReconcile.changes.length} server(s) added)`);
    if (mcpReconcile.state === "illisible") stepFailure = stepFailure ?? "antigravity mcp_config.json";
  }
  if (runCore && dryRun && configured.includes("antigravity")) {
    note(`\nWould create/verify ${join(configDir, "mcp_config.json")} (Antigravity MCP servers).`);
  }
  if (runCore && !dryRun && deferOpencode && configured.includes("opencode")) {
    note("\nopencode.jsonc generation deferred to the post-npm phase.");
  }
  if (runCore && dryRun && !deferOpencode && configured.includes("opencode")) {
    note(`\nWould create/verify ${join(configDir, "opencode.jsonc")} and seed the global harness memory in ${join(opencodeConfigDir(), "memory")}.`);
  }
  if (runCore && !dryRun && !deferOpencode && configured.includes("opencode")) {
    const configPath = join(configDir, "opencode.jsonc");
    // Resolu une fois pour les deux branches : config neuve et config existante
    // doivent prendre la meme decision sur le meme binaire.
    const skillspectorBin = skillspectorCommand(process.env, process.platform);
    // La memoire du harnais est toujours globale, meme en --scope=project :
    // configDir vaut alors `.opencode`, et y semer une memoire locale
    // reviendrait a donner a chaque projet son propre profil — exactement ce
    // que cette memoire existe pour eviter.
    const memoryIndexPath = join(opencodeConfigDir(), "memory", "index.md");

    // Le dossier est seme AVANT la moindre ecriture de config. Une config qui
    // pointe vers un index.md inexistant laisse chaque session charger une
    // instruction manquante : on ne promet la memoire que si elle existe deja.
    // `memory global init` est idempotent — une memoire nourrie n'est jamais
    // reecrite, donc une mise a jour conserve profil, preferences et journal.
    let memorySeeded = existsSync(memoryIndexPath);
    if (!memorySeeded) {
      const memoryCmd = cliSpawnArgs(home, "memory", "global", "init");
      if (!memoryCmd) {
        note("  memoire globale: CLI absente, dossiers non crees — instructions non modifie");
      } else {
        const memoryResult = spawnSync(memoryCmd[0], memoryCmd.slice(1), {
          encoding: "utf8",
          env: { ...process.env, NOVAHIZ_HOME: home }
        });
        if (memoryResult.stdout) ui.raw(memoryResult.stdout);
        if (memoryResult.stderr) ui.raw(memoryResult.stderr);
        memorySeeded = existsSync(memoryIndexPath);
        if (memorySeeded) {
          // Le chemin annonce est celui reellement cree : en --scope=project,
          // configDir vaut `.opencode` mais la memoire reste globale.
          note(`  memoire globale: ${memoryIndexPath} initialise`);
        } else {
          note("  memoire globale: seeding a echoue — instructions non modifie");
          stepFailure = stepFailure ?? "global memory seed";
        }
      }
    }

    if (!existsSync(configPath)) {
      note(`\nCreating ${configPath}`);
      const agentsSkillsDir = join(homedir(), ".agents", "skills");
      const agentsSkillsDirLegacy = join(homedir(), ".config", ".agents", "skills");

      // Le chemin absolu de node est essentiel : OpenCode (notamment en
      // mode GUI/Desktop sur Linux) ne hérite pas du PATH du shell, donc
      // `node` seul ne se résout pas. On utilise donc le chemin absolu du
      // node qui lance l'installateur.
      const nodeBin = process.execPath;
      // On propage le PATH de l'installateur aux MCP locaux pour que `node`
      // et `npx` soient trouvables même sans héritage du shell.
      const mcpEnv = { PATH: process.env.PATH };

      const mcp = {
        "novahiz-docs": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "novahiz-docs", "index.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        },
        "novahiz-search": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "lodestone", "index.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        },
        // `git` est le serveur dedie, en lecture seule, retire de lodestone :
        // un workspace figé n'empeche plus la lecture de l'historique git.
        "git": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "git-mcp", "index.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        },
        // `novahiz-scheduler` is the local scheduler (mcp/clepsydre, zero npm
        // dependency): it ships ready to run, no setup step.
        "novahiz-scheduler": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "clepsydre", "index.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        },
        "playwright": {
          "type": "local",
          // Le lanceur a bail (scripts/playwright-launch.mjs) attribue un profil
          // libre par session : le premier prend le profil persistant de base,
          // les sessions concurrentes des profils freres numerotes, au lieu
          // d'echouer sur un verrou. Voir src/playwright-lease.ts.
          // See playwrightBrowserFlag() in lib.mjs for the platform rule, and
          // playwrightProfileFlag() for the persistent base profile NX-37
          // requires. Vendored in the package: no global npm install, no
          // network, no npx cold start.
          "command": [nodeBin, playwrightLauncherPath(home), playwrightBrowserFlag(), playwrightProfileFlag()],
          "timeout": 180000,
          "environment": mcpEnv,
          "enabled": true
        },
        // Trio runtime (audit 2026-10-08) : novahiz_classify (27 outils dont
        // la classification du pipeline), novahiz_gate (la porte que le skill
        // novahiz-gate appelle) et scan (argus). Le transform du plugin les
        // inscrit aussi, mais un transform arrive apres la resolution MCP ne
        // lie jamais les serveurs — en config statique la connexion est
        // garantie des l'installation. Le plugin voit editor.get(id) deja
        // present et les saute : aucun doublon. timeout 120s = cold start
        // argus (audit 2026-09-25 P2).
        "novahiz-core": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "novahiz-tools", "index.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        },
        "novahiz-gate": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "novahiz-gate", "index.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        },
        "novahiz-scan": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "argus", "src", "cli.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        },
        // Studio video (2026-12-19): versioned HyperFrames projects under
        // <projectRoot>/.novahiz/studio, 17 typed tools, render jobs and
        // verification. Zero npm dependency; the renderer is resolved at run
        // time from the npx cache (pinned hyperframes) or npx --yes.
        "novahiz-studio": {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "novahiz-studio", "index.mjs")],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        }
      };

      // agent-desktop : le binaire natif vient du paquet npm declare en
      // optionalDependencies (six builds : darwin/linux/win32 x arm64/x64).
      // Absent (--omit=optional, plateforme non supportee, telechargement
      // refuse), le serveur n'est pas declare : on ne livre jamais une entree
      // MCP morte. La meme entree sert sur les trois OS, le lanceur resout.
      // `--headed` est obligatoire : en headless le binaire refuse toute action
      // physique (menu Demarrer, frappe, clic) et un parcours utilisateur casse
      // a mi-chemin. Voir agentDesktopHeadedFlag() dans lib.mjs.
      if (resolveAgentDesktopBinary()) {
        mcp["agent-desktop"] = {
          "type": "local",
          "command": [nodeBin, join(home, "mcp", "agent-desktop", "index.mjs"), agentDesktopHeadedFlag()],
          "timeout": 120000,
          "environment": mcpEnv,
          "enabled": true
        };
      }

      // Audit de skills : l'entree n'est ecrite que si le binaire existe. Un
      // serveur MCP dont la commande ne demarre pas ferait echouer chaque probe
      // du docteur — mieux vaut une absence visible qu'une entree morte.
      if (skillspectorBin) {
        mcp["skillspector"] = {
          "type": "local",
          "command": [skillspectorBin, "mcp"],
          "timeout": 120000,
          "enabled": true
        };
      }

      const openCodeConfig = {
        "$schema": "https://opencode.ai/config.json",
        // T3: sans ce champ, adapters/opencode/instructions.md n'est lu par
        // rien (ni config, ni agent, ni plugin) — la regle Obsidian/second-memory
        // ne parvenait jamais au modele. Chemin absolu depuis NOVAHIZ_HOME.
        "instructions": [
          join(home, "adapters", "opencode", "instructions.md"),
          // Memoire globale du harnais : sommaire regenere par
          // `novahiz memory global index`, relu automatiquement a chaque
          // changement. Ajoute seulement si le dossier existe — pointer vers un
          // fichier absent ferait charger une instruction manquante a chaque
          // session. Sur config existante, voir reconcileGlobalMemory plus bas.
          ...(memorySeeded ? [memoryIndexPath] : []),
        ],
        // LSP : forme `true` = « activer les serveurs built-in » (doc V2) —
        // auto-detection a la disponibilite des commandes quand le runtime
        // arrivera (audit 2026-10-08 : v2.0.24 n'a pas encore de runtime LSP ;
        // la cle est validee et preservee, sans effet encore). On refuse une
        // liste explicite ici : sur une machine utilisateur les binaires
        // (typescript-language-server, etc.) peuvent manquer — des entrees
        // mortes = exactement le probleme qu'on veut jamais livrer.
        "lsp": true,
        // Autonomie large + garde-fous non contournables. Voir AUTONOMY_*
        // dans lib.mjs : `permissions` accorde, `policies` interdit
        // durablement. Le gate Novahiz reste une couche independante.
        "permissions": AUTONOMY_PERMISSIONS,
        "policies": AUTONOMY_POLICIES,
        "mcp": mcp,
        "skills": {
          "paths": [skillsDir]
        },
        // Un seul proprietaire du declencheur : le plugin Novahiz (voir
        // src/compaction.ts et docs/COMPACTION.md). Le declencheur natif et
        // les resumes d'arriere-plan sont desactives ici.
        "compaction": COMPACTION_CONFIG,
        // powershell.exe est garanti sous Windows, pwsh non. Sur macOS le
        // shell par defaut est zsh : forcer "bash" lui donnait un shell qui
        // n'est pas le sien. Voir shellSetting() dans lib.mjs.
        "shell": shellSetting()
      };

      // Official skills land in ~/.agents/skills (skills CLI) — load them too.
      for (const dir of [agentsSkillsDir, agentsSkillsDirLegacy]) {
        if (existsSync(dir) && !openCodeConfig.skills.paths.includes(dir)) {
          openCodeConfig.skills.paths.push(dir);
        }
      }

      writeFileSync(configPath, JSON.stringify(openCodeConfig, null, 2) + "\n", "utf8");
      note(`  ${configPath} created`);
    } else {
      note(`\n${join(configDir, "opencode.jsonc")} already exists, not overwritten`);
      // Le fichier existant n'est jamais ecrase : sans ce passage, une entree
      // Playwright posee par une version anterieure garde l'absence de profil
      // pour toujours (NX-37). On ne touche qu'au tableau `command` de cette
      // entree, et seulement quand il manque un drapeau.
      const reconcile = reconcilePlaywrightCommand(configPath, process.platform, process.env, home);
      if (reconcile.state === "corrige") {
        note(`  playwright: entree alignee sur la politique du navigateur (${reconcile.changes.join(", ")})`);
      } else if (reconcile.state === "illisible") {
        note(`  playwright: ${join(configDir, "opencode.jsonc")} contient des commentaires, non modifie — ajoutez ${playwrightBrowserFlag()} et ${playwrightProfileFlag()}`);
      }
      // agent-desktop est livre en mode headed. Une installation anterieure a
      // une entree sans `--headed` : elle resterait limitee aux actions
      // semantiques et echouerait sur tout parcours clavier ou souris. On
      // ajoute le drapeau au tableau `command` existant, sans rien ecraser.
      const agentDesktop = reconcileAgentDesktopCommand(configPath);
      if (agentDesktop.state === "corrige") {
        note(`  agent-desktop: mode headed force (${agentDesktop.changes.join(", ")})`);
      } else if (agentDesktop.state === "illisible") {
        note(`  agent-desktop: ${join(configDir, "opencode.jsonc")} contient des commentaires, non modifie — ajoutez ${agentDesktopHeadedFlag()} a la commande du serveur agent`);
      }
      // Les regles d'autonomie doivent aussi profiter aux installations
      // deja en place. Une cle presentee par l'utilisateur n'est jamais
      // ecrasee : on n'ajoute que les cles absentes.
      const autonomy = reconcileAutonomyPolicy(configPath);
      if (autonomy.state === "corrige") {
        note(`  autonomie: ${autonomy.changes.join(", ")} ajoutes a la config existante`);
      } else if (autonomy.state === "illisible") {
        note(`  autonomie: config avec commentaires, non modifiee — ajoutez manuellement permissions et policies`);
      }
      // Un seul proprietaire du declencheur : le plugin Novahiz compacte, le
      // harnais natif doit se taire (auto et background desactives). Une
      // config posee par une version anterieure porte encore l'ancienne forme
      // auto/prune/reserved : elle est remplacee par la forme V2.
      const compactionConfig = reconcileCompactionConfig(configPath);
      if (compactionConfig.state === "corrige") {
        note(`  compaction: ${compactionConfig.changes.join(", ")}`);
      } else if (compactionConfig.state === "illisible") {
        note(`  compaction: ${join(configDir, "opencode.jsonc")} avec commentaires, non modifie — ajoutez "compaction": { "auto": false, "background": false }`);
      }
      // La memoire globale du harnais n'existe que si `instructions` la pointe.
      // Seules les installations neuves la recoivent par la config par defaut :
      // sans ce passage, une mise a jour laisserait chaque projet existant sans
      // profil, preferences ni journal. Un fichier commente n'est pas reecrit,
      // et un dossier absent ne pointe jamais dans le vide.
      const harnessMemory = memorySeeded
        ? reconcileGlobalMemory(configPath, memoryIndexPath)
        : { state: "absent" };
      if (harnessMemory.state === "corrige") {
        note(`  memoire globale: memory/index.md ajoute a instructions`);
      } else if (harnessMemory.state === "illisible") {
        note(`  memoire globale: config avec commentaires, non modifiee — ajoutez manuellement memory/index.md a instructions`);
      }
      // Le serveur d'audit doit survivre a une mise a jour comme la memoire.
      // Binaire absent ou config commentee : on ne devine jamais une commande.
      const skillspectorReconcile = reconcileSkillspectorMcp(configPath, skillspectorBin);
      if (skillspectorReconcile.state === "corrige") {
        note(`  skillspector: serveur MCP ajoute a la config existante`);
      } else if (skillspectorReconcile.state === "illisible") {
        note(`  skillspector: config avec commentaires, non modifiee — ajoutez manuellement le serveur MCP`);
      } else if (skillspectorReconcile.state === "absent" && !skillspectorBin) {
        note(`  skillspector: binaire absent, serveur MCP non ajoute`);
      }
    }
    // Le profil doit exister avant le premier lancement : le serveur Playwright
    // ne cree pas de dossier parent manquant.
    if (!dryRun) mkdirSync(playwrightProfileDir(process.env), { recursive: true });
  }
  // Antigravity's Playwright server uses the same persistent profile.
  if (runCore && !dryRun && !deferOpencode && configured.includes("antigravity")) {
    mkdirSync(playwrightProfileDir(process.env), { recursive: true });
  }

  // Claude Code's Playwright server uses the same persistent profile.
  if (runCore && !dryRun && !deferOpencode && configured.includes("claude-code")) {
    mkdirSync(playwrightProfileDir(process.env), { recursive: true });
  }

  // Generate Claude Code MCP config (~/.claude.json, user scope mcpServers).
  if (runCore && !dryRun && configured.includes("claude-code")) {
    const mcpConfigPath = claudeCodeMcpConfigPath();
    const servers = claudeCodeMcpServers({
      home,
      nodeBin: process.execPath,
      env: { PATH: process.env.PATH ?? process.env.Path ?? "" },
      skillspectorBin: skillspectorCommand(process.env, process.platform),
      agentDesktop: Boolean(resolveAgentDesktopBinary())
    });
    if (dryRun) {
      note(`\nWould create/verify ${mcpConfigPath} (${Object.keys(servers).length} MCP servers).`);
    } else {
      const mcpReconcile = reconcileClaudeCodeMcp(mcpConfigPath, servers);
      note(`\n${mcpConfigPath}: ${mcpReconcile.state} (${mcpReconcile.changes.length} server(s) added)`);
      if (mcpReconcile.state === "illisible") stepFailure = stepFailure ?? "claude-code mcp config";
    }
  }
  if (runCore && dryRun && configured.includes("claude-code")) {
    note(`\nWould create/verify ${claudeCodeMcpConfigPath()} (Claude Code MCP servers).`);
    note(`Would register the Novahiz gate hook in ${join(configDir, "settings.json")}.`);
  }

  // Claude Code enforces the gate through a hook: register it in the user
  // settings, next to whatever hooks the user already has.
  if (runCore && !dryRun && configured.includes("claude-code")) {
    const settingsPath = join(configDir, "settings.json");
    const hookScript = join(configDir, "hooks", "novahiz-gate.mjs");
    const hookCommand = `"${process.execPath}" "${hookScript}"`;
    const hookReconcile = reconcileClaudeCodeGateHook(settingsPath, hookCommand);
    note(`\n${settingsPath}: gate hook ${hookReconcile.state} (${hookReconcile.changes.join(", ") || "already present"})`);
    if (hookReconcile.state === "illisible") stepFailure = stepFailure ?? "claude-code settings.json";
    // Without an allow rule every Novahiz MCP call would wait for a prompt.
    const servers = claudeCodeMcpServers({
      home,
      nodeBin: process.execPath,
      env: { PATH: process.env.PATH ?? process.env.Path ?? "" },
      skillspectorBin: skillspectorCommand(process.env, process.platform),
      agentDesktop: Boolean(resolveAgentDesktopBinary())
    });
    const allowReconcile = reconcileClaudeCodePermissions(settingsPath, Object.keys(servers));
    note(`  Novahiz MCP servers allowed: ${allowReconcile.state}${allowReconcile.changes.length > 0 ? ` (${allowReconcile.changes.length} rule(s) added)` : ""}`);
  }

  // T7: le vault officiel second-memory est cree a l'installation, avec ses
  // plugins Obsidian. Non bloquant : hors ligne, tout le reste de
  // l'installation reste valide et `novahiz second-memory init` refera le
  // vault plus tard. --no-vault pour sauter cette etape.
  ui.step("Obsidian vault (second-memory)");
  if (!runExtras) {
    note("Vault creation deferred (extras run at the first novahiz call).");
    ui.finishStep("skip", "extras deferred");
  } else if (dryRun) {
    note("Would create/verify the second-memory vault (novahiz second-memory init).");
  } else if (flags["no-vault"] || flags["skip-vault"]) {
    note("Skipped (--no-vault).");
    ui.finishStep("skip");
  } else {
    const vaultCmd = cliSpawnArgs(home, "second-memory", "init");
    if (vaultCmd) {
      note("Creating the second-memory vault (structure + Obsidian plugins, ~10 downloads)...");
      const vault = spawnSync(vaultCmd[0], vaultCmd.slice(1), {
        encoding: "utf8",
        timeout: 180000,
        env: { ...process.env, NOVAHIZ_HOME: home }
      });
      if (vault.stdout) ui.raw(vault.stdout);
      if (vault.status !== 0) {
        if (vault.stderr) ui.raw(vault.stderr);
        note("WARNING: vault creation failed (non-blocking) — retry later with `novahiz second-memory init`.");
        ui.finishStep("warn");
      }
    } else {
      note("CLI not present yet, vault step skipped.");
      ui.finishStep("skip");
    }
  }

  ui.step("Finalize");
  if (!runExtras) {
    note("Dependency refresh deferred (extras run at the first novahiz call).");
    ui.finishStep("skip", "extras deferred");
  }
  if (runExtras && !dryRun) {
    // Auto-update dependencies (scoped to novahiz home, NEVER the global prefix).
    //
    // npm exports its config to lifecycle scripts (npm_config_*, envExport
    // default true), so running under `npm install -g` leaks
    // npm_config_global=true into this process. Without the explicit override
    // below, `npm update` here silently becomes a SECOND reify of the global
    // prefix while npm's own transaction is still open: its retire of
    // node_modules\novahiz gets EBUSY (this process's cwd IS the package dir),
    // the nested npm crashes, and arborist's rollback does
    // rm(new) + rename(.novahiz-OLD -> novahiz) — the previous install comes
    // back byte-for-byte with its original mtimes while the outer npm reports
    // exit 0 / "changed 1 package". That is the "in-place install does not
    // replace" bug. Forcing npm_config_global=false keeps this refresh in
    // home (home/package.json), which shares no directory with the outer
    // transaction. --ignore-scripts so nothing in home can re-enter the
    // installer (home/package.json carries the postinstall script too).
    note("Checking for dependency updates...");
    const pkgPath = join(home, "package.json");
    if (existsSync(pkgPath)) {
      const homeEnv = { ...process.env, NOVAHIZ_HOME: home, npm_config_global: "false" };
      const npmCheck = spawnHost("npm", ["outdated", "--json"], {
        cwd: home,
        env: homeEnv
      });
      if (npmCheck.stdout && npmCheck.stdout.trim().length > 2) {
        note("Updates available, installing...");
        const npmUpdate = spawnHost("npm", ["update", "--ignore-scripts"], {
          cwd: home,
          env: homeEnv
        });
        if (npmUpdate.stdout) ui.raw(npmUpdate.stdout);
        if (npmUpdate.status !== 0 && npmUpdate.stderr) process.stderr.write(npmUpdate.stderr);
        note("Dependencies updated.");
      } else {
        note("Dependencies up to date.");
      }
    }

  }

  // --- Nettoyage de l'installation precedente ------------------------------
  // Une mise a jour ne peut pas laisser derriere elle des skills renommes, des
  // plugins retires ou des commandes devenues obsoles : ils restent charges au
  // prochain demarrage. L'effacement s'appuie sur deux preuves de propriete : le
  // manifeste d'installation precedent, et pour les fichiers anterieurs a ce
  // manifeste, l'empreinte publiee dans `retired.json`. Un fichier pose par un
  // pack, par l'utilisateur, ou modifie a la main n'est jamais retenu.
  ui.step("Cleanup previous install");
  const ownedRoots = configured.includes("antigravity")
    ? [
        { dest: skillsDir, src: join(home, "skills") },
        { dest: join(configDir, "rules"), src: join(home, "adapters", "antigravity", "rules") }
      ]
    : configured.includes("claude-code")
    ? [
        { dest: skillsDir, src: join(home, "skills") },
        { dest: join(configDir, "rules"), src: join(home, "adapters", "claude-code", "rules") },
        { dest: join(configDir, "agents"), src: join(home, "adapters", "opencode", "agent") },
        { dest: join(configDir, "hooks"), src: join(home, "adapters", "claude-code", "hooks") }
      ]
    : [
        { dest: skillsDir, src: join(home, "skills") },
        { dest: pluginsDir, src: join(home, "adapters", "opencode") },
        { dest: join(configDir, "agent"), src: join(home, "adapters", "opencode", "agent") },
        { dest: join(configDir, "commands"), src: join(home, "adapters", "opencode", "commands") }
      ];
  const retired = readRetired();
  const cleanup = cleanupPreviousInstall({ home, configDir, roots: ownedRoots, clean, dryRun, stepFailure, retired });
  for (const path of cleanup.removed) note(`  removed: ${relative(home, path)}`);
  for (const path of cleanup.stale ?? []) note(`  would remove: ${relative(home, path)}`);
  for (const path of cleanup.kept ?? []) note(`  kept (modified since install): ${relative(home, path)}`);

  // Les agents retires vivent dans configDir/agent, pas dans le home. Quand le
  // manifeste a deja ete reecrit par une installation precedente, retired.json
  // est la seule preuve de propriete restante. On n'efface que si l'empreinte
  // publiee correspond exactement au fichier present.
  for (const retiredFile of configured.includes("opencode") ? retired.files : []) {
    const rel = typeof retiredFile.path === "string" ? retiredFile.path.replace(/\\/g, "/") : "";
    const prefix = "adapters/opencode/agent/";
    if (!rel.startsWith(prefix)) continue;
    const name = rel.slice(prefix.length);
    if (!name || name.includes("/") || name.includes("..")) continue;
    const target = join(configDir, "agent", name);
    if (!clean || !existsSync(target)) continue;
    if (!retiredFile.sha256 || normalisedSha256(readFileSync(target)) !== retiredFile.sha256) continue;
    rmSync(target, { force: true });
    cleanup.removed.push(target);
    note(`  removed: ${relative(home, target)}`);
  }

  // Les skills renommes laissent leur ancien dossier derriere eux : le miroir
  // les charge encore et le routage pointe vers un nom que le catalogue ne
  // connait plus. Meme regle de propriete que ci-dessus : le contenu publie
  // dans retired.json, jamais une supposition. Les deux endroits comptent : le
  // dossier du harness ET le miroir du home, d'ou la copie est tiree.
  const retiredDirs = [skillsDir, join(home, "skills")];
  const retiredSkills = clean ? retiredDirs.map((dir) => ({ dir, ...retiredSkillDirs(retired, dir) })) : [];
  for (const entry of retiredSkills) {
    for (const dir of entry.removed) {
      rmSync(dir, { recursive: true, force: true });
      cleanup.removed.push(dir);
      note(`  removed: ${relative(home, dir)}`);
    }
    for (const dir of entry.kept) note(`  kept (modified since install): ${relative(home, dir)}`);
  }

  if (cleanup.removed.length > 0) {
    // L'index tient encore la liste des skills supprimes : on le rejoue une
    // fois, sinon le prochain routage classifiera vers un skill parti.
    const cleanupCmd = cliSpawnArgs(home, "sync");
    if (cleanupCmd) {
      note("Rebuilding catalog after cleanup (sync)");
      const rebuild = spawnSync(cleanupCmd[0], cleanupCmd.slice(1), {
        encoding: "utf8",
        env: { ...process.env, NOVAHIZ_HOME: home }
      });
      if (rebuild.stdout) ui.raw(rebuild.stdout);
      if (rebuild.status !== 0 && rebuild.stderr) ui.raw(rebuild.stderr);
    }
  }
  ui.finishStep(cleanup.status, cleanup.detail);

  if (!dryRun) {
    const summary = [
      mode.mode === "extras" ? `Novahiz extras applied in ${home}.` : `Novahiz installed in ${home}.`
    ];
    if (cleanup.removed.length > 0) {
      summary.push(`${cleanup.removed.length} stale file(s) from a previous install removed.`);
    }
    if (deferLogPath) summary.push(`${harnessLabel} config phase: deferred - see ${deferLogPath} (runs once npm exits).`);
    if (runCore && !runExtras) {
      summary.push("Extras (providers, global MCP servers, Obsidian vault) run at the first `novahiz` call.");
      summary.push("Replay them any time with `novahiz-install --extras`.");
    }
    if (configured.length > 0 && runCore) summary.push(`Restart ${harnessLabel} to activate the Novahiz customizations and MCP servers.`);
    summary.push("Gate can be disabled with the NOVAHIZ_GATE=off environment variable.");
    summary.push("Update anytime: `novahiz upgrade` (npm) or `/novahiz-upgrade` inside OpenCode.");
    ui.finish(summary);
  } else {
    ui.finish([
      "Dry-run complete, no changes written.",
      "Next step: run `novahiz-install` once to install everything (core, provider skill packs, MCP servers, Obsidian vault), then restart opencode."
    ]);
  }
}

// Entree de la phase differee (NOVAHIZ_DEFERRED=1) : on attend la mort du
// postinstall puis de npm avant le moindre passage complet — pendant ce
// temps, npm finalise sa transaction reify sans risque d'etre tue par un
// redemarrage opencode.
if (process.env.NOVAHIZ_DEFERRED === "1") {
  await waitForDeferredPhase();
}

main().catch((error) => {
  process.stderr.write(`${String(error)}\n`);
  // postinstall (`npm install novahiz`) runs --dry-run: an unexpected crash
  // must not fail the parent install.
  if (parseArgs(process.argv.slice(2))["dry-run"]) {
    process.stderr.write("Dry-run failed (non-blocking; the npm install continues).\n");
    process.exit(0);
  }
  process.exit(1);
});
