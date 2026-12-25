import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function parseArgs(argv) {
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const equals = arg.indexOf("=");
    if (equals !== -1) {
      flags[arg.slice(2, equals)] = arg.slice(equals + 1);
      continue;
    }
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[arg.slice(2)] = next;
      index += 1;
    } else {
      flags[arg.slice(2)] = true;
    }
  }
  return flags;
}

export function expandHome(value) {
  if (typeof value !== "string") return value;
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) return join(homedir(), value.slice(2));
  return value;
}

export function repoRoot(metaUrl) {
  return resolve(dirname(fileURLToPath(metaUrl)), "..");
}

function underHome(target) {
  const home = resolve(homedir());
  const resolved = resolve(target);
  return resolved === home || resolved.startsWith(home + sep);
}

export function opencodeConfigDir(env = process.env) {
  // P2-C (LOW): env-provided roots used to be trusted blindly, so a stray
  // OPENCODE_CONFIG_DIR/XDG_CONFIG_HOME could point the installer at any
  // directory on disk. Refuse anything outside home instead of writing there.
  const source = env.OPENCODE_CONFIG_DIR ? "OPENCODE_CONFIG_DIR" : env.XDG_CONFIG_HOME ? "XDG_CONFIG_HOME" : null;
  const candidate = env.OPENCODE_CONFIG_DIR
    ? resolve(env.OPENCODE_CONFIG_DIR)
    : env.XDG_CONFIG_HOME
      ? resolve(join(env.XDG_CONFIG_HOME, "opencode"))
      : join(homedir(), ".config", "opencode");
  if (source && !underHome(candidate)) {
    throw new Error(`refusing to use ${source}=${candidate}: path is outside ${homedir()}. Unset the variable to use the default ~/.config/opencode.`);
  }
  return candidate;
}

// One installer, one harness at a time. The user picks the harness; nothing
// belonging to the other harness is ever written. `opencode` keeps the
// historical config dir, `antigravity` uses Antigravity's personal global
// customizations folder (App, CLI and IDE all read ~/.gemini/config/),
// `claude-code` uses Claude Code's personal global customizations folder
// (~/.claude/, read by the CLI, App and IDE).
export const HARNESS_IDS = ["opencode", "antigravity", "claude-code"];
export const HARNESS_LABELS = { opencode: "OpenCode", antigravity: "Antigravity", "claude-code": "Claude Code" };

export function antigravityConfigDir(env = process.env) {
  const source = env.ANTIGRAVITY_CONFIG_DIR ? "ANTIGRAVITY_CONFIG_DIR" : null;
  const candidate = source ? resolve(env.ANTIGRAVITY_CONFIG_DIR) : join(homedir(), ".gemini", "config");
  if (source && !underHome(candidate)) {
    throw new Error(`refusing to use ${source}=${candidate}: path is outside ${homedir()}. Unset the variable to use the default ~/.gemini/config.`);
  }
  return candidate;
}

export function claudeCodeConfigDir(env = process.env) {
  const source = env.CLAUDE_CONFIG_DIR ? "CLAUDE_CONFIG_DIR" : null;
  const candidate = source ? resolve(env.CLAUDE_CONFIG_DIR) : join(homedir(), ".claude");
  if (source && !underHome(candidate)) {
    throw new Error(`refusing to use ${source}=${candidate}: path is outside ${homedir()}. Unset the variable to use the default ~/.claude.`);
  }
  return candidate;
}

/**
 * User-scope MCP config of Claude Code.
 *
 * The file is `~/.claude.json`, a sibling of `~/.claude/` — not a file inside
 * it. A custom CLAUDE_CONFIG_DIR moves the pair, so the config follows the
 * directory: `<configDir>/.claude.json`.
 */
export function claudeCodeMcpConfigPath(env = process.env) {
  if (env.CLAUDE_CONFIG_DIR) return join(claudeCodeConfigDir(env), ".claude.json");
  return join(homedir(), ".claude.json");
}

export function harnessConfigDir(name, env = process.env) {
  if (name === "antigravity") return antigravityConfigDir(env);
  if (name === "claude-code") return claudeCodeConfigDir(env);
  return opencodeConfigDir(env);
}

export function NovahizHome(flags = {}, env = process.env) {
  if (typeof flags.home === "string") return resolve(expandHome(flags.home));
  // H16: `if (env.NOVAHIZ_HOME) ...` was written twice - a copy-paste leftover
  // from an earlier variable name. Anyone who exported that older name silently
  // fell through to the default home while believing they had redirected it.
  if (env.NOVAHIZ_HOME) return resolve(env.NOVAHIZ_HOME);
  return join(homedir(), ".config", "novahiz");
}

export function listFiles(root) {
  const out = [];
  if (!existsSync(root)) return out;
  const stack = [""];
  while (stack.length > 0) {
    const rel = stack.pop();
    const dir = rel ? join(root, rel) : root;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const childRel = rel ? join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) stack.push(childRel);
      else out.push(childRel);
    }
  }
  return out;
}

export function skillNamesIn(roots) {
  const names = new Set();
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (existsSync(join(root, entry.name, "SKILL.md"))) names.add(entry.name);
    }
  }
  return names;
}

function sameContent(a, b) {
  try {
    return readFileSync(a, "utf8") === readFileSync(b, "utf8");
  } catch {
    return false;
  }
}

export function copyFileWithBackup(srcPath, destPath, useBackup = true) {
  mkdirSync(dirname(destPath), { recursive: true });
  if (!existsSync(destPath)) {
    cpSync(srcPath, destPath);
    return { created: destPath, backup: null };
  }
  if (sameContent(srcPath, destPath)) return { created: null, backup: null };
  let backup = null;
  if (useBackup) {
    backup = `${destPath}.novahiz-bak`;
    if (!existsSync(backup)) cpSync(destPath, backup);
  }
  cpSync(srcPath, destPath);
  return { created: null, backup: backup ? { path: destPath, backup } : null };
}

