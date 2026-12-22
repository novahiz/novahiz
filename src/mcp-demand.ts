// MCP demand (2026-12-21): which MCP servers a task actually needs.
//
// An MCP server costs its whole tool surface on every request, so a server
// that is useful once a week should not be paid on every prompt. A provider
// declares `demand` in catalog/providers.json; this module turns the task
// signals into a demand set and a plan (enable / disable / keep) against the
// current project state, and owns the project config toggles the studio tools
// call.
//
// The computation is deterministic and pure, like the gate: same inputs, same
// answer, and every reason names the signal that fired. No model decides.
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { matchesGlob } from "node:path";
import { dirname, join, resolve } from "node:path";

import type { Provider, Spec } from "./spec.ts";

export type McpDemandInput = {
  prompt?: string;
  files?: string[];
  categories?: string[];
  requiredSkills?: string[];
  // Servers whose tools were already called in this session: sticky until the
  // task that used them closes.
  usedServers?: string[];
};

export type McpDemandEntry = {
  server: string;
  capability: string;
  reasons: string[];
};

export type McpDemandPlan = {
  required: McpDemandEntry[];
  enable: string[];
  disable: string[];
  keep: string[];
};

// Accent-folded lowercase text, so "vidéo" matches "video" and case never
// matters.
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function keywordMatches(prompt: string, keyword: string): boolean {
  const folded = foldText(keyword).trim();
  if (folded.length === 0) return false;
  const escaped = folded.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(prompt);
}

// Normalises a Windows or POSIX path for glob matching.
function asGlobPath(file: string): string {
  return file.replace(/\\/g, "/");
}

export function demandProviders(spec: Spec): Provider[] {
  return spec.providers.filter((provider) => provider.kind === "mcp" && provider.demand);
}

// Servers that stay connected whatever the task: no demand metadata, or an
// explicit `scope: "always"`.
export function alwaysOnProviders(spec: Spec): Provider[] {
  return spec.providers.filter(
    (provider) => provider.kind === "mcp" && (!provider.demand || provider.demand.scope === "always")
  );
}

export function demandFor(spec: Spec, input: McpDemandInput): McpDemandEntry[] {
  const prompt = foldText(input.prompt ?? "");
  const files = (input.files ?? []).map(asGlobPath);
  const categories = new Set(input.categories ?? []);
  const skills = new Set(input.requiredSkills ?? []);
  const used = new Set(input.usedServers ?? []);
  const entries: McpDemandEntry[] = [];
  for (const provider of demandProviders(spec)) {
    const demand = provider.demand;
    if (!demand || demand.scope !== "project") continue;
    const reasons: string[] = [];
    for (const skill of demand.skills ?? []) {
      if (skills.has(skill)) reasons.push(`skill ${skill}`);
    }
    for (const category of demand.categories ?? []) {
      if (categories.has(category)) reasons.push(`category ${category}`);
    }
    for (const pattern of demand.paths ?? []) {
      const hit = files.find((file) => matchesGlob(file, pattern));
      if (hit) reasons.push(`path ${hit}`);
    }
    for (const keyword of demand.keywords ?? []) {
      if (keywordMatches(prompt, keyword)) reasons.push(`keyword ${keyword}`);
    }
    if (used.has(provider.id)) reasons.push("used in session");
    if (reasons.length > 0) entries.push({ server: provider.id, capability: demand.capability, reasons });
  }
  return entries;
}

// Compares the demand with the current project state. `current` maps a server
// id to its declared `enabled` value (undefined when the project says nothing).
// `holds` are the unexpired enables recorded by any session: a server another
// session still holds is never put in `disable`, even when this task does not
// need it.
export function planMcpDemand(
  spec: Spec,
  input: McpDemandInput,
  current: Record<string, boolean | undefined> = {},
  holds: string[] = []
): McpDemandPlan {
  const required = demandFor(spec, input);
  const requiredServers = new Set(required.map((entry) => entry.server));
  const heldServers = new Set(holds);
  const enable: string[] = [];
  const disable: string[] = [];
  const keep: string[] = [];
  for (const provider of demandProviders(spec)) {
    const demand = provider.demand;
    if (!demand || demand.scope !== "project") continue;
    const wanted = requiredServers.has(provider.id) || demand.defaultEnabled === true;
    const now = current[provider.id];
    if (wanted && now === false) enable.push(provider.id);
    else if (!wanted && now === true && !heldServers.has(provider.id)) disable.push(provider.id);
    else keep.push(provider.id);
  }
  return { required, enable, disable, keep };
}

