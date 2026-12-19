import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { dbPathFor, emit, flagOn, type Parsed } from "./context.ts";
import { expandHome, loadSpec, NovahizHome, packageRoot } from "../spec.ts";
import { openDb, SCHEMA_VERSION } from "../db.ts";
import { loadInstalledSkills } from "../catalog.ts";
import { findContextFile } from "../impeccable.ts";
import { evaluateGate } from "../gate.ts";
import { verifierPolitiquePlaywright } from "../playwright-policy.ts";
import { backupHealth } from "../backup.ts";
import { evolutionHealth } from "../evolution.ts";
import { manifestHealth } from "../manifest.ts";
import {
  commandeAgentDesktop,
  verifierPolitiqueAgentDesktop
} from "../agent-desktop-policy.ts";
import { homeDir as clepsydreHome, loadTasks } from "../clepsydre-read.ts";
import { skillspectorShim } from "../autoinstall.ts";
import { toolchainStatus } from "../deps.ts";
import {
  DEFAULT_LIMIT_CHARS,
  DEFAULT_LIMIT_LINES,
  MEMORY_DIR,
  ensureMemoryRoot,
  getSlot,
  rebuildIndex,
  writeEntry
} from "../memory.ts";
import * as ui from "../render.ts";

type DoctorCheck = { id: string; label: string; ok: boolean; detail: string; blocking: boolean };

const SKILL_CLI: Record<string, string> = {};

function hasCommand(name: string): boolean {
  const probe = process.platform === "win32" ? "where" : "which";
  const result = spawnSync(probe, [name], { encoding: "utf8", shell: false });
  return result.status === 0;
}

export function grantsQuestionIn(agentFile: string): boolean {
  // V1: `permission: { question: allow }`. V2: ordered rules where the last
  // match wins — `- action: question` followed by `effect: allow`.
  if (/^\s*question:\s*allow\s*$/m.test(agentFile)) return true;
  const lines = agentFile.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*-\s*action:\s*question\s*$/.test(lines[i])) continue;
    for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
      if (/^\s*-\s*action:/.test(lines[j])) break;
      if (/^\s*effect:\s*allow\s*$/.test(lines[j])) return true;
    }
  }
  return false;
}