export function copyInto(srcDir, destDir, useBackup = true) {
  const created = [];
  const backups = [];
  if (!existsSync(srcDir)) return { created, backups, total: 0 };
  mkdirSync(destDir, { recursive: true });
  const stack = [""];
  while (stack.length > 0) {
    const rel = stack.pop();
    const src = rel ? join(srcDir, rel) : srcDir;
    for (const entry of readdirSync(src, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const childRel = rel ? join(rel, entry.name) : entry.name;
      const srcPath = join(srcDir, childRel);
      const destPath = join(destDir, childRel);
      if (entry.isDirectory()) {
        mkdirSync(destPath, { recursive: true });
        stack.push(childRel);
      } else {
        const result = copyFileWithBackup(srcPath, destPath, useBackup);
        if (result.created) created.push(result.created);
        if (result.backup) backups.push(result.backup);
      }
    }
  }
  return { created, backups, total: listFiles(srcDir).length };
}

export function readJson(path, fallback = null) {
  try {
    return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

// --browser flag for the generated Playwright MCP entry. Edge ships with
// Windows; on macOS/Linux omitting the flag silently launches Playwright's
// bundled Chromium (coreBundle: browserName ??= "chromium"), which the house
// rule (adapters/opencode/instructions.md) forbids — WebKit is the sanctioned
// non-Chromium fallback. Lives here so install.mjs and the tests share one
// source of truth.
export function playwrightBrowserFlag(platform = process.platform) {
  return platform === "win32" ? "--browser=msedge" : "--browser=webkit";
}

/**
 * NX-37 : le profil du navigateur de verification.
 *
 * Sans `--user-data-dir`, chaque demarrage du serveur Playwright cree un profil
 * neuf (onze dossiers `mcp-msedge-*` mesures le 2026-10-31) : une session qui
 * se connecte dans l'un n'existe plus dans l'autre, et deux sessions qui
 * partagent l'outil se marchent dessus sans un mot. Le dossier vit sous le home
 * de l'utilisateur, jamais dans le paquet. `NOVAHIZ_PLAYWRIGHT_PROFILE` permet
 * de le deplacer, par exemple vers un disque chiffre.
 */
export function playwrightProfileDir(env = process.env) {
  const override = env.NOVAHIZ_PLAYWRIGHT_PROFILE;
  if (typeof override === "string" && override.length > 0) return resolve(expandHome(override));
  return join(homedir(), ".opencode", "playwright-profile");
}

export function playwrightProfileFlag(env = process.env) {
  return `--user-data-dir=${playwrightProfileDir(env)}`;
}

/**
 * Lanceur de profil (LOT 1) : il attribue un bail par session avant de
 * demarrer Playwright. Le profil de base reste le premier occupe ; les sessions
 * concurrentes prennent des profils freres numerotes au lieu d'echouer sur un
 * verrou.
 */
export function playwrightLauncherPath(home) {
  return join(home, "scripts", "playwright-launch.mjs");
}

/**
 * Aligne une configuration existante sur la politique du navigateur.
 *
 * L'installateur n'ecrase jamais un `opencode.jsonc` deja present : sans ce
 * passage, une installation anterieure garde son entree Playwright sans profil
 * pour toujours, et le correctif NX-37 ne profite qu'aux installations neuves.
 * Le fichier est relu en JSON strict : un fichier qui porte des commentaires
 * n'est pas reecrit, il est signale. Aucune ecriture quand rien ne manque.
 */
export function reconcilePlaywrightCommand(
  configPath,
  platform = process.platform,
  env = process.env,
  home = ""
) {
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    return { state: "absent" };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    return { state: "illisible" };
  }
  const command = parsed?.mcp?.playwright?.command;
  if (!Array.isArray(command) || command.length === 0) return { state: "absent" };

  const wantedBrowser = playwrightBrowserFlag(platform);
  const wantedProfile = playwrightProfileFlag(env);
  const next = [...command];
  const changes = [];

  // Migration vers le lanceur a bail : un cli.js direct garde un profil unique
  // pour toutes les sessions, donc un verrou global.
  if (home) {
    const launcher = playwrightLauncherPath(home);
    const cliIndex = next.findIndex(
      (token) => typeof token === "string" && /[\\/]vendor[\\/]mcp[\\/]playwright[\\/]cli\.js$/.test(token)
    );
    if (cliIndex !== -1) {
      changes.push(`${next[cliIndex]} -> ${launcher}`);
      next[cliIndex] = launcher;
    }
  }

  const browserIndex = next.findIndex((token) => typeof token === "string" && token.startsWith("--browser="));
  if (browserIndex === -1) {
    next.push(wantedBrowser);
    changes.push(`+ ${wantedBrowser}`);
  } else if (next[browserIndex] !== wantedBrowser) {
    changes.push(`${next[browserIndex]} -> ${wantedBrowser}`);
    next[browserIndex] = wantedBrowser;
  }

  const hasProfile = next.some((token) => typeof token === "string" && token.startsWith("--user-data-dir"));
  // Avec le lanceur, le profil est décidé par lui (un seul, partagé) : ajouter
  // --user-data-dir à la commande MCP dupliquerait cette décision. Sans lanceur
  // (ancienne entrée cli.js directe), le drapeau reste exigé.
  const usesLauncher = next.some((token) => typeof token === "string" && /playwright-launch\.mjs$/.test(token));
  if (!hasProfile && !usesLauncher) {
    next.push(wantedProfile);
    changes.push(`+ ${wantedProfile}`);
  }

  if (changes.length === 0) return { state: "inchange" };
  parsed.mcp.playwright.command = next;
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes };
}

/**
 * agent-desktop tourne toujours en mode `--headed`.
 *
 * En headless, le binaire refuse toute action physique : ouvrir le menu
 * Demarrer, injecter une frappe, cliquer. Seules les actions semantiques UIA
 * passent, et un parcours demande par l'utilisateur (menu, recherche, dialogue
 * Proprietes) echoue a mi-chemin. Le mode headed est donc le mode livre par
 * defaut : un agent de bureau qui ne peut pas taper n'est pas un agent de
 * bureau. Il suppose une session graphique active ; sur une machine sans
 * affichage (serveur SSH), le serveur ne demarre pas, ce qui vaut mieux qu'un
 * serveur qui repond a moitie. La contrepartie est reelle et documentee : le
 * serveur peut deplacer le curseur et frapper au clavier sur tout le bureau.
 */
export function agentDesktopHeadedFlag() {
  return "--headed";
}

/**
 * Ajoute `--headed` a une entree `mcp.agent-desktop` deja installee, et migre
 * l'ancien nom `mcp.agent` vers elle.
 *
 * Meme logique que reconcilePlaywrightCommand : l'installateur n'ecrase pas un
 * `opencode.jsonc` existant, donc sans ce passage les installations anterieures
 * resteraient headless pour toujours. Seul `mcp.agent-desktop.command` est
 * touche, et seulement quand le drapeau manque. Si l'ancienne entree `agent`
 * est seule presente, elle est deplacee sous le nouveau nom (le renommage est
 * voulu) ; quand les deux existent, la nouvelle est respectee et l'ancienne
 * n'est jamais supprimee. Un fichier avec commentaires n'est pas reecrit : il
 * est signale.
 */
export function reconcileAgentDesktopCommand(configPath) {
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    return { state: "absent" };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    return { state: "illisible" };
  }
  const servers = parsed?.mcp;
  if (!servers || typeof servers !== "object") return { state: "absent" };
  const migre = Boolean(servers.agent) && !servers["agent-desktop"];
  const entree = servers["agent-desktop"] ?? servers.agent;
  const command = entree?.command;
  if (!Array.isArray(command) || command.length === 0) return { state: "absent" };

  const changes = [];
  if (migre) {
    servers["agent-desktop"] = entree;
    delete servers.agent;
    changes.push("mcp.agent -> mcp.agent-desktop");
  }

  const flag = agentDesktopHeadedFlag();
  if (!command.some((token) => token === flag)) {
    servers["agent-desktop"].command = [...command, flag];
    changes.push(`+ ${flag}`);
  }

  if (changes.length === 0) return { state: "inchange" };
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes };
}

/**
 * Autonomie haute avec garde-fous, livree avec Novahiz.
 *
 * `permissions` donne une autonomie large : presque tout est `allow`, avec
 * `ask` sur les actions partagees ou sortantes et un deny sur l'endpoint de
 * metadata cloud. `policies` est la couche reellement contraignante : un deny
 * de policy ne peut pas etre leve par une config de projet, un « Allow always »
 * enregistre, ni `--auto`. C'est la ou vivent les interdictions dures.
 *
 * Laisser `doom_loop` et `lsp` hors de ces listes : ce ne sont pas des actions
 * de permission V2 du core (verifie dans la documentation OpenCode V2).
 */
export const AUTONOMY_PERMISSIONS = [
  { action: "*", resource: "*", effect: "allow" },
  { action: "external_directory", resource: "*", effect: "ask" },
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "shell", resource: "git push *", effect: "ask" },
  { action: "shell", resource: "git tag *", effect: "ask" },
  { action: "webfetch", resource: "http://169.254.169.254/*", effect: "deny" },
  // agent-desktop (serveur MCP `agent-desktop`, outils `agent-desktop_desktop_*`).
  // Ce qui ne peut pas fonctionner sur l'hote (sandbox = VM macOS), releve du
  // debogage visuel, ou echoue par conception sans daemon « headed » est retire
  // du catalogue. Les actes qui exposent du contenu prive ou ferment une
  // application passent par une confirmation. Verifie : ces regles retirent les
  // outils du catalogue sans redemarrer OpenCode (75 -> 59).
  { action: "agent-desktop_desktop_sandbox_*", resource: "*", effect: "deny" },
  { action: "agent-desktop_desktop_cursor_overlay_*", resource: "*", effect: "deny" },
  { action: "agent-desktop_desktop_trace_*", resource: "*", effect: "deny" },
  { action: "agent-desktop_desktop_mouse_down", resource: "*", effect: "deny" },
  { action: "agent-desktop_desktop_mouse_up", resource: "*", effect: "deny" },
  { action: "agent-desktop_desktop_key_down", resource: "*", effect: "deny" },
  { action: "agent-desktop_desktop_key_up", resource: "*", effect: "deny" },
  { action: "agent-desktop_desktop_close_app", resource: "*", effect: "ask" },
  { action: "agent-desktop_desktop_clipboard_get", resource: "*", effect: "ask" },
  { action: "agent-desktop_desktop_dismiss_all_notifications", resource: "*", effect: "ask" }
];