// --- project config and the shared demand ledger ---------------------------
//
// Several OpenCode sessions can work on the same project at once. They share
// one opencode.json(c), so a toggle is a read-modify-write under a lock, and a
// server is only switched off when no other session still holds it: each
// enable writes a record with its session and an expiry into
// <projectRoot>/.novahiz/mcp-demand.jsonl, and a disable checks the live
// holds first. A commented config is never rewritten (comments would be
// lost): the call fails and says so.

export type DemandRecord = {
  at: string;
  server: string;
  action: "enable" | "disable";
  session: string;
  reason: string | null;
  ttlMinutes: number | null;
  expiresAt: string | null;
  forced?: boolean;
};

export type DemandHold = {
  server: string;
  session: string;
  reason: string | null;
  at: string;
  expiresAt: string | null;
};

export type McpProjectState = {
  files: string[];
  enabled: Record<string, boolean | undefined>;
};

// Strips // and /* */ comments outside strings, the subset of JSONC OpenCode
// accepts. Used to READ a config; writing one that carries comments is
// refused instead.
export function stripJsonComments(text: string): string {
  let out = "";
  let inString = false;
  let quote = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (ch === "\\") {
        out += next ?? "";
        i += 2;
        continue;
      }
      if (ch === quote) inString = false;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

export function hasJsonComments(text: string): boolean {
  return stripJsonComments(text) !== text;
}

// Load order follows the documented merge: direct config first, .opencode
// last (it wins).
export function projectConfigCandidates(projectRoot: string): string[] {
  return [
    join(projectRoot, "opencode.jsonc"),
    join(projectRoot, "opencode.json"),
    join(projectRoot, ".opencode", "opencode.jsonc"),
    join(projectRoot, ".opencode", "opencode.json"),
  ];
}

export function readProjectMcpState(projectRoot: string): McpProjectState {
  const files = projectConfigCandidates(projectRoot).filter((file) => existsSync(file));
  const enabled: Record<string, boolean | undefined> = {};
  for (const file of files) {
    const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    let parsed: unknown;
    try {
      parsed = JSON.parse(stripJsonComments(text));
    } catch {
      continue;
    }
    const mcp = (parsed as { mcp?: Record<string, { enabled?: unknown }> })?.mcp;
    if (!mcp || typeof mcp !== "object") continue;
    for (const [id, entry] of Object.entries(mcp)) {
      const value = entry?.enabled;
      enabled[id] = typeof value === "boolean" ? value : enabled[id];
    }
  }
  return { files, enabled };
}

// The file to edit: the highest-priority existing config that already names the
// server, else the first existing direct config, else a new opencode.json.
function targetConfigPath(projectRoot: string, server: string): { path: string; definesServer: boolean } {
  const ordered = projectConfigCandidates(projectRoot).filter((file) => existsSync(file));
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const text = readFileSync(ordered[i], "utf8").replace(/^\uFEFF/, "");
    try {
      const parsed = JSON.parse(stripJsonComments(text)) as { mcp?: Record<string, unknown> };
      if (parsed?.mcp && Object.prototype.hasOwnProperty.call(parsed.mcp, server)) {
        return { path: ordered[i], definesServer: true };
      }
    } catch {
      /* unreadable file: keep looking */
    }
  }
  if (ordered.length > 0) return { path: ordered[0], definesServer: false };
  return { path: join(projectRoot, "opencode.json"), definesServer: false };
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Cross-process lock on the config file. A lock older than staleMs is
// reclaimed: a crashed session must not wedge every other one forever.
export function withConfigLock<T>(lockPath: string, fn: () => T, options: { timeoutMs?: number; staleMs?: number } = {}): T {
  const timeoutMs = options.timeoutMs ?? 5000;
  const staleMs = options.staleMs ?? 30000;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      closeSync(openSync(lockPath, "wx"));
      break;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== "EEXIST") throw error;
      // Reclaim a stale lock: a crashed session must not wedge the others.
      let age = 0;
      try {
        age = Date.now() - statSync(lockPath).mtimeMs;
      } catch {
        age = 0;
      }
      if (age > staleMs) {
        try {
          unlinkSync(lockPath);
        } catch {
          /* another session removed it first */
        }
        continue;
      }
      if (Date.now() > deadline) throw new Error(`MCP_CONFIG_LOCKED: ${lockPath} (another session holds it)`);
      sleepSync(50);
    }
  }
  try {
    return fn();
  } finally {
    try {
      unlinkSync(lockPath);
    } catch {
      /* already gone */
    }
  }
}

// Auto-enabled servers whose hold has expired (the session that asked went
// away without releasing them): the plugin sweeps them back off.
export function staleAutoEnabled(projectRoot: string, now: Date = new Date()): string[] {
  const latest = new Map<string, DemandRecord>();
  for (const record of readDemandLog(projectRoot)) latest.set(record.server, record);
  const active = new Set(activeHolds(projectRoot, now).map((hold) => hold.server));
  const stale: string[] = [];
  for (const record of latest.values()) {
    if (
      record.action === "enable" &&
      typeof record.reason === "string" &&
      record.reason.startsWith("auto:") &&
      !active.has(record.server)
    ) {
      stale.push(record.server);
    }
  }
  return stale;
}

