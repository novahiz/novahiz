#!/usr/bin/env node
// Novahiz gate for Claude Code — PreToolUse hook.
//
// Claude Code has no Novahiz plugin, so enforcement comes from a hook: every
// gated tool call is forwarded to `novahiz gate` before it runs, and a refusal
// denies the call with the gate's own reasons. Claude Code tells hooks which
// skill was loaded (Skill tool) and which prompt started the turn
// (UserPromptSubmit), so this script keeps that per session on disk and hands
// it to the gate as `--loaded` and `--prompt` — the same inputs the OpenCode
// plugin passes.
//
// Fail-closed: an unreachable gate denies. NOVAHIZ_GATE=off stays the single
// escape hatch, honoured by the gate itself.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const HOME = process.env.NOVAHIZ_HOME || join(homedir(), ".config", "novahiz");
const STATE = join(homedir(), ".claude", ".novahiz-hook-state.json");

// Claude Code tool name -> gate tool name. Anything else is not gated.
const GATED = new Map([
  ["write", "write"],
  ["edit", "edit"],
  ["multiedit", "edit"],
  ["notebookedit", "edit"],
  ["bash", "shell"]
]);

function readPayload() {
  try {
    const raw = readFileSync(0, "utf8");
    return raw.trim().length > 0 ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function readState() {
  try {
    const parsed = JSON.parse(readFileSync(STATE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeState(state) {
  try {
    mkdirSync(dirname(STATE), { recursive: true });
    writeFileSync(STATE, JSON.stringify(state), "utf8");
  } catch {
    // A state file that cannot be written only costs the loaded-skill list;
    // the gate still runs and stays fail-closed through the DB ledger.
  }
}

// The CLI entry shipped with the Novahiz home: the built bundle when present,
// the TypeScript source otherwise (Node strips types since 22.18).
function cliArgs() {
  const dist = join(HOME, "dist", "cli.js");
  if (existsSync(dist)) return [dist];
  const src = join(HOME, "src", "cli.ts");
  if (existsSync(src)) return ["--experimental-strip-types", src];
  return null;
}

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason
      }
    })
  );
}

const payload = readPayload();
const event = String(payload.hook_event_name ?? "");
const session = String(payload.session_id ?? "claude-code");
const state = readState();
const record = state[session] && typeof state[session] === "object" ? state[session] : { skills: [], prompt: "" };

if (event === "UserPromptSubmit") {
  const prompt = String(payload.prompt ?? "");
  record.prompt = prompt;
  // Classify once per prompt, the same verdict the OpenCode plugin keeps in
  // memory: the gate needs the categories to pick the roadmap it enforces.
  record.categories = [];
  record.lowConfidence = false;
  const entry = cliArgs();
  if (entry && prompt.trim().length > 0) {
    const classified = spawnSync(process.execPath, [...entry, "classify", prompt], {
      encoding: "utf8",
      timeout: 15000,
      env: process.env
    });
    try {
      const verdict = JSON.parse((classified.stdout ?? "").trim() || "{}");
      if (Array.isArray(verdict.categories)) {
        record.categories = verdict.categories.map((item) => item.id).filter(Boolean);
      }
      record.lowConfidence = verdict.lowConfidence === true;
    } catch {
      // An unclassifiable prompt leaves the categories empty; the gate then
      // answers on the session ledger alone instead of guessing.
    }
  }
  state[session] = record;
  writeState(state);
  process.exit(0);
}

// The Skill tool is how Claude Code loads a skill: record it so the next gate
// call sees it as loaded.
if (event === "PreToolUse" && String(payload.tool_name ?? "").toLowerCase() === "skill") {
  const input = payload.tool_input ?? {};
  const name = String(input.skill ?? input.command ?? input.name ?? "").trim().toLowerCase();
  if (name) {
    const skills = new Set(Array.isArray(record.skills) ? record.skills : []);
    skills.add(name);
    record.skills = [...skills];
    state[session] = record;
    writeState(state);
  }
  process.exit(0);
}

const tool = GATED.get(String(payload.tool_name ?? "").toLowerCase());
if (!tool) process.exit(0);

const entry = cliArgs();
if (!entry) {
  deny(
    `Novahiz gate unavailable: no CLI entry found under ${HOME}. Run "novahiz sync" or reinstall, or set NOVAHIZ_GATE=off to disable enforcement.`
  );
  process.exit(0);
}

const gateArgs = [
  ...entry,
  "gate",
  "--tool",
  tool,
  "--args-stdin",
  "--categories",
  (Array.isArray(record.categories) ? record.categories : []).join(","),
  "--loaded",
  (Array.isArray(record.skills) ? record.skills : []).join(","),
  "--session",
  session,
  "--prompt",
  String(record.prompt ?? "")
];
if (record.lowConfidence === true) gateArgs.push("--low-confidence");

const result = spawnSync(process.execPath, gateArgs, {
  input: JSON.stringify(payload.tool_input ?? {}),
  encoding: "utf8",
  timeout: 20000,
  env: process.env
});

// Fail-closed: a gate that cannot run never lets the write through.
if (result.error || result.status === null) {
  deny(
    `Novahiz gate unavailable (${result.error ? String(result.error).slice(0, 200) : "no exit status"}). Run "novahiz sync", or set NOVAHIZ_GATE=off to disable enforcement.`
  );
  process.exit(0);
}

let verdict = null;
try {
  verdict = JSON.parse((result.stdout ?? "").trim() || "{}");
} catch {
  verdict = null;
}
if (!verdict) {
  deny(
    `Novahiz gate returned no verdict (${(result.stderr ?? "").trim().slice(0, 200) || `exit ${result.status}`}). Fix the install with "novahiz sync", or set NOVAHIZ_GATE=off to disable enforcement.`
  );
  process.exit(0);
}
if (verdict.allow) process.exit(0);

const skills = Array.isArray(verdict.missingSkills) ? verdict.missingSkills : [];
const reasons = Array.isArray(verdict.reasons) ? verdict.reasons : [];
const detail = [
  `Novahiz gate blocked ${tool}${verdict.error ? `: ${verdict.error}` : ""}.`,
  ...reasons.map((line) => `  - ${line}`),
  skills.length > 0
    ? `Load these skills with the Skill tool, then retry the same call: ${skills.join(", ")}.`
    : "Resolve the listed rule, then retry the same call. Never bypass the gate."
].join("\n");
deny(detail);
process.exit(0);