export const AUTONOMY_POLICIES = [
  { action: "tool.use", resource: "shell:sudo *", effect: "deny" },
  { action: "tool.use", resource: "shell:rm -rf *", effect: "deny" },
  { action: "tool.use", resource: "shell:git push --force*", effect: "deny" },
  { action: "tool.use", resource: "edit:*.env", effect: "deny" },
  { action: "tool.use", resource: "edit:*.env.*", effect: "deny" },
  { action: "tool.use", resource: "read:*/.ssh/*", effect: "deny" }
];

/**
 * Ajoute les regles d'autonomie a une config existante sans ecraser le reste.
 *
 * L'installateur ne reecrit jamais un opencode.jsonc present. Sans ce passage,
 * seules les installations neuves profiteraient de la politique de securite.
 * On n'ajoute une cle que si elle est absente : une cle presente, meme au mauvais
 * format, appartient a l'utilisateur et n'est pas touchee. Un fichier avec des
 * commentaires JSONC reste illisible en JSON strict et est signale, pas ecrit.
 */
export function reconcileAutonomyPolicy(configPath) {
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    return { state: "absent" };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    return { state: "illisible" };
  }
  const changes = [];
  if (!("permissions" in parsed)) {
    parsed.permissions = structuredClone(AUTONOMY_PERMISSIONS);
    changes.push("permissions");
  }
  if (!("policies" in parsed)) {
    parsed.policies = structuredClone(AUTONOMY_POLICIES);
    changes.push("policies");
  }
  if (changes.length === 0) return { state: "inchange" };
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes };
}

/**
 * Branche la memoire globale du harnais sur une config existante.
 *
 * Sans ce passage, seules les installations neuves chargeraient index.md : une
 * version mise a jour laisserait la memoire invisible de tous les projets deja
 * installes. On n'ajoute que l'entree absente — une entree presente, meme
 * commentee par l'utilisateur, n'est jamais reecrite. Un fichier avec des
 * commentaires JSONC reste illisible en JSON strict et est signale, pas ecrit.
 */
export function reconcileGlobalMemory(configPath, indexPath) {
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    return { state: "absent" };
  }
  let parsed;
  try {
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    parsed = JSON.parse(text);
  } catch {
    return { state: "illisible" };
  }
  if (!Array.isArray(parsed.instructions)) parsed.instructions = [];
  const found = parsed.instructions.some(
    (entry) => typeof entry === "string" && entry.replace(/\\/g, "/").endsWith("/memory/index.md"),
  );
  if (found) return { state: "inchange" };
  parsed.instructions.push(indexPath);
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes: ["instructions"] };
}

/**
 * Resout le binaire skillspector sans deviner : surcharge explicite, puis les
 * emplacements ou `uv tool install` pose ses shims. Un binaire absent n'est
 * jamais une raison d'ecrire une entree MCP qui ne demarrerait pas.
 */