export function demandLogPath(projectRoot: string): string {
  return join(projectRoot, ".novahiz", "mcp-demand.jsonl");
}

export function readDemandLog(projectRoot: string): DemandRecord[] {
  const file = demandLogPath(projectRoot);
  if (!existsSync(file)) return [];
  const records: DemandRecord[] = [];
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      records.push(JSON.parse(line) as DemandRecord);
    } catch {
      /* a torn line from a concurrent append is ignored, not fatal */
    }
  }
  return records;
}

// Live holds: the last record per (server, session) wins; an enable still
// counts while it has no expiry or its expiry is in the future.
export function activeHolds(projectRoot: string, now: Date = new Date()): DemandHold[] {
  const latest = new Map<string, DemandRecord>();
  for (const record of readDemandLog(projectRoot)) {
    latest.set(`${record.server}\u0000${record.session}`, record);
  }
  const holds: DemandHold[] = [];
  for (const record of latest.values()) {
    if (record.action !== "enable") continue;
    if (record.expiresAt && Date.parse(record.expiresAt) <= now.getTime()) continue;
    holds.push({ server: record.server, session: record.session, reason: record.reason, at: record.at, expiresAt: record.expiresAt });
  }
  return holds;
}

export type ToggleResult = {
  server: string;
  enabled: boolean;
  previous: boolean | undefined;
  configPath: string;
  created: boolean;
  logPath: string;
  heldBy: string[];
};

export function setProjectMcpEnabled(
  projectRoot: string,
  server: string,
  enabled: boolean,
  options: { session?: string; reason?: string; ttlMinutes?: number; force?: boolean; now?: Date } = {}
): ToggleResult {
  const root = resolve(projectRoot);
  if (!existsSync(root)) throw new Error(`PROJECT_ROOT_NOT_FOUND: ${root}`);
  const session = options.session ?? "default";
  const now = options.now ?? new Date();
  const target = targetConfigPath(root, server);
  const lockPath = `${target.path}.lock`;
  const logPath = demandLogPath(root);

  const written = withConfigLock(lockPath, () => {
    const exists = existsSync(target.path);
    const text = exists ? readFileSync(target.path, "utf8").replace(/^\uFEFF/, "") : "{}";
    if (hasJsonComments(text)) {
      throw new Error(`CONFIG_HAS_COMMENTS: ${target.path} carries comments and is never rewritten; remove them or set enabled by hand`);
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = text.trim() === "" ? {} : (JSON.parse(text) as Record<string, unknown>);
    } catch (error) {
      throw new Error(`CONFIG_INVALID_JSON: ${target.path}: ${(error as Error).message}`);
    }
    const mcp = (parsed.mcp ?? {}) as Record<string, Record<string, unknown>>;
    const entry = (mcp[server] ?? {}) as Record<string, unknown>;
    const previous = typeof entry.enabled === "boolean" ? (entry.enabled as boolean) : undefined;
    if (!enabled && !options.force) {
      const holders = activeHolds(root, now).filter((hold) => hold.server === server && hold.session !== session);
      if (holders.length > 0) {
        const holderList = holders.map((hold) => `${hold.session}${hold.expiresAt ? " (until " + hold.expiresAt + ")" : ""}`);
        throw new Error(`MCP_HELD_BY_SESSION: ${server} is still held by ${holderList.join(", ")}; pass force to override`);
      }
    }
    entry.enabled = enabled;
    mcp[server] = entry;
    parsed.mcp = mcp;
    const tmp = `${target.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(parsed, null, 2) + "\n", "utf8");
    renameSync(tmp, target.path);
    return { previous, created: !exists };
  });

  mkdirSync(dirname(logPath), { recursive: true });
  const ttl = typeof options.ttlMinutes === "number" && options.ttlMinutes > 0 ? options.ttlMinutes : null;
  const record: DemandRecord = {
    at: now.toISOString(),
    server,
    action: enabled ? "enable" : "disable",
    session,
    reason: options.reason ?? null,
    ttlMinutes: ttl,
    expiresAt: enabled && ttl ? new Date(now.getTime() + ttl * 60000).toISOString() : null,
    ...(options.force && !enabled ? { forced: true } : {}),
  };
  appendFileSync(logPath, JSON.stringify(record) + "\n", "utf8");
  const heldBy = activeHolds(root, now)
    .filter((hold) => hold.server === server)
    .map((hold) => hold.session);
  return { server, enabled, previous: written.previous, configPath: target.path, created: written.created, logPath, heldBy };
}

