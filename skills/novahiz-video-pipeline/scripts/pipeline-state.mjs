#!/usr/bin/env node
// Gestion de l'état d'un projet vidéo. Aucune dépendance externe, aucun secret.
// Sortie JSON sur stdout, erreurs actionnables sur stderr.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const STAGES = ["topic", "research", "writing", "storyboard", "voice", "visuals", "handoff", "editing", "publishing"];
const CHECKPOINTS = ["topic", "outline", "script", "storyboard", "handoff", "preview"];
const STATUSES = new Set(["pending", "in_progress", "completed", "skipped", "blocked"]);
const HELP = `Usage: node pipeline-state.mjs <command> <dir> [options]

Commands:
  init <dir> --topic "..."   create video-project.json
  status <dir>               print current stage and pending checkpoints
  start <dir> <stage>        mark a stage in_progress
  complete <dir> <stage> [--artifact <relative path>]
  checkpoint <dir> <name>    approve a checkpoint
  handoff <dir> --audio <f> --srt <f> --visuals <dir> [--timeline <f>]
  validate <dir>             check ordering, checkpoints and artifacts
  --help                     show this help
`;

const args = process.argv.slice(2);
if (args.includes("--help") || args.length === 0) {
  process.stdout.write(HELP);
  process.exit(0);
}

function fail(message, code = 1) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function statePath(dir) {
  return join(dir, "video-project.json");
}

function load(dir) {
  const path = statePath(dir);
  if (!existsSync(path)) fail(`état absent : ${path}`);
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`état illisible : ${error.message}`);
  }
}

function save(dir, state) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(statePath(dir), `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function audit(state, stage, action, reason) {
  state.audit.push({ at: new Date().toISOString(), stage, action, ...(reason ? { reason } : {}) });
}

function option(name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const command = args[0];
const dir = args[1];
if (!dir) fail("répertoire du projet requis");

if (command === "init") {
  const topic = option("topic");
  if (!topic) fail("--topic est requis");
  const state = {
    version: 1,
    topic,
    createdAt: new Date().toISOString(),
    currentStage: STAGES[0],
    stages: Object.fromEntries(STAGES.map((stage) => [stage, { status: "pending" }])),
    checkpoints: Object.fromEntries(CHECKPOINTS.map((name) => [name, false])),
    artifacts: {},
    audit: []
  };
  audit(state, "init", "created");
  save(dir, state);
  console.log(JSON.stringify({ ok: true, stage: state.currentStage }));
  process.exit(0);
}

const state = load(dir);

if (command === "status") {
  const pending = CHECKPOINTS.filter((name) => !state.checkpoints[name]);
  console.log(JSON.stringify({ topic: state.topic, currentStage: state.currentStage, pendingCheckpoints: pending }));
  process.exit(0);
}

if (command === "start" || command === "complete") {
  const stage = args[2];
  if (!STAGES.includes(stage)) fail(`étape inconnue : ${stage}`);
  if (command === "start") {
    state.stages[stage].status = "in_progress";
    state.currentStage = stage;
    audit(state, stage, "started");
  } else {
    const artifact = option("artifact");
    if (artifact && (artifact.startsWith("/") || /^[A-Za-z]:[\\/]/.test(artifact))) {
      fail("l'artefact doit être un chemin relatif");
    }
    state.stages[stage].status = "completed";
    if (artifact) state.artifacts[stage] = artifact;
    const next = STAGES.find((item) => state.stages[item].status !== "completed");
    state.currentStage = next ?? "done";
    audit(state, stage, "completed");
  }
  save(dir, state);
  console.log(JSON.stringify({ ok: true, stage, status: state.stages[stage].status, currentStage: state.currentStage }));
  process.exit(0);
}

if (command === "checkpoint") {
  const name = args[2];
  if (!CHECKPOINTS.includes(name)) fail(`checkpoint inconnu : ${name}`);
  state.checkpoints[name] = true;
  audit(state, name, "checkpoint_approved");
  save(dir, state);
  console.log(JSON.stringify({ ok: true, checkpoint: name, approved: true }));
  process.exit(0);
}

if (command === "handoff") {
  const audio = option("audio");
  const srt = option("srt");
  const visuals = option("visuals");
  const missing = [];
  for (const [label, file] of [["audio", audio], ["srt", srt]]) {
    if (!file || !existsSync(join(dir, file))) missing.push(label);
  }
  if (!visuals || !existsSync(join(dir, visuals))) missing.push("visuals");
  const report = {
    ok: missing.length === 0,
    checkedAt: new Date().toISOString(),
    missing,
    warnings: [],
    counts: { audio: !!audio, srt: !!srt, visuals: !!visuals }
  };
  writeFileSync(join(dir, "handoff-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report));
  process.exit(report.ok ? 0 : 2);
}

if (command === "validate") {
  const violations = [];
  for (const stage of STAGES) {
    const status = state.stages[stage]?.status;
    if (!STATUSES.has(status)) violations.push(`stage ${stage}: statut invalide ${status}`);
  }
  let seenOpen = false;
  for (const stage of STAGES) {
    const status = state.stages[stage].status;
    if (status !== "completed" && status !== "skipped") seenOpen = true;
    if (seenOpen && status === "completed") violations.push(`stage ${stage}: terminé avant une étape antérieure ouverte`);
  }
  for (const [stage, entry] of Object.entries(state.stages)) {
    if (entry.status !== "completed") continue;
    const artifact = state.artifacts[stage];
    if (artifact && !existsSync(join(dir, artifact))) violations.push(`artefact absent : ${stage} -> ${artifact}`);
  }
  console.log(JSON.stringify({ ok: violations.length === 0, violations }));
  process.exit(violations.length === 0 ? 0 : 2);
}

fail(`commande inconnue : ${command}`);