export function skillspectorCommand(env = process.env, platform = process.platform) {
  if (typeof env.NOVAHIZ_SKILLSPECTOR_BIN === "string") {
    // Surcharge explicite : une chaine vide desactive le serveur, un chemin
    // invalide echoue ferme. Dans les deux cas on ne retombe pas sur un binaire
    // découvert a cote — l'utilisateur a tranche.
    const override = expandHome(env.NOVAHIZ_SKILLSPECTOR_BIN);
    return override && existsSync(override) ? override : null;
  }
  const candidates = [
    join(homedir(), ".local", "bin", platform === "win32" ? "skillspector.exe" : "skillspector"),
    join(homedir(), ".local", "bin", "skillspector"),
    join(homedir(), ".local", "bin", "skillspector.cmd"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

/**
 * Ajoute le serveur MCP skillspector a une config deja installee. Le fichier
 * commente n'est pas reecrit : meme regle que reconcileGlobalMemory.
 */
export function reconcileSkillspectorMcp(configPath, command) {
  if (!command) return { state: "absent" };
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    return { state: "absent" };
  }
  let parsed;
  try {
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    parsed = JSON.parse(text);
  } catch {
    return { state: "illisible" };
  }
  if (!parsed.mcp || typeof parsed.mcp !== "object" || Array.isArray(parsed.mcp)) parsed.mcp = {};
  if (parsed.mcp.skillspector) return { state: "inchange" };
  parsed.mcp.skillspector = {
    type: "local",
    command: [command, "mcp"],
    timeout: 120000,
    enabled: true
  };
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes: ["mcp.skillspector"] };
}

// --- Antigravity harness -----------------------------------------------------
//
// Antigravity reads its global customizations from ~/.gemini/config/. MCP
// servers live in mcp_config.json under an "mcpServers" map; local stdio
// servers use `command` + `args` instead of OpenCode's `command` array. The
// servers themselves are the same vendored .mjs entry points, run by the same
// absolute Node binary, so both harnesses share one runtime and one home.

/**
 * MCP servers for the Antigravity harness, in the documented mcp_config.json
 * shape. `nodeBin` is absolute: the Antigravity GUI/CLI does not inherit the
 * shell PATH. `env` carries PATH so local servers can still resolve `npx`.
 */
export function antigravityMcpServers({ home, nodeBin, env = {}, skillspectorBin = null, agentDesktop = false } = {}) {
  const servers = {};
  const local = (script, args = [], timeoutSeconds = 120) => ({
    command: nodeBin,
    args: [join(home, "mcp", script), ...args],
    env: { ...env },
    timeoutSeconds
  });
  servers["novahiz-docs"] = local(join("novahiz-docs", "index.mjs"));
  servers["novahiz-search"] = local(join("lodestone", "index.mjs"));
  servers["git"] = local(join("git-mcp", "index.mjs"));
  servers["novahiz-scheduler"] = local(join("clepsydre", "index.mjs"));
  servers["playwright"] = local("unused", [], 180);
  // playwright-launch.mjs lives in scripts/, not mcp/.
  servers.playwright.args = [
    join(home, "scripts", "playwright-launch.mjs"),
    playwrightBrowserFlag(),
    playwrightProfileFlag(env)
  ];
  servers["novahiz-core"] = local(join("novahiz-tools", "index.mjs"));
  servers["novahiz-gate"] = local(join("novahiz-gate", "index.mjs"));
  servers["novahiz-scan"] = local(join("argus", "src", "cli.mjs"));
  servers["novahiz-studio"] = local(join("novahiz-studio", "index.mjs"));
  servers["novahiz-crawl"] = local(join("novahiz-crawl", "index.mjs"));
  if (agentDesktop) servers["agent-desktop"] = local(join("agent-desktop", "index.mjs"), ["--headed"]);
  if (skillspectorBin) {
    servers.skillspector = {
      command: skillspectorBin,
      args: ["mcp"],
      timeoutSeconds: 120
    };
  }
  return servers;
}

/**
 * Aligne `skillRoots` sur le harness choisi sans ecraser les racines ajoutees
 * par l'utilisateur : la racine de l'autre harness est retiree, celle du
 * harness choisi est ajoutee. Le catalogue ne doit jamais indexer les skills
 * d'un harness qui n'a pas ete installe.
 */
export function reconcileSkillRoots(configPath, harness) {
  const configured = readJson(configPath, null);
  if (!configured || typeof configured !== "object" || Array.isArray(configured)) return { state: "absent" };
  const chosen = harness === "antigravity" ? "~/.gemini/config/skills" : harness === "claude-code" ? "~/.claude/skills" : "~/.config/opencode/skills";
  const other = harness === "antigravity" ? "~/.config/opencode/skills" : harness === "claude-code" ? "~/.config/opencode/skills" : "~/.gemini/config/skills";
  const roots = Array.isArray(configured.skillRoots) ? [...configured.skillRoots] : [];
  const next = roots.filter((entry) => typeof entry === "string" && entry !== other);
  if (!next.includes("./skills")) next.unshift("./skills");
  if (!next.includes(chosen)) next.push(chosen);
  if (JSON.stringify(next) === JSON.stringify(roots)) return { state: "inchange" };
  configured.skillRoots = next;
  writeJson(configPath, configured);
  return { state: "corrige", changes: ["skillRoots"] };
}

/**
 * Une entree dont seul l'interpreteur a bouge.
 *
 * Les serveurs portent un chemin absolu vers Node (`process.execPath`). Sous
 * nvm, Homebrew ou un changement de version, ce chemin disparait : le serveur
 * ne demarre plus alors que le script, lui, est toujours le notre. On compare
 * donc le script (premier argument) avant de toucher a quoi que ce soit : une
 * entree dont les arguments ne sont pas ceux d'aujourd'hui reste intacte.
 */
function isStaleOwnedCommand(existing, fresh) {
  if (!existing || typeof existing !== "object") return false;
  if (typeof existing.command !== "string" || existing.command.length === 0) return false;
  if (existing.command === fresh.command) return false;
  if (!isAbsolute(existing.command) || existsSync(existing.command)) return false;
  if (!Array.isArray(existing.args) || !Array.isArray(fresh.args)) return false;
  return existing.args[0] === fresh.args[0];
}

/**
 * Merge Novahiz servers into an existing mcp_config.json. Entries the user
 * already owns are never overwritten; a missing or invalid file is created
 * from scratch (or reported as "illisible" when it holds non-JSON content).
 */
export function reconcileAntigravityMcp(configPath, servers) {
  let parsed = { mcpServers: {} };
  let existed = false;
  try {
    const raw = readFileSync(configPath, "utf8");
    if (raw.trim().length > 0) {
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
      parsed = JSON.parse(text);
      existed = true;
    }
  } catch {
    return { state: "illisible", changes: [] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { state: "illisible", changes: [] };
  if (!parsed.mcpServers || typeof parsed.mcpServers !== "object" || Array.isArray(parsed.mcpServers)) parsed.mcpServers = {};
  const changes = [];
  for (const [name, entry] of Object.entries(servers)) {
    const existing = parsed.mcpServers[name];
    // An existing entry belongs to the user (or a previous install): keep it.
    if (existing) {
      // Node moved (nvm, homebrew, a version switch): the stored absolute
      // interpreter no longer exists while the script is still ours. Only the
      // command is healed — args, env and any flag the user added stay as is.
      if (isStaleOwnedCommand(existing, entry)) {
        existing.command = entry.command;
        changes.push(`mcpServers.${name}.command`);
      }
      continue;
    }
    parsed.mcpServers[name] = entry;
    changes.push(`mcpServers.${name}`);
  }
  if (changes.length === 0) return { state: "inchange", changes: [] };
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes, created: !existed };
}

/**
 * Convert an OpenCode custom agent .md into an Antigravity custom subagent.
 * Antigravity requires `name` + `description` and rejects OpenCode-only keys
 * (mode, color, permissions) in frontmatter. The body becomes the subagent's
 * system prompt.
 */
export function antigravityAgentMarkdown(sourceText, name, primary = false) {
  const lines = sourceText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let description = "";
  const body = [];
  let inFrontmatter = false;
  let closed = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (index === 0 && line.trim() === "---") {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter && line.trim() === "---") {
      inFrontmatter = false;
      closed = true;
      continue;
    }
    if (inFrontmatter) {
      const match = line.match(/^description:\s*(.*)$/);
      if (match) {
        let value = match[1].trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        description = value;
      }
      continue;
    }
    body.push(line);
  }
  if (!closed) return null;
  const meta = [
    `name: ${name}`,
    `description: ${JSON.stringify(description || `${name} subagent for the Novahiz workflow.`)}`,
    `subagent: ${primary ? "false" : "true"}`,
    `mainAgent: ${primary ? "true" : "false"}`
  ];
  return `---\n${meta.join("\n")}\n---\n${body.join("\n").replace(/^\n+/, "")}`;
}

/**
 * MCP servers for the Claude Code harness, in the documented ~/.claude.json
 * shape (user scope: top-level `mcpServers`). Local stdio servers use
 * `command` + `args` (string command, array args). `env` carries PATH so
 * local servers can still resolve `node` and `npx`.
 */
export function claudeCodeMcpServers({ home, nodeBin, env = {}, skillspectorBin = null, agentDesktop = false } = {}) {
  const servers = {};
  const local = (script, args = []) => ({
    command: nodeBin,
    args: [join(home, "mcp", script), ...args],
    env: { ...env }
  });
  servers["novahiz-docs"] = local(join("novahiz-docs", "index.mjs"));
  servers["novahiz-search"] = local(join("lodestone", "index.mjs"));
  servers["git"] = local(join("git-mcp", "index.mjs"));
  servers["novahiz-scheduler"] = local(join("clepsydre", "index.mjs"));
  // playwright-launch.mjs lives in scripts/, not mcp/ — the shared `local`
  // helper would join it under mcp/, so the entry is written out by hand.
  servers["playwright"] = {
    command: nodeBin,
    args: [
      join(home, "scripts", "playwright-launch.mjs"),
      playwrightBrowserFlag(),
      playwrightProfileFlag(env)
    ],
    env: { ...env }
  };
  servers["novahiz-core"] = local(join("novahiz-tools", "index.mjs"));
  servers["novahiz-gate"] = local(join("novahiz-gate", "index.mjs"));
  servers["novahiz-scan"] = local(join("argus", "src", "cli.mjs"));
  servers["novahiz-studio"] = local(join("novahiz-studio", "index.mjs"));
  servers["novahiz-crawl"] = local(join("novahiz-crawl", "index.mjs"));
  if (agentDesktop) servers["agent-desktop"] = local(join("agent-desktop", "index.mjs"), ["--headed"]);
  if (skillspectorBin) {
    servers.skillspector = {
      command: skillspectorBin,
      args: ["mcp"],
      env: { ...env }
    };
  }
  return servers;
}

/**
 * Merge Novahiz servers into an existing ~/.claude.json. The file holds
 * user-scope MCP servers under the top-level `mcpServers` key and
 * project-scoped servers under `projects.<path>.mcpServers`. We write only
 * the top-level `mcpServers` (user scope), which makes the servers available
 * in every project on this machine. Entries the user already owns are never
 * overwritten; a missing or invalid file is created from scratch.
 */
export function reconcileClaudeCodeMcp(configPath, servers) {
  let parsed = { mcpServers: {} };
  let existed = false;
  try {
    const raw = readFileSync(configPath, "utf8");
    if (raw.trim().length > 0) {
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
      parsed = JSON.parse(text);
      existed = true;
    }
  } catch {
    return { state: "illisible", changes: [] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { state: "illisible", changes: [] };
  if (!parsed.mcpServers || typeof parsed.mcpServers !== "object" || Array.isArray(parsed.mcpServers)) parsed.mcpServers = {};
  const changes = [];
  for (const [name, entry] of Object.entries(servers)) {
    const existing = parsed.mcpServers[name];
    // An existing entry belongs to the user (or a previous install): keep it.
    if (existing) {
      // Node moved (nvm, homebrew, a version switch): the stored absolute
      // interpreter no longer exists while the script is still ours. Only the
      // command is healed — args, env and any flag the user added stay as is.
      if (isStaleOwnedCommand(existing, entry)) {
        existing.command = entry.command;
        changes.push(`mcpServers.${name}.command`);
      }
      continue;
    }
    parsed.mcpServers[name] = entry;
    changes.push(`mcpServers.${name}`);
  }
  if (changes.length === 0) return { state: "inchange", changes: [] };
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes, created: !existed };
}

/**
 * Register the Novahiz gate hook in Claude Code's user settings.
 *
 * Claude Code has no plugin, so enforcement lives in `hooks` of settings.json:
 * a PreToolUse hook on the write tools and on Bash, a PreToolUse hook on the
 * Skill tool (to record what was loaded) and a UserPromptSubmit hook (to keep
 * the turn's prompt). The file is the user's — other hooks, permissions and
 * env stay untouched; an entry is added only when no hook already runs our
 * script, so repeated installs converge.
 */
/**
 * Meme derobade pour la commande du hook : elle cite un chemin absolu vers
 * Node, qui disparait quand nvm change de version. Seule la commande est
 * reecrite, et seulement quand ce binaire n'existe plus.
 */
function staleHookCommand(stored, fresh) {
  if (typeof stored !== "string" || stored.length === 0) return false;
  if (stored === fresh) return false;
  const end = stored.indexOf('"', 1);
  const token = stored.startsWith('"') && end > 1 ? stored.slice(1, end) : stored.split(/\s+/)[0];
  return token.length > 0 && isAbsolute(token) && !existsSync(token);
}

export function reconcileClaudeCodeGateHook(settingsPath, hookCommand) {
  const events = [
    { event: "PreToolUse", matcher: "Write|Edit|MultiEdit|NotebookEdit|Bash" },
    { event: "PreToolUse", matcher: "Skill" },
    { event: "UserPromptSubmit", matcher: null }
  ];
  let parsed = {};
  let existed = false;
  try {
    const raw = readFileSync(settingsPath, "utf8");
    if (raw.trim().length > 0) {
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
      parsed = JSON.parse(text);
      existed = true;
    }
  } catch {
    return { state: "illisible", changes: [] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { state: "illisible", changes: [] };
  if (!parsed.hooks || typeof parsed.hooks !== "object" || Array.isArray(parsed.hooks)) parsed.hooks = {};
  const changes = [];
  for (const { event, matcher } of events) {
    const list = Array.isArray(parsed.hooks[event]) ? parsed.hooks[event] : [];
    // The same event carries several matchers (write tools, Skill): an entry
    // counts as present only when it matches the same matcher, otherwise
    // adding the first one would hide the second.
    const present = list.some(
      (entry) =>
        entry &&
        String(entry.matcher ?? "") === String(matcher ?? "") &&
        Array.isArray(entry.hooks) &&
        entry.hooks.some((hook) => typeof hook?.command === "string" && hook.command.includes("novahiz-gate.mjs"))
    );
    if (present) {
      for (const entry of list) {
        if (String(entry?.matcher ?? "") !== String(matcher ?? "")) continue;
        for (const hook of Array.isArray(entry.hooks) ? entry.hooks : []) {
          if (typeof hook?.command !== "string" || !hook.command.includes("novahiz-gate.mjs")) continue;
          if (!staleHookCommand(hook.command, hookCommand)) continue;
          hook.command = hookCommand;
          changes.push(`hooks.${event}${matcher ? `[${matcher}]` : ""}.command`);
        }
      }
      parsed.hooks[event] = list;
      continue;
    }
    const entry = { hooks: [{ type: "command", command: hookCommand, timeout: 30 }] };
    if (matcher) entry.matcher = matcher;
    list.push(entry);
    parsed.hooks[event] = list;
    changes.push(`hooks.${event}${matcher ? `[${matcher}]` : ""}`);
  }
  if (changes.length === 0) return { state: "inchange", changes: [] };
  writeFileSync(settingsPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes, created: !existed };
}

/**
 * Allow the Novahiz MCP servers in Claude Code's permissions.
 *
 * Without a rule the user is prompted on every Novahiz tool call and the
 * workflow stalls at the first classification. Only the servers Novahiz
 * installs are allowed (`mcp__<server>`), and only when the list does not
 * already allow them: the user's own rules and the default mode stay as they
 * are.
 */
export function reconcileClaudeCodePermissions(settingsPath, serverNames) {
  let parsed = {};
  try {
    const raw = readFileSync(settingsPath, "utf8");
    if (raw.trim().length > 0) {
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
      parsed = JSON.parse(text);
    }
  } catch {
    return { state: "illisible", changes: [] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { state: "illisible", changes: [] };
  if (!parsed.permissions || typeof parsed.permissions !== "object" || Array.isArray(parsed.permissions)) {
    parsed.permissions = {};
  }
  const allow = Array.isArray(parsed.permissions.allow) ? [...parsed.permissions.allow] : [];
  const changes = [];
  for (const name of serverNames) {
    const rule = `mcp__${name}`;
    if (allow.includes(rule)) continue;
    allow.push(rule);
    changes.push(rule);
  }
  if (changes.length === 0) return { state: "inchange", changes: [] };
  parsed.permissions.allow = allow;
  writeFileSync(settingsPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return { state: "corrige", changes };
}

/**
 * Convert an OpenCode custom agent .md into a Claude Code custom subagent.
 * Claude Code requires `name` + `description` and rejects OpenCode-only keys
 * (mode, color, permissions) in frontmatter. The body becomes the subagent's
 * system prompt.
 */
export function claudeCodeAgentMarkdown(sourceText, name, primary = false) {
  const lines = sourceText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let description = "";
  const body = [];
  let inFrontmatter = false;
  let closed = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (index === 0 && line.trim() === "---") {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter && line.trim() === "---") {
      inFrontmatter = false;
      closed = true;
      continue;
    }
    if (inFrontmatter) {
      const match = line.match(/^description:\s*(.*)$/);
      if (match) {
        let value = match[1].trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        description = value;
      }
      continue;
    }
    body.push(line);
  }
  if (!closed) return null;
  const meta = [
    `name: ${name}`,
    `description: ${JSON.stringify(description || `${name} subagent for the Novahiz workflow.`)}`,
    `subagent: ${primary ? "false" : "true"}`,
    `mainAgent: ${primary ? "true" : "false"}`
  ];
  return `---\n${meta.join("\n")}\n---\n${body.join("\n").replace(/^\n+/, "")}`;
}

/**
 * Bloc `compaction` de la config OpenCode : un seul proprietaire du
 * declencheur, le plugin Novahiz (src/compaction.ts, un declenchement par
 * franchissement, sur une frontiere de tour). Le declencheur natif est donc
 * desactive (`auto: false`) — sinon les deux compactent la meme fenetre — et
 * les resumes d'arriere-plan aussi (`background: false`) : ils ecrivent des
 * resumes des ~50 % de la fenetre et depensent des tokens pour des resumes que
 * la compaction n'utilise jamais. `keep.tokens` garde un plancher verbatim.
 */
export const COMPACTION_CONFIG = {
  auto: false,
  background: false,
  keep: { tokens: 15000 }
};

/**
 * Remplace le bloc `compaction` d'une config existante quand il manque ou
 * quand il porte encore l'ancienne forme posee par l'installateur
 * (`auto: true`, `prune`, `reserved` — deux des trois sont devenues des cles
 * depreciees et `auto: true` fait compacter le harnais en double). Un bloc
 * deja en forme V2, ecrit par l'utilisateur, n'est jamais touche. Un fichier
 * avec des commentaires reste illisible en JSON strict et est signale.
 */
export function reconcileCompactionConfig(configPath) {
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    return { state: "absent" };
  }
  let parsed;
  try {
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    parsed = JSON.parse(text);
  } catch {
    return { state: "illisible" };
  }
  const block = parsed.compaction;
  const missing = block === undefined;
  const legacy =
    block !== null &&
    typeof block === "object" &&
    !Array.isArray(block) &&
    ("prune" in block || "reserved" in block);
  if (!missing && !legacy) return { state: "inchange" };
  parsed.compaction = structuredClone(COMPACTION_CONFIG);
  writeFileSync(configPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
  return {
    state: "corrige",
    changes: [missing ? "compaction" : "compaction (ancienne forme auto/prune/reserved remplacee)"]
  };
}

// Config written on a fresh install. Lives here (not in install.mjs) so tests
// can assert it without executing the installer.
export function defaultConfig(harness = "opencode") {
  return {
    dbPath: "novahiz.sqlite",
    // Mirrors novahiz.config.example.json: bundled skills, the chosen harness's
    // skills dir, and the external packs (~/.agents/skills) must all be
    // indexed, or gate-required pack skills are invisible on fresh installs.
    // Only the selected harness's root goes in: the other harness must not be
    // read by the catalog.
    skillRoots: ["./skills", harness === "antigravity" ? "~/.gemini/config/skills" : harness === "claude-code" ? "~/.claude/skills" : "~/.config/opencode/skills", "~/.agents/skills"],
    gate: {
      enabled: true,
      mode: "block",
      // Kept for schema compatibility only — the kill-switch name is hardcoded
      // to NOVAHIZ_GATE in the CLI, MCP gate, and plugin (see src/spec.ts).
      envEscape: "NOVAHIZ_GATE",
      // Audit 2026-09-25 (P1): snap_restore rolls back files, clepsydre_enable_task
      // re-arms a disabled task — both carry, create or execute state too.
      tools: ["edit", "write", "patch", "apply_patch", "bash", "shell", "snap_restore", "clepsydre_add_task", "clepsydre_add_shell_task", "clepsydre_add_http_task", "clepsydre_update_task", "clepsydre_remove_task", "clepsydre_run_task_now", "clepsydre_enable_task"]
    },
    classify: {
      minScore: 1,
      maxCategories: 3,
      fallbackCategory: "general"
    },
    providers: {
      autoRegister: true,
      autoInstall: true,
      // `clepsydre` is a local server (mcp/clepsydre) with no install step:
      // nothing needs to stay disabled by default.
      disabled: []
    }
  };
}

export function loadManifest(home) {
  return readJson(join(home, ".novahiz-install.json"), { created: [], backups: [] });
}

// npm/npx are .cmd shims on Windows: direct spawnSync throws ENOENT
// (post-CVE-2024-* Node refuses to run .cmd via CreateProcess), so they need
// cmd.exe. The line handed to cmd.exe is built only from tokens that pass
// SAFE_HOST_TOKEN — the install-side mirror of src/exec.ts SAFE_TOKEN, widened
// by a single character: "*" (cmd.exe performs no glob expansion, and the
// flutter-skills `--skill *` argument must reach npx literally). Everything a
// shell can reinterpret — & | < > ^ % ! ( ) " ' ` ; $ ? whitespace, newlines —
// stays banned, so the joined line can never grow a second command. Tokens are
// static today (catalog package names, fixed flags); this check keeps that
// true for any future argument instead of trusting it. Same cmd.exe spelling
// as src/exec.ts resolveSpawn — cmd.exe is spawned explicitly with argv, no
// deprecated shell flag (DEP0190), so the joined line is the only string cmd
// ever parses.
const SAFE_HOST_TOKEN = /^[A-Za-z0-9@._+*,/:=~-]+$/;

export function unsafeHostToken(tokens) {
  for (const token of tokens) {
    if (token.length === 0) return "";
    if (!SAFE_HOST_TOKEN.test(token)) return token;
  }
  return null;
}

function refusedHost(token) {
  return {
    status: 1,
    stdout: "",
    stderr: `refused unsafe token: ${token}\n`,
    error: new Error(`refused unsafe token: ${token}`),
  };
}

export function spawnHost(cmd, args, opts = {}) {
  if (process.platform === "win32") {
    const bad = unsafeHostToken([cmd, ...args]);
    if (bad !== null) return refusedHost(bad);
    const shell = process.env.ComSpec ?? "cmd.exe";
    const line = [cmd, ...args].join(" ");
    return spawnSync(shell, ["/d", "/s", "/c", line], { ...opts, encoding: "utf8" });
  }
  return spawnSync(cmd, args, { ...opts, encoding: "utf8" });
}

export function saveManifest(home, manifest) {
  writeJson(join(home, ".novahiz-install.json"), manifest);
}

export function mergeCreated(previous = [], next = []) {
  const set = new Set(previous);
  for (const item of next) set.add(item);
  return [...set].filter((item) => existsSync(item)).sort();
}

export function mergeBackups(previous = [], next = []) {
  const map = new Map();
  for (const entry of [...previous, ...next]) {
    if (entry && entry.path && entry.backup) map.set(entry.path, entry);
  }
  return [...map.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** `dir` englobe `value` (egalite comprise), insensible a la casse sous Windows. */
export function withinDir(value, dir) {
  const normalize = (item) => (process.platform === "win32" ? item.toLowerCase() : item);
  const base = normalize(resolve(dir));
  const target = normalize(resolve(value));
  return target === base || target.startsWith(base.endsWith(sep) ? base : `${base}${sep}`);
}

/**
 * Fichiers que novahiz a poses et qui n'ont plus de source.
 *
 * Le manifeste d'installation (.novahiz-install.json, champ `created`) est la
 * seule preuve de propriete : un fichier ecrit par un pack ou par l'utilisateur
 * n'y figure pas et n'est donc jamais retenu. Trois gardes, dans l'ordre :
 *   1. le chemin est sous une racine declaree source -> destination,
 *   2. sa contrepartie dans la source n'existe plus,
 *   3. ce n'est ni la config de l'utilisateur ni une sauvegarde seule.
 * Un `.novahiz-bak` part avec le fichier dont il est la copie : une sauvegarde
 * dont le fichier d'origine existe toujours reste en place.
 */
export function staleOwnedPaths(created, roots, exists = existsSync) {
  const out = [];
  for (const item of created ?? []) {
    if (typeof item !== "string" || item.length === 0) continue;
    if (item.endsWith("novahiz.config.json")) continue;
    const root = roots.find((entry) => withinDir(item, entry.dest));
    if (!root) continue;
    const rel = relative(root.dest, item);
    if (!rel || rel.startsWith("..")) continue;
    if (exists(join(root.src, rel))) continue;
    // Un manifeste peut nommer un fichier deja parti (supprime a la main).
    // Il ne compte pas : `removed` doit ne lister que ce qui a vraiment bouge.
    const backup = `${item}.novahiz-bak`;
    if (exists(item)) out.push(item);
    if (exists(backup)) out.push(backup);
  }
  return [...new Set(out)];
}

/**
 * Empreinte d'un fichier, fins de ligne normalisees en LF.
 *
 * Le paquet est livre en LF, l'installation ecrit en CRLF sous Windows : sans
 * normalisation, le meme fichier ne se reconnait plus lui-meme d'une machine a
 * l'autre. C'est cette empreinte, et pas les octets bruts, qui sert de preuve
 * de propriete aux fichiers retires.
 */
export function normalisedSha256(content) {
  return createHash("sha256").update(content.toString("utf8").replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

/**
 * Fichiers retires du paquet et encore presents dans le home.
 *
 * Le manifeste ne peut pas les connaitre : un fichier copie par une version
 * anterieure a l'invention du champ `created` n'y figure pas, et rien ne le
 * reference plus cote source. La preuve de propriete devient donc le contenu :
 * l'entree ne part que si le fichier sur disque porte exactement l'empreinte
 * publiee dans `retired.json`. Un fichier modifie a la main ne correspond plus
 * et n'est jamais supprime ; il ressort dans `kept` pour etre dit a l'utilisateur.
 */
export function retiredOwnedPaths(retired, home, readFile = readFileSync, exists = existsSync) {
  const removed = [];
  const kept = [];
  for (const entry of retired?.files ?? []) {
    if (!entry || typeof entry.path !== "string" || typeof entry.sha256 !== "string") continue;
    if (entry.path.length === 0 || entry.path.startsWith("..")) continue;
    const target = join(home, entry.path);
    if (!exists(target)) continue;
    let digest;
    try {
      digest = normalisedSha256(readFile(target));
    } catch {
      continue;
    }
    if (digest === entry.sha256.toLowerCase()) removed.push(target);
    else kept.push(target);
  }
  return { removed: [...new Set(removed)], kept: [...new Set(kept)] };
}

/**
 * Skill folders Novahiz shipped under an older name and no longer ships.
 *
 * A renamed skill leaves its old folder behind in the harness skills root, and
 * the next session keeps loading it: the old routing entry points at a name the
 * catalog no longer knows. Ownership rests on the content, exactly like
 * `retiredOwnedPaths`: the folder is removed only when its SKILL.md still
 * carries the published hash. A skill edited by hand no longer matches and is
 * reported as kept.
 */
export function retiredSkillDirs(retired, skillsDir, readFile = readFileSync, exists = existsSync) {
  const removed = [];
  const kept = [];
  for (const entry of retired?.skills ?? []) {
    if (!entry || typeof entry.name !== "string" || typeof entry.sha256 !== "string") continue;
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(entry.name)) continue;
    const dir = join(skillsDir, entry.name);
    const file = join(dir, "SKILL.md");
    if (!exists(file)) continue;
    let digest;
    try {
      digest = normalisedSha256(readFile(file));
    } catch {
      continue;
    }
    if (digest === entry.sha256.toLowerCase()) removed.push(dir);
    else kept.push(dir);
  }
  return { removed: [...new Set(removed)], kept: [...new Set(kept)] };
}

/**
 * Decide et applique le nettoyage de l'installation precedente.
 *
 * Renvoie `{ status, detail, removed, kept }`, `status` etant la valeur attendue
 * par ui.finishStep ("done" ou "skip"). Deux preuves de propriete, selon l'age
 * du fichier : le manifeste d'installation (`created`, `backups`) pour ce que
 * les versions recentes ont ecrit, et l'empreinte de `retired.json` pour ce que
 * les versions anterieures ont pose sans jamais l'enregistrer. Un fichier de
 * pack, de l'utilisateur, ou modifie a la main ne satisfait ni l'une ni l'autre
 * et reste en place. Cas de sortie :
 *   - `--clean` absent, ou echec d'une etape precedente : skip, rien ne bouge ;
 *   - rien de retire : done ;
 *   - au moins un fichier retire : done, manifeste mis a jour.
 *
 * Vit ici et non dans install.mjs : ce module est sans effet de bord a
 * l'import, l'installateur execute main() au chargement.
 */
export function cleanupPreviousInstall({
  home,
  configDir,
  roots,
  clean,
  dryRun = false,
  stepFailure = null,
  retired = null
}) {
  if (!clean) {
    return { status: "skip", detail: "pass --clean to remove files from a previous install", removed: [], kept: [] };
  }
  if (stepFailure) {
    return { status: "skip", detail: `an earlier step failed (${stepFailure}), cleanup aborted`, removed: [], kept: [] };
  }
  const manifest = loadManifest(home);
  // Deux preuves de propriete, pas une. `created` ne liste que les fichiers
  // poses pour la premiere fois : sur une installation qui existait deja,
  // chaque copie renvoyait `created: null` et rien n'etait enregistre, ce qui
  // rendait le nettoyage inerte. `backups[].path` liste les fichiers ecrases,
  // donc ecrits par novahiz — c'est la preuve qui manquait.
  const owned = [
    ...(manifest.created ?? []),
    ...(manifest.backups ?? []).map((entry) => (entry && entry.path) || "").filter((path) => path.length > 0)
  ];
  const retiredScan = retiredOwnedPaths(retired, home);
  const stale = [...new Set([...staleOwnedPaths(owned, roots), ...retiredScan.removed])];
  const kept = retiredScan.kept.filter((item) => !stale.includes(item));
  if (stale.length === 0) {
    return { status: "done", detail: "no leftover file from a previous install", removed: [], kept };
  }
  if (dryRun) {
    return {
      status: "skip",
      detail: `${stale.length} file(s) would be removed by a real run with --clean`,
      removed: [],
      kept,
      stale
    };
  }
  const removed = [];
  for (const item of stale) {
    rmSync(item, { force: true });
    removed.push(item);
  }
  pruneEmptyDirs(removed, [configDir, ...roots.map((entry) => entry.dest)]);
  saveManifest(home, {
    ...manifest,
    created: (manifest.created ?? []).filter((item) => !removed.includes(item)),
    backups: (manifest.backups ?? []).filter(
      (entry) => !removed.includes(entry.path) && !removed.includes(entry.backup)
    ),
    cleanedAt: new Date().toISOString()
  });
  return { status: "done", detail: `${removed.length} file(s) from a previous install removed`, removed, kept };
}

export function pruneEmptyDirs(paths, stops = []) {
  const stopSet = new Set(stops.map((value) => resolve(value)));
  const candidates = new Set();
  for (const item of paths) candidates.add(dirname(item));
  const ordered = [...candidates].sort((a, b) => b.length - a.length);
  // One pass is not enough: a directory emptied by a later candidate is only
  // noticed on the next pass. Repeat until a full pass removes nothing.
  let removed = true;
  while (removed) {
    removed = false;
    for (const start of ordered) {
      let current = start;
      while (current && existsSync(current) && !stopSet.has(resolve(current))) {
        try {
          if (readdirSync(current).length !== 0) break;
          // recursive:false leve ERR_FS_EISDIR sur un repertoire : rm ne
          // supprime qu'un fichier avec cet option, et le catch ci-dessous
          // avalait l'erreur en faisant passer la fonction pour silencieuse.
          // Le repertoire est deja vide ici, recursion sans effet de bord.
          rmSync(current, { recursive: true });
          removed = true;
          const parent = dirname(current);
          if (parent === current) break;
          current = parent;
        } catch {
          break;
        }
      }
    }
  }
}

/**
 * Binaires installes hors PATH par les installateurs officiels. OpenCode v2
 * pose son executable dans `~/.opencode/bin/opencode` et n'ajoute rien au PATH
 * d'un shell non-login (WSL, CI, process lance par Windows) : le detecter comme
 * absent obligeait a reinstaller un CLI deja present.
 */
export function harnessCliPaths(name, env = process.env, platform = process.platform) {
  if (name === "antigravity") {
    if (platform === "win32") {
      const local = env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
      return [join(local, "agy", "bin", "agy.exe"), join(homedir(), ".local", "bin", "agy.exe")];
    }
    return [join(homedir(), ".local", "bin", "agy"), "/usr/local/bin/agy"];
  }
  if (name === "claude-code") {
    if (platform === "win32") {
      const local = env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
      return [join(local, "claude", "bin", "claude.exe"), join(homedir(), ".local", "bin", "claude.exe")];
    }
    return [join(homedir(), ".local", "bin", "claude"), "/usr/local/bin/claude"];
  }
  if (name !== "opencode" || platform === "win32") return [];
  return [join(homedir(), ".opencode", "bin", "opencode")];
}

export function harnessCliCommand(name) {
  if (name === "antigravity") return "agy";
  if (name === "claude-code") return "claude";
  return name;
}

export function harnessCliPresent(name, whichFn = which, env = process.env, platform = process.platform) {
  return whichFn(harnessCliCommand(name), env, platform) || harnessCliPaths(name, env, platform).some((path) => existsSync(path));
}

// Both harnesses can be present on the same machine. Detection only feeds the
// default of the choice question; the user's answer decides what gets written.
export function detectedHarnesses(dirs, whichFn = which) {
  return HARNESS_IDS.filter((name) => harnessCliPresent(name, whichFn) || existsSync(dirs[name]));
}

// PATH scan plutot qu'un appel a `which`/`where` : ces binaires ne sont pas
// garantis (Debian minimal, conteneurs, Alpine sans which) et le spawn
// ajoutait un echec silencieux a chaque detection. Meme semantique, sans
// dependance externe. `PATHEXT` est respecte sous Windows pour les shims .cmd.
export function which(cmd, env = process.env, platform = process.platform) {
  const separator = platform === "win32" ? ";" : ":";
  const dirs = String(env.PATH ?? env.Path ?? env.path ?? "")
    .split(separator)
    .filter(Boolean);
  if (dirs.length === 0) return false;
  const hasExtension = /\.(exe|cmd|bat|com)$/i.test(cmd);
  const extensions =
    platform === "win32" && !hasExtension
      ? String(env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD")
          .split(";")
          .filter(Boolean)
      : [""];
  for (const dir of dirs) {
    for (const extension of extensions) {
      try {
        if (existsSync(join(dir, cmd + extension))) return true;
      } catch {
        // une entree de PATH invalide ne doit pas casser la detection
      }
    }
  }
  return false;
}

/**
 * Shell a declarer dans la configuration opencode. Windows n'a pas de bash
 * garanti (powershell.exe l'est, pwsh non) ; sur macOS le shell par defaut est
 * zsh, pas bash. Forcer "bash" partout donnait a un utilisateur macOS un shell
 * qui n'est pas le sien.
 */
export function shellSetting(env = process.env, platform = process.platform, whichFn = which) {
  if (platform === "win32") return whichFn("pwsh", env) ? "pwsh" : "powershell";
  const shell = String(env.SHELL ?? "")
    .replace(/\\/g, "/")
    .split("/")
    .pop();
  return ["bash", "zsh", "sh"].includes(shell) ? shell : "bash";
}

/**
 * Ce Node sait-il lire TypeScript (`--experimental-strip-types`) ?
 *
 * Mesure 2026-12-10 sous WSL (Kali, Node 24.19) : l'installateur preferait
 * `src/cli.ts` a `dist/cli.js` parce que la source etait plus recente, et chaque
 * appel mourait sur `ERR_NO_TYPESCRIPT` (« Node.js is not compiled with
 * TypeScript support »). `process.features.typescript` existe depuis Node 22.10
 * et vaut `false` exactement dans ce cas. Avant 22.10, le drapeau existe a
 * partir de 22.6 : c'est la seule information disponible.
 */
export function canStripTypes(version = process.versions.node, features = process.features) {
  const feature = features?.typescript;
  if (feature !== undefined) return feature !== false;
  const [major, minor] = String(version)
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  return major > 22 || (major === 22 && minor >= 6);
}

/**
 * Quelle entree CLI lancer : la source TS ou le JS compile de `dist` ?
 *
 * - `source` quand ce Node sait lire TypeScript et que la source est plus
 *   recente que `dist` (un checkout de developpement a toujours ce decalage) ;
 * - `dist` sinon, meme si la source est plus recente : un dist legerement
 *   ancien reste un CLI qui marche, la source sur un Node sans support meurt ;
 * - `null` quand rien n'est lancable.
 */
export function cliEntryChoice({ hasJs, hasTs, sourceNewer, strippable }) {
  if (hasTs && strippable && (!hasJs || sourceNewer)) return "source";
  if (hasJs) return "dist";
  if (hasTs && strippable) return "source";
  return null;
}

/**
 * Mode de l'installateur.
 *
 * - `--core` : la partie locale et sure (copie du core, skills, plugin, agent,
 *   commandes, catalogue, configuration). Aucun reseau, aucun sudo. C'est ce
 *   que lance le postinstall npm : un `npm install -g` ne doit jamais attendre
 *   un mot de passe sudo, un brew ou un telechargement.
 * - `--extras` : seulement la partie reseau/systeme (providers, MCP globaux,
 *   seed documentaire, vault Obsidian, mises a jour npm), rejouee au premier
 *   lancement de `novahiz`.
 * - sans drapeau : tout, comportement historique de `novahiz-install`.
 *
 * Les deux drapeaux ensemble valent "tout" : un appelant qui demande
 * explicitement core ET extras ne doit pas se voir refuser l'un des deux.
 */
export function installMode(flags = {}) {
  const core = flags.core === true;
  const extras = flags.extras === true;
  if (core && extras) return { core: true, extras: true, mode: "all" };
  if (core) return { core: true, extras: false, mode: "core" };
  if (extras) return { core: false, extras: true, mode: "extras" };
  return { core: true, extras: true, mode: "all" };
}

export function nodeVersionOk(minimum = [22, 18, 0]) {
  const parts = process.versions.node.split(".").map((value) => Number.parseInt(value, 10));
  for (let index = 0; index < minimum.length; index += 1) {
    if ((parts[index] ?? 0) > minimum[index]) return true;
    if ((parts[index] ?? 0) < minimum[index]) return false;
  }
  return true;
}

// --- Phase opencode differee (postinstall npm) ------------------------------
//
// Bug reproduit le 2026-10-10 (enquete npm, memoire slot-005) : quand
// install.mjs tourne comme script postinstall, ses ecritures dans le dossier
// de config opencode (skills, plugin, agent, commands, opencode.jsonc) font
// redemarrer le serveur opencode, qui tue alors son arbre de processus —
// npm compris, encore en pleine transaction reify. Le remplacement en place
// est interrompu : rollback vers l'ancien paquet (version et mtimes
// preserves a la milliseconde) ou dossiers .novahiz-* orphelins.
//
// Le correctif se pose sur deux piliers :
//   1. la phase opencode part en processus detache (detached + unref) qui
//      attend la mort du postinstall puis de npm avant la moindre ecriture —
//      un redemarrage opencode arrive alors que la transaction est finie ;
//   2. le passage synchronise ne touche plus qu'au NOVAHIZ_HOME, seule zone
//      jamais observee comme declencheur lors des trois kills reproduits.

const deferDefaultLog = (message) => process.stdout.write(`${message}\n`);
const deferSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * La phase opencode doit-elle sortir du cycle de vie npm ?
 *
 * - `npm_lifecycle_event` present (postinstall) -> oui, sauf :
 * - `--deferred-opencode` / `NOVAHIZ_DEFERRED=1` (le passage detache
 *   lui-meme) -> non : la phase deferree ne se defererait pas a l'infini ;
 * - `--sync` (repli d'urgence vers l'ancien comportement) -> non ;
 * - hors npm (`novahiz-install` direct, premier lancement du CLI) -> non : le
 *   comportement historique entierement synchrone est conserve.
 */
export function deferOpencodePhase(flags = {}, env = process.env) {
  if (flags.sync === true) return false;
  if (flags["deferred-opencode"] === true) return false;
  if (env.NOVAHIZ_DEFERRED === "1") return false;
  return Boolean(env.npm_lifecycle_event);
}

/** pid utilisable : entier strictement positif, sinon null. */
export function parsePid(value) {
  const pid = Number.parseInt(String(value ?? ""), 10);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

/** Le processus existe-t-il encore ? EPERM = oui (proprietaire different). */
export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return Boolean(error) && error.code === "EPERM";
  }
}

/**
 * PID du processus npm de l'installation en cours : on remonte la chaine des
 * ParentProcessId jusqu'au premier ancetre dont la ligne de commande
 * reference `npm-cli.js`. Le chemin de notre propre processus contient bien
 * `\npm\` (paquet installe globalement dans Roaming\npm), jamais
 * `npm-cli.js` : le filtre ne peut pas se retenir lui-meme.
 * null = pas de npm au-dessus (ou plateforme non interrogeable) — l'appelant
 * bascule alors sur une patience fixe.
 */
export function findNpmAncestorPid(startPid = process.pid) {
  if (process.platform === "win32") {
    const script =
      `$cur = Get-CimInstance Win32_Process -Filter "ProcessId=${startPid}"; ` +
      "while ($cur) { " +
      "if ($cur.CommandLine -and $cur.CommandLine -match 'npm-cli\\.js') { Write-Output $cur.ProcessId; break }; " +
      "if (-not $cur.ParentProcessId -or $cur.ParentProcessId -eq $cur.ProcessId) { break }; " +
      "$cur = Get-CimInstance Win32_Process -Filter \"ProcessId=$($cur.ParentProcessId)\" -ErrorAction SilentlyContinue; " +
      "}";
    const result = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8" });
    if (result.status === 0) {
      const pid = parsePid((result.stdout ?? "").trim());
      if (pid !== null && pid !== startPid) return pid;
    }
    return null;
  }
  const result = spawnSync("ps", ["-o", "pid=", "-o", "ppid=", "-o", "command=", "-ax"], { encoding: "utf8" });
  if (result.status !== 0) return null;
  const rows = new Map();
  for (const line of String(result.stdout ?? "").split("\n")) {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+([\s\S]*)$/);
    if (match) rows.set(Number.parseInt(match[1], 10), { ppid: Number.parseInt(match[2], 10), cmd: match[3] });
  }
  let current = startPid;
  const seen = new Set();
  while (current && rows.has(current) && !seen.has(current)) {
    seen.add(current);
    const row = rows.get(current);
    if (current !== startPid && /npm-cli\.js/.test(row.cmd)) return current;
    current = row.ppid;
  }
  return null;
}

/**
 * Attend la mort de chaque pid (cadence pollMs, plafond timeoutMs par pid).
 * Le plafond est inclusif : la fonction rend TOUJOURS la main — un pid
 * rebelle ne doit jamais bloquer la phase differee indefiniment.
 */
export async function waitForPids(pids, opts = {}) {
  const pollMs = opts.pollMs ?? 2000;
  const timeoutMs = opts.timeoutMs ?? 10 * 60 * 1000;
  const isAlive = opts.isAlive ?? pidAlive;
  const log = opts.log ?? deferDefaultLog;
  const wait = opts.sleep ?? deferSleep;
  for (const pid of pids) {
    if (!Number.isInteger(pid) || pid <= 0) continue;
    if (!isAlive(pid)) {
      log(`novahiz defer: pid ${pid} already exited`);
      continue;
    }
    const deadline = Date.now() + timeoutMs;
    log(`novahiz defer: waiting for pid ${pid} to exit...`);
    while (isAlive(pid)) {
      if (Date.now() >= deadline) {
        log(`novahiz defer: pid ${pid} still alive after ${timeoutMs}ms - proceeding anyway`);
        break;
      }
      await wait(pollMs);
    }
  }
}

/**
 * Entree de la phase differee : attend que le postinstall (notre createur)
 * ET npm soient sortis avant d'ecrire la moindre chose, puis rend la main.
 * npm non identifie (chaine d'ancetres atypique, pnpm...) -> patience fixe :
 * npm sort quelques secondes apres la fin du script de lifecycle.
 */
export async function waitForDeferredPhase(env = process.env, opts = {}) {
  const log = opts.log ?? deferDefaultLog;
  const wait = opts.sleep ?? deferSleep;
  const parentPid = parsePid(env.NOVAHIZ_WAIT_PARENT_PID);
  const npmPid = parsePid(env.NOVAHIZ_WAIT_PID);
  log(`novahiz defer: opencode phase detached - parent ${parentPid ?? "(none)"}, npm ${npmPid ?? "(unknown)"}`);
  await waitForPids(parentPid === null ? [] : [parentPid], opts);
  if (npmPid !== null) {
    await waitForPids([npmPid], opts);
  } else {
    await wait(opts.graceMs ?? 30000);
  }
  log("novahiz defer: npm exited - running the full pass (opencode config included)");
}