// S5: probe reel du cycle memoire (init -> write -> get -> rebuild) sur une
// racine temporaire, nettoyee dans tous les cas. Opt-in via --deep, non
// bloquant: le CLI reste utilisable meme si la memoire est cassee.
function memoryLifecycleProbe(): DoctorCheck {
  const root = mkdtempSync(join(tmpdir(), "novahiz-doctor-"));
  try {
    const initialized = ensureMemoryRoot(root);
    const written = writeEntry({ root, title: "doctor deep probe", content: "ligne de probe doctor" });
    const fetched = getSlot("slot-001", root);
    const rebuilt = rebuildIndex(root);
    const ok =
      initialized.slots.length === 0 &&
      written.created === true &&
      written.confidence === "low" &&
      written.slot.id === "slot-001" &&
      fetched.body.details.includes("ligne de probe doctor") &&
      rebuilt.slots.length === 1;
    return {
      id: "memory-probe",
      label: "Memory lifecycle probe",
      ok,
      detail: ok
        ? "init -> write -> get -> rebuild ok (temp cleaned)"
        : `probe failed: init ${initialized.slots.length} slot(s), write ${written.slot.id} created=${written.created} confidence=${written.confidence}, rebuilt ${rebuilt.slots.length} slot(s)`,
      blocking: false
    };
  } catch (error) {
    return {
      id: "memory-probe",
      label: "Memory lifecycle probe",
      ok: false,
      detail: `probe error: ${(error as Error).message}`,
      blocking: false
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// ── MCP configuration health (0.3.6) ───────────────────────────────────────
// Three real incidents motivated this: a purged context7 npx shim, a broken
// install of a local MCP server, and a security-mcp running without its auth
// secret. All were only discovered mid-session. These checks are read-only and
// non-blocking — the CLI must stay usable on machines without an OpenCode
// install.

/** JSONC → JSON: strips // and block comments plus trailing commas,
 *  string-aware so URLs and globs inside values survive. */
export function parseJsonc(text: string): unknown {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
      continue;
    }
    out += ch;
  }
  try {
    return JSON.parse(out);
  } catch {
    // Trailing comma pass, only when the strict parse already failed.
    return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
  }
}

/** Resolve a command word or path to a full spawnable path, else null.
 *  PATH lookups must return the real file: CreateProcess appends .exe for a
 *  bare name but refuses .cmd/.bat (npx), so the probe needs the full path. */
function resolveExecutable(cmd: string): string | null {
  const looksPath = cmd.includes("/") || cmd.includes("\\") || cmd.startsWith("~");
  if (looksPath) {
    const full = expandHome(cmd);
    return existsSync(full) ? full : null;
  }
  const probe = process.platform === "win32" ? "where" : "which";
  const result = spawnSync(probe, [cmd], { encoding: "utf8", shell: false });
  if (result.status !== 0) return null;
  const lines = String(result.stdout ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return null;
  if (process.platform === "win32") {
    // `where` also matches extensionless Git-Bash scripts (nodejs\npx,
    // flutter\bin\dart) that CreateProcess refuses — prefer a real binary.
    return lines.find((line) => /\.(exe|cmd|bat|com)$/i.test(line)) ?? null;
  }
  return lines[0];
}

/** Version of an installed package copy, read from the nearest package.json
 *  walking up from the script argument (audit: a stale npm hoist — e.g.
 *  runtime@4.6.0 vs catalog 4.7.0 — must surface as a problem, not hide). */
function readInstalledVersion(scriptPath: string, packageBase: string): string {
  try {
    let dir = dirname(resolve(expandHome(scriptPath)));
    for (let depth = 0; depth < 6; depth++) {
      const pkgPath = join(dir, "package.json");
      if (existsSync(pkgPath)) {
        const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { name?: unknown; version?: unknown };
        if (pkg.name === packageBase && typeof pkg.version === "string" && pkg.version.length > 0) {
          return pkg.version;
        }
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    return "";
  }
  return "";
}

/** Pure per-server config problems (exported for tests). */
export function mcpEntryProblems(
  name: string,
  entry: Record<string, unknown>,
  catalogPackages: Map<string, string>,
  env: Record<string, string | undefined>
): { problems: string[]; notes: string[] } {
  const problems: string[] = [];
  const notes: string[] = [];
  if (entry.enabled === false) return { problems, notes };
  // ${VAR} references must resolve in the environment the CLI runs with.
  for (const match of JSON.stringify(entry).matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g)) {
    if (!env[match[1]]) problems.push(`${name}: env ${match[1]} not set`);
  }
  const command = Array.isArray(entry.command) ? (entry.command as unknown[]).map(String) : [];
  if (command.length === 0) {
    // Remote MCP servers (type: remote) are URL-based and legitimately carry
    // no command — validate the URL instead of failing them as broken locals.
    const url = typeof entry.url === "string" ? entry.url : "";
    if (!url) {
      problems.push(`${name}: no command`);
      return { problems, notes };
    }
    // Loopback HTTP never leaves the machine: the shared Playwright server
    // listens on 127.0.0.1 and nothing off-host can reach it. Only a remote
    // host over plain http is an exposure worth failing on.
    const loopback = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/|$)/.test(url);
    if (!/^https:\/\//.test(url) && !loopback) problems.push(`${name}: remote url is not https`);
    else notes.push(`${name}: remote (${new URL(url).host})`);
    return { problems, notes };
  }
  if (!resolveExecutable(command[0])) problems.push(`${name}: executable not found (${command[0]})`);
  // Audit R1: a script argument that does not exist is a dead entry —
  // resolveExecutable only checked the interpreter (node, dart…).
  for (const arg of command.slice(1)) {
    if (arg.startsWith("-") || !/\.(mjs|cjs|js|ts)$/.test(arg)) continue;
    if (!arg.includes("/") && !arg.includes("\\")) continue;
    if (!existsSync(expandHome(arg))) problems.push(`${name}: script not found (${arg})`);
  }
  const configPkg = command.find((arg) => /@\d/.test(arg) && !arg.startsWith("-"));
  const catalogPkg = catalogPackages.get(name);
  if (catalogPkg && configPkg && configPkg !== catalogPkg) {
    problems.push(`${name}: pinned to ${configPkg}, catalog pins ${catalogPkg}`);
  } else if (catalogPkg && !configPkg) {
    // A bare shim can drift from the pinned catalog version — surface, don't fail.
    const catalogBase = catalogPkg.slice(0, catalogPkg.lastIndexOf("@")) || catalogPkg;
    // The config may run the catalog package three ways: npx (resolves the
    // pin itself), a same-named shim, or a direct node path into an installed
    // copy (…/node_modules/@scope/pkg/cli.js) — all three execute the same
    // package, only the first two are version-exposed in the command.
    const runsCatalogPkg = command.some((arg) => {
      const norm = arg.replaceAll("\\", "/");
      return norm.includes(`/${catalogBase}/`) || norm.endsWith(`/${catalogBase}`);
    });
    if (command[0] !== "npx" && command[0] !== catalogBase && !runsCatalogPkg) {
      problems.push(`${name}: runs ${command[0]}, catalog expects ${catalogBase}`);
    } else if (runsCatalogPkg && command[0] !== "npx" && command[0] !== catalogBase) {
      // Audit: read the installed copy's own version — a stale npm hoist
      // (installed 4.6.0 vs catalog 4.7.0) must surface as a problem, not
      // hide behind the note.
      const scriptArg = command.find((arg) => {
        const norm = arg.replaceAll("\\", "/");
        return norm.includes(`/${catalogBase}/`) || norm.endsWith(`/${catalogBase}`);
      });
      const installed = scriptArg ? readInstalledVersion(scriptArg, catalogBase) : "";
      const pinned = catalogPkg.startsWith(`${catalogBase}@`) ? catalogPkg.slice(catalogBase.length + 1) : "";
      if (installed && pinned && installed !== pinned) {
        problems.push(`${name}: installed ${installed}, catalog pins ${pinned}`);
      } else if (installed) {
        notes.push(`${name}: installed copy ${installed} (catalog: ${catalogPkg})`);
      } else {
        notes.push(`${name}: installed copy (catalog: ${catalogPkg})`);
      }
    } else {
      notes.push(`${name}: unpinned (catalog: ${catalogPkg})`);
    }
  }
  if (command[0] === "npx") {
    if (!command.includes("-y")) notes.push(`${name}: npx without -y`);
    const pkg = command.slice(1).find((arg) => !arg.startsWith("-"));
    if (pkg && !/@\d/.test(pkg)) notes.push(`${name}: npx package unpinned (${pkg})`);
  }
  return { problems, notes };
}

/** Kill a probed server and its whole tree (cmd.exe → npx → node). */
function killTree(child: ReturnType<typeof spawn>): void {
  if (child.pid === undefined) {
    child.kill();
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { encoding: "utf8" });
  } else {
    child.kill("SIGTERM");
  }
}

/** One live JSON-RPC `initialize` probe per server. Opt-in via --deep, up to
 *  10 s per server, all servers probed in parallel. Local entries are spawned
 *  with stdin kept OPEN: a stdio server may read stdin asynchronously and exit
 *  cleanly (status 0, no output) if the pipe closes before it starts reading.
 *  Remote entries (type: remote) get one HTTP initialize round-trip instead. */
// The initialize probe gets one fast window (10 s — enough for most servers,
// and for a crash to surface) plus one slow window while the process is still
// alive: some JIT-compiled servers take 6-10 s to boot before the initialize
// reply, so a single 10 s cut-off produced false negatives on a healthy server.
const MCP_INITIAL_TIMEOUT_MS = 10_000;
const MCP_SLOW_START_MS = 30_000;

export function probeMcpServer(entry: Record<string, unknown>): Promise<{ ok: boolean; detail: string }> {
  const command = Array.isArray(entry.command) ? (entry.command as unknown[]).map(String) : [];
  if (command.length === 0) {
    const url = typeof entry.url === "string" ? entry.url : "";
    if (!url) return Promise.resolve({ ok: false, detail: "no command" });
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream"
    };
    for (const [key, value] of Object.entries((entry.headers as Record<string, unknown> | undefined) ?? {})) {
      headers[key] = String(value);
    }
    const started = Date.now();
    return fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "novahiz-doctor", version: "0" } }
      }),
      signal: AbortSignal.timeout(10_000)
    })
      .then((response) =>
        response.ok
          ? { ok: true, detail: `remote initialize ${response.status} (${Date.now() - started} ms)` }
          : { ok: false, detail: `remote initialize HTTP ${response.status}` }
      )
      .catch((error: unknown) => ({ ok: false, detail: `remote: ${(error as Error).message}` }));
  }
  return new Promise((resolve) => {
    const resolved = resolveExecutable(command[0]);
    if (!resolved) {
      resolve({ ok: false, detail: `executable not found (${command[0]})` });
      return;
    }
    const args = command.slice(1);
    const init = `${JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "novahiz-doctor", version: "0" } }
    })}\n`;
    const env = { ...process.env, ...((entry.environment as Record<string, string> | undefined) ?? {}) };
    const started = Date.now();
    // Node refuses to exec .cmd/.bat directly (EINVAL). Go through ComSpec
    // verbatim: the whole `"path" args` line gets one extra quote pair, which
    // `cmd /d /s /c` strips back off. No shell flag — tests/exec.test.ts bans
    // the shell option repo-wide — and no Node re-quoting layer
    // (windowsVerbatimArguments).
    const shellRequired = process.platform === "win32" && /\.(cmd|bat)$/i.test(resolved);
    const quote = (arg: string) => (/\s|"/.test(arg) ? `"${arg.replace(/"/g, '""')}"` : arg);
    const inner = [`"${resolved}"`, ...args.map(quote)].join(" ");
    let child: ReturnType<typeof spawn>;
    try {
      child = shellRequired
        ? spawn(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `"${inner}"`], {
            env,
            stdio: ["pipe", "pipe", "pipe"],
            windowsVerbatimArguments: true
          })
        : spawn(resolved, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      resolve({ ok: false, detail: `spawn failed: ${(error as Error).message}` });
      return;
    }
    let settled = false;
    let buffer = "";
    let errBuffer = "";
    const settle = (ok: boolean, detail: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      killTree(child);
      resolve({ ok, detail });
    };
    const timeoutDetail = (): string => {
      const tail = errBuffer.trim() ? ` — ${errBuffer.trim().slice(0, 160)}` : "";
      return `no initialize response in ${Date.now() - started} ms (timeout)${tail}`;
    };
    const onSlowTick = (): void => {
      if (child.exitCode === null && child.signalCode === null) {
        // Alive but silent: a slow-start server gets one extension instead of
        // a false negative; a crashed process still fails on the first tick.
        timer = setTimeout(() => settle(false, timeoutDetail()), MCP_SLOW_START_MS);
        return;
      }
      settle(false, timeoutDetail());
    };
    let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(onSlowTick, MCP_INITIAL_TIMEOUT_MS);
    child.stdout?.on("data", (chunk) => {
      buffer += String(chunk);
      for (const line of buffer.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) continue;
        try {
          const message = JSON.parse(trimmed) as {
            id?: number;
            result?: { serverInfo?: { name?: string; version?: string } };
            error?: unknown;
          };
          const elapsed = Date.now() - started;
          if (message.result?.serverInfo) {
            const info = message.result.serverInfo;
            settle(true, `${info.name ?? "?"}${info.version ? `@${info.version}` : ""} (${elapsed} ms)`);
            return;
          }
          if (message.id === 1) {
            settle(true, `initialize acknowledged (${elapsed} ms)`);
            return;
          }
          if (message.error) {
            settle(false, `initialize error: ${JSON.stringify(message.error).slice(0, 120)}`);
            return;
          }
        } catch {
          // stdout noise (logs) — keep scanning.
        }
      }
      // Keep memory bounded on chatty servers.
      if (buffer.length > 262_144) buffer = buffer.slice(-65_536);
    });
    child.stderr?.on("data", (chunk) => {
      if (errBuffer.length < 16_384) errBuffer += String(chunk);
    });
    child.on("error", (error) => {
      settle(false, `spawn failed: ${error.message}`);
    });
    child.on("close", (code) => {
      if (settled) return;
      const elapsed = Date.now() - started;
      const tail = errBuffer.trim() ? ` — ${errBuffer.trim().slice(0, 160)}` : "";
      settle(false, `exited (code ${code}) after ${elapsed} ms without responding${tail}`);
    });
    child.stdin?.on("error", () => {
      // Server closed its side first — the close handler reports it.
    });
    child.stdin?.write(init);
    // Intentionally no stdin.end(): keep the pipe open until we have a reply.
  });
}

function referencedSkills(spec: ReturnType<typeof loadSpec>): string[] {
  const ids = new Set<string>();
  for (const category of spec.categories) {
    for (const skill of category.defaultSkills ?? []) ids.add(skill);
    for (const step of category.roadmap?.steps ?? []) {
      for (const skill of step.requireSkills ?? []) ids.add(skill);
    }
  }
  for (const rule of spec.rules) for (const skill of rule.require) ids.add(skill);
  // Skill packs (kind: "skill") are delivery mechanisms, not index entries:
  // their id ("flutter-skills", "expo-skills") never matches a SKILL.md name,
  // so adding it made this check permanently red. Pack skills land in the
  // index individually and are referenced through categories and rules above.
  return [...ids].sort();
}

/** Referenced-skills row. Exported for tests.
 *  `indexSkills` is null when the index is unreadable — the index check already
 *  reports that, so the row stays quiet instead of double-failing.
 *  Only skills the package ships (packageRoot/skills) can make a fresh install
 *  broken. The remaining references, the dart/expo/flutter packs and
 *  impeccable, are optional delivery downloaded on request and are simply not
 *  present on a machine that never asked for them; the gate already degrades
 *  them to "not enforced". Blocking on them turned every healthy fresh install
 *  red (`missing from index: dart-...` right after novahiz-install --yes). */
export function referencedSkillsCheck(
  spec: ReturnType<typeof loadSpec>,
  indexSkills: Set<string> | null,
  packageRootDir: string
): DoctorCheck {
  const referenced = referencedSkills(spec);
  const absent = indexSkills ? referenced.filter((id) => !indexSkills.has(id)) : [];
  const shipped = shippedSkills(packageRootDir);
  const absentShipped = absent.filter((id) => shipped.has(id));
  const absentPack = absent.filter((id) => !shipped.has(id));
  // Only promise the update command when a pack can actually deliver what is
  // missing: see packDelivery below.
  const { exact, prefixes } = packDelivery(spec);
  const deliverable = (id: string): boolean => exact.has(id) || prefixes.some((p) => id.startsWith(p));
  const undeliverable = absentPack.filter((id) => !deliverable(id));
  const present = referenced.length - absent.length;
  let detail: string;
  if (absent.length === 0) detail = `${present} present`;
  else if (absentShipped.length > 0) detail = `missing from index: ${absent.join(", ")}`;
  else {
    detail = `${present} present, ${absentPack.length} pack skills not installed`;
    // A skill the catalog references but no pack ships can never be installed —
    // say so instead of sending the reader after a command that returns nothing.
    detail +=
      undeliverable.length > 0
        ? `; ${undeliverable.join(", ")} referenced by no pack (deps cannot install them)`
        : " (run /novahiz-skills-update, or novahiz deps --install)";
  }
  return {
    id: "referenced",
    label: "Referenced skills",
    ok: absentShipped.length === 0,
    detail,
    blocking: absentShipped.length > 0
  };
}

/** Skills a provider pack could really install, read off each pack's `install`
 *  argv: an explicit `--skill a b c` names them, and `--skill *` delivers the
 *  whole repo, whose ids start with the repo's leading segment with any hyphen
 *  suffix dropped (`flutter/skills` -> `flutter-`, `dart-lang/skills` ->
 *  `dart-`). Measured 2026-10-15 on the 0.9.5 install: the 7 skills doctor
 *  reported as "pack skills not installed" were `eas-*`, referenced as
 *  `defaultSkills` by `test` and `devops` while the expo pack deliberately
 *  excludes them, so "run /novahiz-skills-update, or novahiz deps --install"
 *  could not have installed a single one. Advice no command can honour is a
 *  defect. Those references are gone from the catalog; the guard stays, since
 *  the same situation reappears whenever a pack is disabled or its `--skill`
 *  list stops naming an id the catalog still asks for. */
function packDelivery(spec: ReturnType<typeof loadSpec>): { exact: Set<string>; prefixes: string[] } {
  const exact = new Set<string>();
  const prefixes: string[] = [];
  const disabled = new Set(spec.config.providers.disabled);
  for (const provider of spec.providers) {
    if (disabled.has(provider.id)) continue;
    const argv = provider.install;
    if (!Array.isArray(argv) || argv.length === 0) continue;
    const at = argv.indexOf("--skill");
    if (at === -1) continue;
    const args = argv.slice(at + 1).filter((arg) => !arg.startsWith("-"));
    if (args.length === 0) continue;
    if (args.includes("*")) {
      const repo = String(argv.find((arg) => arg.includes("/")) ?? "");
      const head = repo.split("/")[0].split("-")[0];
      if (head.length > 0) prefixes.push(`${head}-`);
    }
    for (const id of args) if (id !== "*") exact.add(id);
  }
  return { exact, prefixes };
}

/** Skill ids shipped by the package. Skills are grouped by scope
 *  (`technologies/`, `hosts/`, `migration/`), so the walk must be recursive. */
function shippedSkills(packageRootDir: string): Set<string> {
  const shipped = new Set<string>();
  const shippedDir = join(packageRootDir, "skills");
  if (existsSync(shippedDir)) {
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const chemin = join(dir, entry.name);
        if (existsSync(join(chemin, "SKILL.md"))) shipped.add(entry.name);
        else walk(chemin);
      }
    };
    walk(shippedDir);
  }
  return shipped;
}

/** Referenced skill ids nothing in the system can supply: the package ships
 *  none of them and no enabled pack can install them. Exported so the catalog
 *  is held to this invariant in tests, since the row above reports it without
 *  blocking and therefore never failed on it. */
export function undeliverableReferences(
  spec: ReturnType<typeof loadSpec>,
  packageRootDir: string
): string[] {
  const shipped = shippedSkills(packageRootDir);
  const { exact, prefixes } = packDelivery(spec);
  return referencedSkills(spec).filter(
    (id) => !shipped.has(id) && !exact.has(id) && !prefixes.some((prefix) => id.startsWith(prefix))
  );
}

/** Impeccable design-context checks: PRODUCT.md and DESIGN.md resolution
 *  (root -> .agents/context -> docs/). Rows appear only when the impeccable
 *  skill is installed (opt-in) and are never blocking: a missing record is a
 *  command to run
 *  (`/impeccable init`, `/impeccable document`), not an anomaly.
 *  Scope: PRODUCT.md and DESIGN.md describe the directory the user designs in,
 *  so the rows only mean something in a project. The novahiz home is where this
 *  check runs from, not the product it inspects. Pass `home` to skip the rows
 *  there - resolving them against home produced two permanent rows that no
 *  command could ever close (observed on the 2026-10-14 doctor run at home
 *  root). Exported for tests. */
export function impeccableChecks(
  cwd: string,
  installed: boolean,
  options: { home?: string } = {}
): DoctorCheck[] {
  if (!installed) return [];
  if (options.home && resolve(cwd) === resolve(options.home)) return [];
  const rel = (path: string): string => relative(cwd, path).split("\\").join("/");
  const product = findContextFile(cwd, "PRODUCT.md");
  const design = findContextFile(cwd, "DESIGN.md");
  return [
    {
      id: "impeccable-context",
      label: "Impeccable product context",
      ok: product !== null,
      detail: product ? `${rel(product)} present` : "no PRODUCT.md - run /impeccable init to capture audience, goals and constraints",
      blocking: false
    },
    {
      id: "impeccable-design",
      label: "Impeccable design record",
      ok: design !== null,
      detail: design ? `${rel(design)} present` : "no DESIGN.md - run /impeccable document to record an existing visual system",
      blocking: false
    }
  ];
}

export async function commandDoctor(parsed: Parsed): Promise<void> {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const checks: DoctorCheck[] = [];

  // P0.1: --force-readonly signale que le gate a été contourné pour ce diagnostic
  // de secours. Il est enregistré mais n'altère pas le déroulement des checks.
  const forceReadonly = flagOn(parsed, "force-readonly");

  const parts = process.versions.node.split(".").map((value) => Number(value));
  const nodeOk = parts[0] > 22 || (parts[0] === 22 && parts[1] >= 18);
  checks.push({ id: "node", label: "Node 22.18+", ok: nodeOk, detail: `v${process.versions.node}`, blocking: true });
  checks.push({ id: "npx", label: "npx available", ok: hasCommand("npx"), detail: "required by MCP providers", blocking: true });

  const index = loadInstalledSkills(spec);
  checks.push({
    id: "index",
    label: "Skills index",
    ok: index.available,
    detail: index.available ? `${index.skills.size} skills` : "build/installed-skills.json unreadable, run novahiz sync",
    blocking: true
  });

  checks.push(referencedSkillsCheck(spec, index.available ? index.skills : null, packageRoot() ?? root));

  // Cohérence session/index : le registre disait « aucune anomalie » alors que
  // la base ne contenait plus que 4 skills pour une session qui en avait chargé
  // quinze (TTL calculé sur la classification, pas sur l'activité). On mesure
  // ce que la base retient vraiment et on signale les skills enregistrées qui
  // ne sont plus dans l'index — un `sync` les a retirées ou renommées.
  try {
    const db = openDb(dbPathFor(root, spec));
    try {
      const sessions = db.prepare("SELECT id, updated_at FROM sessions").all() as { id: string; updated_at: string }[];
      const rows = db
        .prepare("SELECT session_id, skill, invoked_at FROM skill_invocations ORDER BY invoked_at DESC")
        .all() as { session_id: string; skill: string; invoked_at: string }[];
      const bySession = new Map<string, string[]>();
      for (const row of rows) {
        const list = bySession.get(row.session_id) ?? [];
        list.push(row.skill);
        bySession.set(row.session_id, list);
      }
      const unknown = index.available
        ? [...new Set(rows.map((row) => row.skill))].filter((skill) => !index.skills.has(skill))
        : [];
      checks.push({
        id: "sessions",
        label: "Session/skills coherence",
        ok: unknown.length === 0,
        detail:
          sessions.length === 0
            ? "no session recorded yet"
            : `${sessions.length} session(s), ${rows.length} skill(s) recorded` +
              (unknown.length > 0 ? ` — recorded but absent from index: ${unknown.join(", ")}; run novahiz sync` : ""),
        blocking: false
      });
    } finally {
      db.close();
    }
  } catch (error) {
    checks.push({
      id: "sessions",
      label: "Session/skills coherence",
      ok: false,
      detail: `ledger unreadable: ${String(error).slice(0, 120)}`,
      blocking: false
    });
  }

  // SKILL_CLI is intentionally empty: novahiz-web-extract replaced the external
  // defuddle CLI on the research roadmap (see MEMORY.md). Keep the check so a
  // future external dependency is wired here again.
  const referenced = referencedSkills(spec);
  const cliEntries = Object.entries(SKILL_CLI);
  const missingCli = cliEntries
    .filter(([skill]) => referenced.includes(skill) && !hasCommand(skill))
    .map(([, cli]) => cli);
  checks.push({
    id: "cli",
    label: "Required external CLI",
    ok: missingCli.length === 0,
    detail:
      missingCli.length > 0
        ? `not found: ${missingCli.join(", ")}`
        : cliEntries.length === 0
          ? "none required (web-extract replaced defuddle)"
          : "all present",
    blocking: missingCli.length > 0
  });

  // git backs the official skills CLI behind every providers.json kind:skill
  // entry (dart, flutter, expo, impeccable). Without git those installs fail
  // silently on a fresh setup, leaving the pack skills missing with no
  // explanation - surface the root cause here as a non-blocking warning.
  const hasGit = hasCommand("git");
  checks.push({
    id: "git",
    label: "git (skill packs)",
    ok: hasGit,
    detail: hasGit
      ? "present - provider skill packs (dart, flutter, expo, impeccable) installable"
      : "missing - provider skill packs cannot install; run: winget install Git.Git (or install git, then rerun /novahiz-skills-update)",
    blocking: false
  });

  // Two probes, one per live enforcement layer, both deterministic against the
  // current ruleset (the old single probe fed README.md with empty categories,
  // which matches no rule since the prose content rules were removed):
  // - path probe: R13/R14 match a style file through pathGlobs — but since
  //   minChange:200 (audit 2026-09-25) those rules only apply to a real
  //   change, so the probe carries a CSS payload over the threshold. An empty
  //   payload is a trivial touch and is now correctly not gated.
  // - category probe: the code roadmap requires plan/clarify/implement/converge;
  //   tier is set explicitly because probe text is file content, not a prompt,
  //   and determineTier would call it trivial and skip those skills. R8 joins
  //   it on README.md (docs tree covered since the same audit).
  // - trivial probe: the sub-threshold touch must stay allowed — that is the
  //   contract minChange:200 introduced.
  const probeInput = {
    tool: "edit",
    content: "",
    categories: [] as string[],
    loadedSkills: [] as string[],
    installedSkills: index.skills,
    installedIndexAvailable: index.available,
    spec
  };
  const cssPayload =
    ".hero { color: #0a0a0a; background: linear-gradient(135deg, #1b1b1f, #2b2b31); " +
    "padding: 48px 32px; border-radius: 16px; display: grid; gap: 24px; } " +
    ".hero__cta { font-weight: 600; } .hero__cta:hover { opacity: .85; transform: translateY(-1px); }";
  const pathProbe = evaluateGate({ ...probeInput, filePath: "src/hero.css", content: cssPayload });
  const classProbe = evaluateGate({
    ...probeInput,
    filePath: "README.md",
    categories: ["code"],
    tier: "full"
  });
  const trivialProbe = evaluateGate({ ...probeInput, filePath: "src/hero.css", content: ".x{color:#000}" });
  const blocked = (r: typeof pathProbe) => r.allow === false && r.missingSkills.length > 0;
  // R41–R43 imposent les outils de qualité même sur une micro-édition : ce
  // blocage est voulu. Le probe « trivial » ne doit rester ouvert que vis-à-vis
  // des règles de code/design, pas de la politique de qualité.
  const qualitySkills = new Set(["novahiz-format", "novahiz-code-quality"]);
  const blockedByNonQuality = (r: typeof pathProbe) =>
    r.allow === false && r.missingSkills.some((skill) => !qualitySkills.has(skill));
  const gateOk =
    spec.rules.length === 0 ||
    (blocked(pathProbe) && blocked(classProbe) && !blockedByNonQuality(trivialProbe));
  const probeSkills = [...new Set([...pathProbe.missingSkills, ...classProbe.missingSkills])];
  checks.push({
    id: "gate",
    label: "Operational gate",
    ok: gateOk,
    detail: gateOk ? `blocks a write without a loaded skill (${probeSkills.join(", ")})` : "did not block a write without a loaded skill",
    blocking: true
  });

  // P0.1: statut du contournement --force-readonly
  checks.push({
    id: "gate-bypass",
    label: "Gate bypass (--force-readonly)",
    ok: true,
    detail: forceReadonly
      ? "activé : novahiz doctor --force-readonly contourne le gate pour diagnostic de secours"
      : "inactif : le gate s'applique normalement",
    blocking: false
  });

  const dbFile = dbPathFor(root, spec);
  let dbOk = false;
  let dbDetail = "missing";
  try {
    const size = statSync(dbFile).size;
    const db = openDb(dbFile);
    db.prepare("SELECT COUNT(*) AS n FROM enforcement_log").get();
    db.close();
    dbOk = true;
    dbDetail = ui.bytes(size);
  } catch (error) {
    dbDetail = `unreadable: ${(error as Error).message}`;
  }
  checks.push({ id: "db", label: "Registry database", ok: dbOk, detail: dbDetail, blocking: false });

  // Informational only: openDb migrates on open, so the stored version always
  // matches by the time this reads it. The value is read so a future migration
  // has something to branch on, and so a database from an older build shows up.
  let schemaDetail = "database unreadable";
  let schemaOk = false;
  try {
    const db = openDb(dbFile);
    const row = db.prepare("PRAGMA user_version").get() as { user_version?: number } | undefined;
    const version = Number(row?.user_version ?? 0);
    db.close();
    schemaDetail = `version ${version} (expected ${SCHEMA_VERSION})`;
    schemaOk = version === SCHEMA_VERSION;
  } catch (error) {
    schemaDetail = `unreadable: ${(error as Error).message}`;
  }
  checks.push({ id: "schema", label: "Schema version", ok: schemaOk, detail: schemaDetail, blocking: false });

  // Phase 0 of auto-improvement: the safety net must be measurable before
  // anything is allowed to change on its own. These three rows answer "can we
  // go back?" without trusting a single file on disk.
  // Files listed in install/retired.json were removed on purpose by
  // `install --clean`: their absence is not drift from the safety net.
  let retiredPaths: string[] = [];
  try {
    const retired = JSON.parse(readFileSync(join(root, "install", "retired.json"), "utf8"));
    if (Array.isArray(retired?.files)) {
      retiredPaths = retired.files
        .map((entry: { path?: unknown }) => (typeof entry?.path === "string" ? entry.path : ""))
        .filter(Boolean);
    }
  } catch {
    retiredPaths = [];
  }
  checks.push(manifestHealth(root, retiredPaths), backupHealth(root), evolutionHealth(root));

  const adapterSource = join(root, "adapters", "opencode", "novahiz-plugin.ts");
  const opencodeDir =
    process.env.OPENCODE_CONFIG_DIR && process.env.OPENCODE_CONFIG_DIR.length > 0
      ? process.env.OPENCODE_CONFIG_DIR
      : join(homedir(), ".config", "opencode");
  const adapterInstalled = join(opencodeDir, "plugins", "novahiz-plugin.ts");
  let adapterOk = true;
  let adapterDetail = "no installed copy";
  if (existsSync(adapterSource) && existsSync(adapterInstalled)) {
    adapterOk = readFileSync(adapterSource, "utf8") === readFileSync(adapterInstalled, "utf8");
    adapterDetail = adapterOk ? "plugin harness copy up to date" : "plugin harness copy outdated, rerun installer then restart opencode";
  }
  checks.push({ id: "adapter", label: "Plugin harness copy", ok: adapterOk, detail: adapterDetail, blocking: false });

  const memoryModule = join(root, "src", "memory.ts");
  const memoryOk = existsSync(memoryModule) && DEFAULT_LIMIT_CHARS === 16000 && DEFAULT_LIMIT_LINES === 400;
  checks.push({
    id: "memory",
    label: "Memory module",
    ok: memoryOk,
    detail: memoryOk
      ? `${MEMORY_DIR}/ slots ${DEFAULT_LIMIT_CHARS} chars / ${DEFAULT_LIMIT_LINES} lines`
      : "src/memory.ts missing or limits changed",
    blocking: false
  });

  const mcpEntry = join(root, "mcp", "novahiz-tools", "index.mjs");
  let memoryToolsOk = false;
  let memoryToolsDetail = "mcp entry missing";
  if (existsSync(mcpEntry)) {
    const source = readFileSync(mcpEntry, "utf8");
    const tools = ["memory_write", "memory_update", "memory_archive", "memory_list", "memory_get", "memory_search", "memory_init", "memory_rebuild"];
    const missing = tools.filter((name) => !source.includes(`"${name}"`));
    memoryToolsOk = missing.length === 0;
    memoryToolsDetail = memoryToolsOk ? "8 memory_* tools registered" : `missing: ${missing.join(", ")}`;
  }
  checks.push({ id: "memory-tools", label: "MCP memory tools", ok: memoryToolsOk, detail: memoryToolsDetail, blocking: false });

  // Le gate est un serveur MCP dedie depuis son extraction (novahiz-gate) :
  // statiquement, l'outil y doit etre enregistre.
  const gateServer = join(root, "mcp", "novahiz-gate", "index.mjs");
  const gateSourceOk =
    existsSync(gateServer) && readFileSync(gateServer, "utf8").includes('"novahiz_gate"');
  checks.push({
    id: "mcp-gate",
    label: "MCP gate server",
    ok: gateSourceOk,
    detail: gateSourceOk
      ? "mcp/novahiz-gate/index.mjs exposes novahiz_gate"
      : "mcp/novahiz-gate/index.mjs missing or novahiz_gate not registered",
    blocking: false
  });

  // Skill Inspector : le binaire (installe par uv) et son entree MCP. Advisory :
  // sans lui, le scan d'une skill tierce reste manuel, le reste de Novahiz tient.
  {
    const shim = skillspectorShim();
    const binPresent = existsSync(shim);
    let version = "";
    if (binPresent) {
      const probe = spawnSync(shim, ["--version"], { encoding: "utf8", timeout: 15_000, windowsHide: true });
      version = (probe.stdout || probe.stderr || "").trim().split(/\r?\n/)[0] ?? "";
    }
    const skillspectorConfigPath = join(opencodeDir, "opencode.jsonc");
    const mcpRegistered = existsSync(skillspectorConfigPath)
      ? (parseJsonc(readFileSync(skillspectorConfigPath, "utf8")) as { mcp?: Record<string, unknown> }).mcp?.skillspector !== undefined
      : false;
    checks.push({
      id: "skillspector",
      label: "Skill inspector",
      ok: binPresent && mcpRegistered,
      detail: !binPresent
        ? "skillspector absent: novahiz deps --install l'installe"
        : !mcpRegistered
          ? `${version || shim} present, mcp.skillspector absent de opencode.jsonc: relance l'installateur`
          : `${version || shim}, serveur MCP enregistre`,
      blocking: false
    });
  }

  // Outils media du studio video : detection seulement. L'installation est faite
  // par `novahiz deps --install` (winget/brew automatiques, sudo affiche).
  {
    const media = toolchainStatus().filter((tool) => tool.id === "ffmpeg" || tool.id === "yt-dlp");
    const missing = media.filter((tool) => !tool.ok).map((tool) => tool.id);
    checks.push({
      id: "media-tools",
      label: "Media tools",
      ok: missing.length === 0,
      detail:
        missing.length === 0
          ? media.map((tool) => `${tool.id} ${tool.detail}`.trim()).join(", ")
          : `${missing.join(", ")} absent: novahiz deps --install (ou relance l'installateur)`,
      blocking: false
    });
  }

  const agentSource = join(root, "adapters", "opencode", "agent", "novahiz.md");
  const agentInstalled = join(opencodeDir, "agent", "novahiz.md");
  let agentOk = true;
  let agentDetail = "no installed copy";
  if (existsSync(agentSource) && existsSync(agentInstalled)) {
    const installed = readFileSync(agentInstalled, "utf8");
    const inSync = installed === readFileSync(agentSource, "utf8");
    const grantsQuestion = grantsQuestionIn(installed);
    agentOk = inSync && grantsQuestion;
    agentDetail = !inSync
      ? "agent harness copy outdated, rerun installer then restart opencode"
      : grantsQuestion
        ? "agent harness copy up to date, question allowed"
        : "agent harness copy does not allow question: pipeline cannot query";
  }
  checks.push({ id: "agent", label: "Agent harness copy", ok: agentOk, detail: agentDetail, blocking: false });

  // Impeccable rows appear only when the skill is installed (opt-in) and only
  // reflect this project's context files.
  checks.push(
    ...impeccableChecks(process.cwd(), index.available && index.skills.has("impeccable"), { home: root })
  );

  const opencodeConfigPath = join(opencodeDir, "opencode.jsonc");
  const catalogPackages = new Map<string, string>();
  for (const provider of spec.providers) {
    if (provider.kind !== "mcp" || !provider.command) continue;
    const pkg = provider.command.find((arg) => /@\d/.test(arg) && !arg.startsWith("-"));
    if (pkg) catalogPackages.set(provider.id, pkg);
  }
  const disabledProviders = spec.config.providers?.disabled ?? [];
  let mcpEntries: Array<{ name: string; entry: Record<string, unknown> }> = [];
  const mcpProblems: string[] = [];
  const mcpNotes: string[] = [];
  if (!existsSync(opencodeConfigPath)) {
    mcpNotes.push(`no ${opencodeConfigPath}`);
  } else {
    try {
      const document = parseJsonc(readFileSync(opencodeConfigPath, "utf8")) as {
        mcp?: Record<string, unknown>;
        mcpServers?: Record<string, unknown>;
      };
      const servers = document.mcp ?? document.mcpServers ?? {};
      mcpEntries = Object.entries(servers).map(([name, entry]) => ({ name, entry: (entry ?? {}) as Record<string, unknown> }));
      for (const { name, entry } of mcpEntries) {
        const result = mcpEntryProblems(name, entry, catalogPackages, process.env);
        mcpProblems.push(...result.problems);
        mcpNotes.push(...result.notes);
      }
      const configured = new Set(mcpEntries.map(({ name }) => name));
      for (const provider of spec.providers) {
        if (provider.kind !== "mcp" || disabledProviders.includes(provider.id) || configured.has(provider.id)) continue;
        mcpNotes.push(`${provider.id}: not in opencode.jsonc (registered by the plugin at startup)`);
      }
      // Only while the provider still exists: the security MCP was removed
      // from catalog/providers.json, and the warning must not resurrect as a
      // phantom anomaly if providers.disabled is ever cleaned up.
      const securityConfigured = spec.providers.some((provider) => provider.id === "security");
      if (securityConfigured && !disabledProviders.includes("security") && !process.env.SECURITY_MCP_SHARED_SECRET) {
        mcpProblems.push("security: SECURITY_MCP_SHARED_SECRET not set — security-mcp runs unauthenticated");
      }
    } catch (error) {
      mcpProblems.push(`opencode.jsonc unreadable: ${(error as Error).message}`);
    }
  }
  checks.push({
    id: "mcp-config",
    label: "MCP config",
    ok: mcpProblems.length === 0,
    detail:
      mcpProblems.length > 0
        ? mcpProblems.join("; ")
        : mcpEntries.length === 0
          ? "no server entries"
          : `${mcpEntries.length} servers${mcpNotes.length > 0 ? ` — ${mcpNotes.join("; ")}` : ""}`,
    blocking: false
  });

  /*
   * NX-37 : la politique du navigateur, vérifiée sur la commande réellement
   * configurée. Le 2026-10-31, `--browser=msedge` était là mais le profil
   * manquait : onze dossiers de profil, donc onze états de connexion.
   */
  const entreePlaywright = mcpEntries.find(({ name }) => name === "playwright")?.entry as
    | { command?: unknown; url?: unknown }
    | undefined;
  const commandePlaywright = Array.isArray(entreePlaywright?.command)
    ? (entreePlaywright.command as string[])
    : null;
  /*
   * Topologie distante (2026-11-05) : le serveur Playwright partagé ne tourne
   * qu'une fois (Edge + un seul profil) et les clients s'y connectent en HTTP
   * sur la loopback. Une telle entrée ne porte pas de `command`, donc la
   * politique n'est pas lisible dans la configuration — la chercher là ferait
   * échouer un montage sain. Les entrées locales restent vérifiées au strict.
   */
  const urlPlaywright = typeof entreePlaywright?.url === "string" ? entreePlaywright.url : "";
  const remoteLoopback =
    commandePlaywright === null &&
    /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/|$)/.test(urlPlaywright);
  const problemesNavigateur = remoteLoopback
    ? []
    : verifierPolitiquePlaywright(commandePlaywright, process.platform);
  const dossierProfils = join(process.env.LOCALAPPDATA ?? homedir(), "ms-playwright-mcp");
  let profilsHistoriques = 0;
  try {
    profilsHistoriques = existsSync(dossierProfils)
      ? readdirSync(dossierProfils).filter((nom) => nom.startsWith("mcp-")).length
      : 0;
  } catch {
    profilsHistoriques = 0;
  }
  const noteProfils =
    profilsHistoriques > 1
      ? ` — ${profilsHistoriques} profils historiques dans ${dossierProfils} (aucun supprimé)`
      : "";
  checks.push({
    id: "playwright-policy",
    label: "Browser policy",
    ok: problemesNavigateur.length === 0,
    detail:
      problemesNavigateur.length > 0
        ? problemesNavigateur.join("; ")
        : remoteLoopback
          ? `serveur partagé sur ${new URL(urlPlaywright).host} — flags (navigateur, profil) portés par le lanceur, pas par opencode.jsonc${noteProfils}`
          : `Navigateur conforme (${process.platform === "win32" ? "msedge" : "msedge/webkit/firefox"}) et profil explicite${noteProfils}`,
    blocking: false
  });

  /*
   * agent-desktop : le mode est vérifié sur la commande réellement configurée.
   * En headless, les actions physiques (menu Démarrer, frappe, clic) sont
   * refusées ; un parcours demandé par l'utilisateur casse au milieu.
   */
  const entreeAgentDesktop = mcpEntries.find(({ name }) => name === "agent-desktop");
  const entreeAgentLegacy = mcpEntries.find(({ name }) => name === "agent");
  const entreeAgent = (entreeAgentDesktop ?? entreeAgentLegacy)?.entry as
    | { command?: unknown }
    | undefined;
  const legacy = Boolean(entreeAgentLegacy) && !entreeAgentDesktop;
  const commandeAgent = commandeAgentDesktop(entreeAgent?.command);
  const problemesAgent = entreeAgent
    ? verifierPolitiqueAgentDesktop(commandeAgent)
    : [];
  checks.push({
    id: "agent-desktop-policy",
    label: "Desktop agent policy",
    ok: !entreeAgent || (problemesAgent.length === 0 && !legacy),
    detail:
      !entreeAgent
        ? "serveur agent-desktop absent de la configuration (binaire natif non installé) — rien à vérifier"
        : problemesAgent.length > 0
          ? `${problemesAgent.join("; ")}${legacy ? " ; entrée encore nommée mcp.agent, lancer novahiz upgrade" : ""}`
          : legacy
            ? "mode headed actif, mais l'entrée s'appelle encore mcp.agent : lancer novahiz upgrade pour la migrer"
            : `mode headed actif (${commandeAgent?.includes("--headed") ? "--headed" : "?"})`,
    blocking: false
  });

  // Live probe: explicit opt-in, because npx cold caches can exceed the 10 s
  // per-server budget (a still-alive slow server gets one 30 s extension) and
  // a false negative would be worse than no probe.
  if (flagOn(parsed, "deep")) {
    const targets = mcpEntries.filter(({ entry }) => entry.enabled !== false);
    const results = await Promise.all(
      targets.map(async ({ name, entry }) => ({ name, probe: await probeMcpServer(entry) }))
    );
    const probes: string[] = [];
    const probeFailures: string[] = [];
    for (const { name, probe } of results) {
      (probe.ok ? probes : probeFailures).push(`${name}: ${probe.detail}`);
    }
    checks.push({
      id: "mcp-probe",
      label: "MCP live probe",
      ok: probeFailures.length === 0 && probes.length > 0,
      detail:
        probeFailures.length > 0
          ? probeFailures.join("; ")
          : probes.length > 0
            ? probes.join(", ")
            : "no enabled servers to probe",
      blocking: false
    });
    // S5: meme opt-in --deep, cycle memoire reel sur racine temporaire.
    checks.push(memoryLifecycleProbe());

    // Probe directe du scheduler local (mcp/clepsydre) : comme novahiz-docs,
    // il doit repondre au docteur quel que soit l'etat d'opencode.jsonc.
    const clepsydreServer = join(root, "mcp", "clepsydre", "index.mjs");
    const clepsydreProbe = existsSync(clepsydreServer)
      ? await probeMcpServer({ command: [process.execPath, clepsydreServer] })
      : { ok: false, detail: "mcp/clepsydre/index.mjs missing" };
    checks.push({
      id: "mcp-clepsydre-probe",
      label: "MCP novahiz-scheduler probe",
      ok: clepsydreProbe.ok,
      detail: clepsydreProbe.detail,
      blocking: false
    });

    // Etat des taches planifiees : un echec silencieux doit apparaitre au
    // docteur, pas seulement dans l'historique du scheduler.
    const clepsydreState = loadTasks(clepsydreHome());
    const failedTasks = clepsydreState.tasks.filter(
      (task) => task.enabled && task.lastStatus === "failed"
    );
    checks.push({
      id: "clepsydre-failed-tasks",
      label: "Taches planifiees en echec",
      ok: failedTasks.length === 0 && !clepsydreState.warning,
      detail: clepsydreState.warning
        ? clepsydreState.warning
        : failedTasks.length > 0
          ? `${failedTasks.map((task) => `${task.name} (${task.id})`).join("; ")} — voir clepsydre_get_task_results`
          : `${clepsydreState.tasks.filter((task) => task.enabled).length} tache(s) active(s), aucune en echec`,
      blocking: false
    });

    // S5: probe live du serveur novahiz-docs, teste directement chez lui —
    // son entree n'arrive dans opencode.jsonc qu'au swap final (S6), sur
    // accord explicite ; le serveur lui-meme doit desormais repondre au docteur.
    const docsServer = join(root, "mcp", "novahiz-docs", "index.mjs");
    const docsProbe = existsSync(docsServer)
      ? await probeMcpServer({ command: [process.execPath, docsServer] })
      : { ok: false, detail: "mcp/novahiz-docs/index.mjs missing" };
    checks.push({
      id: "mcp-docs-probe",
      label: "MCP novahiz-docs probe",
      ok: docsProbe.ok,
      detail: docsProbe.detail,
      blocking: false
    });

    // Probe live du serveur gate dedie (extraction depuis novahiz-tools) :
    // il doit repondre au docteur comme les autres serveurs locaux.
    const gateProbe = existsSync(gateServer)
      ? await probeMcpServer({ command: [process.execPath, gateServer] })
      : { ok: false, detail: "mcp/novahiz-gate/index.mjs missing" };
    checks.push({
      id: "mcp-gate-probe",
      label: "MCP novahiz-gate probe",
      ok: gateProbe.ok,
      detail: gateProbe.detail,
      blocking: false
    });
  }

  const failing = checks.filter((check) => !check.ok);
  const blocking = failing.filter((check) => check.blocking);
  const value = {
    home: root,
    node: process.versions.node,
    platform: process.platform,
    forceReadonly,
    checks,
    failing: failing.map((check) => check.id),
    blocking: blocking.map((check) => check.id)
  };

  emit(parsed, value, () =>
    [
      ui.heading("Novahiz doctor"),
      ui.kv([
        ["Maison", root],
        ["Plateforme", process.platform]
      ]),
      "",
      ui.table(
        ["check", "status", "detail"],
        checks.map((check) => [check.label, check.ok ? ui.status(true) : ui.status(false), check.detail])
      ),
      "",
      blocking.length > 0
        ? ui.style("red", `${blocking.length} blocking anomaly/anomalies: ${blocking.map((check) => check.id).join(", ")}`)
        : ui.style("green", "No blocking anomaly.")
    ].join("\n")
  );

  if (blocking.length > 0) process.exitCode = 1;
}


