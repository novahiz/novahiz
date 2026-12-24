import { join } from "node:path";
import { existsSync } from "node:fs";
import { asString, dbPathFor, flagOn, numberFlag, print, readStdin, safeJsonArray, splitList, type Parsed } from "./context.ts";
import { loadSpec, NovahizHome } from "../spec.ts";
import { getMeta, openDb, setMeta } from "../db.ts";
import { loadCatalog, loadInstalledSkills, persistCatalog, scanSkills, writeCatalog, writeSkillIndex } from "../catalog.ts";
import { rankSkills } from "../relevance.ts";
import { buildMcpEntries, enabledProviders, installCommands, pendingInstallCommands, updateCommands } from "../providers.ts";
import { spawnSync } from "node:child_process";
import { installAllTools, installSkillspector, SKILLSPECTOR_PYTHON, SKILLSPECTOR_VERSION, skillspectorShim, toolInstallPlan } from "../autoinstall.ts";
import { bootstrapFor, coreBootstrap, dependencyReport, manualCoreBootstrap, missingPrerequisites, reloadPathFromRegistry, toolchainStatus } from "../deps.ts";
import { classify, annotateRoadmap } from "../classify.ts";
import { isContinuation, isValidSessionId, readSessionClassification, writeSessionClassification } from "../session.ts";
import { runScript } from "../exec.ts";
import { activeTask, buildWorkPackets, getTask, listTodos, resume as resumeLedger } from "../ledger.ts";
import { listClaims } from "../claims.ts";
import { lintSkills } from "../skilllint.ts";
import { auditInstalledSkills } from "../skillaudit.ts";
import { listEvidence, runVerification } from "../evidence.ts";
import { activeSessionsOnProject, defaultSessionForProject, worktreeHint } from "../sessions.ts";
import { buildSkillpack } from "../skillpack.ts";
import { devDoctor } from "../devdoctor.ts";
import { DEFAULT_SCAN_TARGETS, scanPaths } from "../secrets.ts";

export function commandCheck(): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const index = loadInstalledSkills(spec);
  const db = openDb(dbPathFor(root, spec));
  const lastSync = getMeta(db, "last_sync");
  db.close();
  print({
    home: root,
    categories: spec.categories.length,
    rules: spec.rules.length,
    skillRoots: spec.config.skillRoots.length,
    installedSkills: index.skills.size,
    indexAvailable: index.available,
    lastSync,
    gate: spec.config.gate,
    classify: spec.config.classify
  });
}

export function commandSync(): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const scanErrors: string[] = [];
  const skills = scanSkills(spec, scanErrors);
  const indexFile = writeSkillIndex(spec, skills);
  const catalogFile = writeCatalog(spec, skills);
  const db = openDb(dbPathFor(root, spec));
  persistCatalog(db, spec, skills);
  // A renamed or retired skill leaves its invocations behind: the ledger then
  // keeps requiring a skill the index no longer knows, and every session it
  // touches stays blocked on a name nobody can load. Provenance is the index
  // itself, so a sync is the moment to drop those rows.
  const known = new Set(skills.map((skill) => skill.name));
  const recorded = db.prepare("SELECT DISTINCT skill FROM skill_invocations").all() as { skill: string }[];
  const stale = recorded.map((row) => row.skill).filter((name) => !known.has(name));
  for (const name of stale) db.prepare("DELETE FROM skill_invocations WHERE skill = ?").run(name);
  const lastSync = new Date().toISOString();
  setMeta(db, "last_sync", lastSync);
  db.close();
  print({ root, scanned: skills.length, index: indexFile, catalog: catalogFile, lastSync, scanErrors, prunedSkills: stale });
}

export function commandClassify(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  // P0-B: --stdin keeps the prompt off argv — argv allowed option injection
  // (--home), broke past the Windows 32k limit, and leaked the prompt into
  // the process list. The slice bounds a hostile stdin (full fix in P2-C).
  const raw = flagOn(parsed, "stdin")
    ? readStdin().slice(0, 200_000)
    : parsed.positionals.slice(1).join(" ") || asString(parsed.flags.text);
  const text = raw.trim();
  if (text.length === 0) {
    throw new Error("classify needs a prompt: pass it as an argument or with --text");
  }
  const result = classify(spec, text, {
    minScore: numberFlag(parsed, "min-score", { min: 0 }),
    maxCategories: numberFlag(parsed, "max-categories", { min: 1, integer: true }),
    files: splitList(parsed.flags.files)
  });
  const session = asString(parsed.flags.session);
  if (!isValidSessionId(session)) {
    print({ prompt: text, ...result });
    return;
  }

  // Classification is lexical: it never needs the ledger. Opening it here was
  // enough to turn a broken database into "classify exit 1", which the plugin
  // reads as "the gate is unavailable" and blocks every tool — including the
  // ones needed to repair it. Persisting session state is a side effect, so a
  // failure there degrades the answer instead of destroying it.
  let db: ReturnType<typeof openDb> | null = null;
  try {
    db = openDb(dbPathFor(root, spec));
  } catch (error) {
    process.stderr.write(
      `novahiz: session state unavailable (${String(error).slice(0, 160)}); classifying without persistence\n`
    );
  }
  if (!db) {
    print({ prompt: text, ...result, sessionState: "unavailable" });
    return;
  }
  try {
    const stored = readSessionClassification(db, session);
    // A trivial follow-up ("continue", "ok") inherits the last non-trivial
    // task of this session. Without this the plugin overwrote its categories
    // with general/trivial and the gate allowed every edit (missing: []).
    if (result.tier === "trivial" && stored && isContinuation(stored)) {
      // A short follow-up can still carry a domain signal ("delete in supabase",
      // "clean up the account"). Inheriting the previous prompt then hides the
      // real work and re-applies a stale roadmap — measured 2026-11-24: "continu"
      // inherited a planning classification while the active work was a Supabase
      // deletion. Only inherit when the current prompt has no such signal.
      const ownsDirection = classify(spec, text, { minScore: 2 });
      // `general` is the no-match fallback, not a direction.
      const hasOwnDirection = ownsDirection.categories.some((entry) => entry.id !== "general");
      if (!hasOwnDirection) {
        const continued = classify(spec, stored.prompt, {
          minScore: numberFlag(parsed, "min-score", { min: 0 }),
          maxCategories: numberFlag(parsed, "max-categories", { min: 1, integer: true })
        });
        print({ prompt: text, ...continued, continuedFrom: stored.prompt });
        return;
      }
      // The follow-up names its own domain: classify it on its own terms, and
      // keep the previous categories only as a secondary signal.
      const merged = classify(spec, `${text} ${stored.prompt}`, {
        minScore: numberFlag(parsed, "min-score", { min: 0 }),
        maxCategories: numberFlag(parsed, "max-categories", { min: 1, integer: true })
      });
      print({ prompt: text, ...merged, inheritedFrom: stored.prompt });
      return;
    }
    if (result.tier !== "trivial") {
      writeSessionClassification(db, {
        session,
        categories: result.categories.map((entry) => entry.id),
        requiredSkills: result.enforcedSkills,
        tier: result.tier,
        prompt: text
      });
    }
  } finally {
    db.close();
  }
  print({ prompt: text, ...result });
}


export function commandSkills(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  // NX-33: `skills --lint` vérifie le contrat des SKILL.md installées sans
  // toucher à l'index. Sortie non nulle seulement sur une erreur, pas sur un
  // avertissement : une description longue reste une skill utilisable.
  if (flagOn(parsed, "lint")) {
    const report = lintSkills(spec);
    print(report);
    if (report.errors > 0) process.exitCode = 1;
    return;
  }
  // NX-30 : audit mesuré (taille, sections, blocs identiques entre skills).
  // Aucune réécriture : c'est la matière pour décider d'une compression.
  if (flagOn(parsed, "audit")) {
    print(auditInstalledSkills(spec));
    return;
  }
  const db = openDb(dbPathFor(root, spec));
  const rows = db.prepare("SELECT id, name, power, stars, tags, categories FROM skills ORDER BY power DESC, id ASC").all() as {
    id: string;
    name: string;
    power: number;
    stars: number | null;
    tags: string;
    categories: string;
  }[];
  db.close();
  const category = asString(parsed.flags.category);
  const filtered = category.length > 0 ? rows.filter((row) => safeJsonArray(row.categories).includes(category)) : rows;
  print(
    filtered.map((row) => ({
      id: row.id,
      name: row.name,
      power: row.power,
      stars: row.stars,
      tags: safeJsonArray(row.tags),
      categories: safeJsonArray(row.categories)
    }))
  );
}

export function commandCategories(): void {
  print(loadSpec().categories);
}

export function commandRules(): void {
  print(loadSpec().rules);
}

export function commandSessionLoad(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const session = asString(parsed.flags.session);
  const skill = asString(parsed.flags.skill);
  if (session.length === 0 || skill.length === 0) {
    print({ error: "session-load requires --session and --skill" });
    process.exitCode = 1;
    return;
  }
  // M12: basic session ID format validation (alphanumeric, hyphens, underscores)
  if (!/^[a-zA-Z0-9_-]+$/.test(session)) {
    print({ error: `invalid session ID format: "${session}" (expected alphanumeric, hyphens, underscores)` });
    process.exitCode = 1;
    return;
  }
  // P0-B: the plugin joins recorded names with commas and the gate re-splits
  // them — a loose name could inject extra "loaded" skills.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(skill)) {
    print({ error: `invalid skill name format: "${skill.slice(0, 64)}"` });
    process.exitCode = 1;
    return;
  }
  // P0-B: only skills present in the installed index may count as loaded.
  // An unreadable index cannot verify anything — accept the record (the gate
  // degrades on its own side via indexMissing).
  const installed = loadInstalledSkills(spec);
  if (installed.available && !installed.skills.has(skill)) {
    print({ error: `unknown skill "${skill}" — not in the installed index. Run "novahiz sync" to rebuild it.` });
    process.exitCode = 1;
    return;
  }
  const db = openDb(dbPathFor(root, spec));
  // H5: ensure session exists for FK compliance
  const ts = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO sessions (id, categories, required_skills, updated_at) VALUES (?, '[]', '[]', ?)").run(session, ts);
  // `updated_at` sert de marqueur d'activité à pruneSessions : sans cette
  // remise à jour, une session qui charge des skills après sa dernière
  // classification paraissait inactive et se faisait purger.
  db.prepare("UPDATE sessions SET updated_at = ? WHERE id = ?").run(ts, session);
  db.prepare("INSERT OR IGNORE INTO skill_invocations (session_id, skill, invoked_at) VALUES (?, ?, ?)").run(
    session,
    skill,
    new Date().toISOString()
  );
  db.close();
  print({ session, loaded: skill });
}

export async function commandDev(parsed: Parsed): Promise<void> {
  const sub = parsed.positionals[1] ?? "doctor";
  if (sub !== "doctor") {
    print({ error: `unknown dev subcommand: ${sub} (expected: doctor)` });
    process.exitCode = 1;
    return;
  }
  const projectRoot = asString(parsed.flags.root) || process.cwd();
  const ports = splitList(parsed.flags.ports)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);
  const report = await devDoctor({
    projectRoot,
    ports: ports.length > 0 ? ports : undefined,
    probeFonts: !flagOn(parsed, "no-fonts")
  });
  print(report);
}

export function commandSecrets(parsed: Parsed): void {
  const sub = parsed.positionals[1] ?? "scan";
  if (sub !== "scan") {
    print({ error: `unknown secrets subcommand: ${sub} (expected: scan)` });
    process.exitCode = 1;
    return;
  }
  const projectRoot = asString(parsed.flags.root) || process.cwd();
  const requested = splitList(parsed.flags.paths);
  const targets = requested.length > 0 ? requested : DEFAULT_SCAN_TARGETS;
  const findings = scanPaths(projectRoot, targets);
  print({ projectRoot, targets, count: findings.length, findings: findings.slice(0, 100) });
  // A leaked credential is an incident: non-zero so a caller or CI cannot ignore it.
  if (findings.length > 0) process.exitCode = 1;
}

export function commandSkillpack(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const pack = buildSkillpack(spec, {
    category: asString(parsed.flags.category) || undefined,
    skills: splitList(parsed.flags.skills),
    maxChars: numberFlag(parsed, "max-chars", { min: 500 })
  });
  print(pack);
}

export function commandVerify(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const name = parsed.positionals[1] ?? asString(parsed.flags.name);
  if (!name) {
    print({ error: "verify requires a command name declared in .novahiz/verify.json" });
    process.exitCode = 1;
    return;
  }
  const projectRoot = asString(parsed.flags.root) || process.cwd();
  const db = openDb(dbPathFor(root, spec));
  try {
    // Attribution: without a session id, evidence cannot be tied to the skills
    // that were loaded, and `improve evidence` correctly reports every skill as
    // unproven. The default resolver answers only when exactly one live session
    // is on this project — it never guesses between two.
    const explicit = asString(parsed.flags.session);
    const resolved = explicit ? { session: explicit, candidates: [explicit] } : defaultSessionForProject(db, { projectRoot });
    const outcome = runVerification(db, {
      projectRoot,
      name,
      session: resolved.session ?? undefined,
      timeoutMs: numberFlag(parsed, "timeout", { min: 1 }),
      expect: asString(parsed.flags.expect) || undefined
    });
    // Say why evidence is unattributed instead of leaving the operator to guess
    // why `improve evidence` stays empty.
    const attribution = resolved.session
      ? { session: resolved.session }
      : resolved.candidates.length > 1
        ? {
            session: null,
            reason: `${resolved.candidates.length} sessions vivantes sur ce projet (${resolved.candidates.join(", ")}): aucune attribution devinee. Passer --session pour la fixer.`,
          }
        : { session: null, reason: "aucune session vivante sur ce projet" };
    print({ ...outcome, attribution });
    if (!outcome.ok) process.exitCode = outcome.inconclusive ? 3 : 1;
  } finally {
    db.close();
  }
}

export function commandResume(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const session = asString(parsed.flags.session);
  const projectRoot = asString(parsed.flags.root) || process.cwd();
  const index = loadInstalledSkills(spec);
  const db = openDb(dbPathFor(root, spec));
  try {
    const validSession = isValidSessionId(session);
    const loaded = validSession
      ? (db.prepare("SELECT skill FROM skill_invocations WHERE session_id = ? ORDER BY skill").all(session) as {
          skill: string;
        }[]).map((row) => row.skill)
      : [];
    const classification = validSession ? readSessionClassification(db, session) : null;
    const state = validSession ? resumeLedger(db, session) : { task: null, todos: [], current: null };
    const task = validSession ? activeTask(db, session) : null;
    const todoCount = task ? listTodos(db, task.id).length : state.todos.length;
    const claims = listClaims(db).filter((claim) => claim.session_id === session);
    const evidence = validSession ? listEvidence(db, { limit: 5, session }) : [];
    const otherSessions = activeSessionsOnProject(db, {
      projectRoot,
      excludeSession: validSession ? session : null
    });
    print({
      session: validSession ? session : null,
      projectRoot,
      gate: spec.config.gate.mode,
      index: { available: index.available, skills: index.skills.size },
      loaded,
      classification: classification
        ? { categories: classification.categories, tier: classification.tier, requiredSkills: classification.requiredSkills }
        : null,
      task: task ? { id: task.id, title: task.title, status: task.status, todos: todoCount } : null,
      current: state.current,
      claims: claims.map((claim) => ({ path: claim.path, expiresAt: claim.expires_at })),
      evidence: evidence.map((row) => ({ id: row.id, name: row.name, ok: row.ok === 1, hash: row.hash, createdAt: row.created_at })),
      otherSessions,
      worktreeHint: worktreeHint(otherSessions, validSession ? session : "this session")
    });
  } finally {
    db.close();
  }
}

export function commandSessionState(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const session = asString(parsed.flags.session);
  if (session.length === 0) {
    print({ error: "session-state requires --session <id>" });
    process.exitCode = 1;
    return;
  }
  // H6: validate session ID format
  if (!/^[a-zA-Z0-9_-]+$/.test(session)) {
    print({ error: `invalid session ID format: "${session}" (expected alphanumeric, hyphens, underscores)` });
    process.exitCode = 1;
    return;
  }
  const db = openDb(dbPathFor(root, spec));
  const loaded = (db.prepare("SELECT skill FROM skill_invocations WHERE session_id = ?").all(session) as { skill: string }[]).map(
    (row) => row.skill
  );
  const state = db.prepare("SELECT categories, required_skills, prompt, tier, updated_at FROM sessions WHERE id = ?").get(session) as
    | { categories: string; required_skills: string; prompt: string | null; tier: string | null; updated_at: string }
    | undefined;
  db.close();
  print({
    session,
    loaded,
    categories: state ? safeJsonArray(state.categories) : [],
    requiredSkills: state ? safeJsonArray(state.required_skills) : [],
    prompt: state?.prompt ?? "",
    tier: state?.tier ?? null,
    updatedAt: state?.updated_at ?? null
  });
}


export function commandCatalog(parsed: Parsed): void {
  const spec = loadSpec();
  const query = parsed.positionals.slice(1).join(" ") || asString(parsed.flags.query);
  const limitRaw = numberFlag(parsed, "limit", { min: 1, integer: true });
  const limit = limitRaw !== undefined && limitRaw > 0 ? limitRaw : 10;
  const catalog = loadCatalog(spec);
  const results = rankSkills(catalog, query, limit);
  const hint = catalog.length === 0 ? "catalog is empty; run `novahiz sync` to build it" : undefined;
  print({ query, total: catalog.length, results, ...(hint ? { hint } : {}) });
}

export function commandRoadmap(parsed: Parsed): void {
  const spec = loadSpec();
  const categoryId = asString(parsed.flags.category);
  const query = parsed.positionals.slice(1).join(" ") || asString(parsed.flags.query);
  let category = categoryId ? spec.categories.find((entry) => entry.id === categoryId) : undefined;
  if (!category && query.length > 0) {
    const result = classify(spec, query);
    category = spec.categories.find((entry) => entry.id === result.primary);
  }
  if (!category) {
    print({ error: "roadmap requires --category <id> or a query" });
    process.exitCode = 1;
    return;
  }
  print({ category: category.id, roadmap: annotateRoadmap(category.roadmap) });
}

export function commandStep(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const session = asString(parsed.flags.session);
  const done = asString(parsed.flags.done);
  if (session.length === 0) {
    print({ error: "step requires --session <id>" });
    process.exitCode = 1;
    return;
  }
  // H6: validate session ID format
  if (!/^[a-zA-Z0-9_-]+$/.test(session)) {
    print({ error: `invalid session ID format: "${session}" (expected alphanumeric, hyphens, underscores)` });
    process.exitCode = 1;
    return;
  }
  // WS3: the step id follows the roadmap naming pattern (plan, write,
  // impeccable-critique) — reject anything else before it reaches the database.
  if (done.length > 0 && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(done)) {
    print({ error: `invalid step id format: "${done}" (expected alphanumeric, hyphens, underscores, dots)` });
    process.exitCode = 1;
    return;
  }
  const db = openDb(dbPathFor(root, spec));
  if (done.length > 0) {
    const ts = new Date().toISOString();
    // roadmap_progress.session_id has a foreign key to sessions(id):
    // ensure the session row exists before recording a step.
    db.prepare("INSERT OR IGNORE INTO sessions (id, categories, required_skills, updated_at) VALUES (?, '[]', '[]', ?)").run(session, ts);
    db.prepare(
      "INSERT INTO roadmap_progress (session_id, step_id, status, updated_at) VALUES (?, ?, 'done', ?) ON CONFLICT(session_id, step_id) DO UPDATE SET status = 'done', updated_at = excluded.updated_at"
    ).run(session, done, new Date().toISOString());
  }
  const steps = db.prepare("SELECT step_id, status, updated_at FROM roadmap_progress WHERE session_id = ? ORDER BY updated_at").all(session);
  db.close();
  print({ session, steps });
}

export function commandProviders(parsed: Parsed): void {
  const spec = loadSpec();
  if (parsed.flags["mcp-json"]) {
    print(buildMcpEntries(spec));
    return;
  }
  if (parsed.flags.install) {
    const entries = installCommands(spec);
    if (!flagOn(parsed, "yes")) {
      // Dry run by default: the catalog is not signed, so the plan is shown
      // and nothing executes until --yes is passed explicitly.
      print({
        plan: entries.map((entry) => ({ id: entry.id, kind: entry.kind, command: entry.command.join(" "), source: entry.source })),
        note: "dry run: pass --yes to execute"
      });
      return;
    }
    const results: Record<string, unknown>[] = [];
    for (const entry of entries) {
      // runScript applies the binary allowlist and the code-runner guard:
      // catalog argv may only start a known packager/interpreter.
      const result = runScript(entry.command);
      process.stdout.write(`${result.ok ? "ok  " : "fail"} ${entry.id} (${entry.kind}) ${entry.command.join(" ")}\n`);
      if (!result.ok && result.stderr) process.stderr.write(result.stderr);
      if (result.error) process.stderr.write(`${result.error}\n`);
      results.push({ id: entry.id, kind: entry.kind, source: entry.source, command: entry.command.join(" "), ok: result.ok, error: result.error ?? null });
    }
    print(results);
    return;
  }
  const category = asString(parsed.flags.category);
  const query = parsed.positionals.slice(1).join(" ") || asString(parsed.flags.query);
  let list = spec.providers;
  if (category.length > 0) {
    list = list.filter((provider) => (provider.categories ?? []).includes(category));
  } else if (query.length > 0) {
    const ids = new Set(classify(spec, query).providers);
    list = list.filter((provider) => ids.has(provider.id));
  }
  const enabled = new Set(enabledProviders(spec).map((provider) => provider.id));
  print(
    list.map((provider) => ({
      id: provider.id,
      label: provider.label,
      kind: provider.kind,
      transport: provider.transport ?? null,
      purpose: provider.purpose ?? "",
      categories: provider.categories ?? [],
      source: provider.source ?? "",
      enabled: enabled.has(provider.id)
    }))
  );
}

export function commandDeps(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec();
  const report = dependencyReport(spec, root);
  if (!parsed.flags.install) {
    print({ node: process.version, platform: process.platform, ...report });
    return;
  }

  // --core-only: the installer's path when the user declined providers —
  // system dependencies (toolchain + npm health) still install automatically.
  const coreOnly = flagOn(parsed, "core-only");
  // Every missing system tool is downloaded and installed automatically into
  // a user-owned directory. The plan still shows the exact pinned URL so a
  // beginner can see what is about to happen, but nothing is manual.
  const corePlan = toolInstallPlan()
    .filter((entry) => report.toolchain.find((tool) => tool.id === entry.id)?.ok === false)
    .map((entry) => ({
      id: entry.id,
      version: entry.version,
      command: `download ${entry.url}`,
      automatic: true
    }));
  const npmPlan = report.npm.ok ? [] : [{ step: "npm", missing: report.npm.missing, note: report.npm.note }];
  // Bootstrap systeme manquant (python, ffmpeg, yt-dlp) : uv reste couvert par
  // le telechargement epingle. `automatic` dit si on l'executera ou si on
  // affichera la commande (sudo, shell, script distant).
  const bootstrapCorePlan = coreBootstrap()
    .filter((entry) => entry.id !== "uv" && report.toolchain.find((tool) => tool.id === entry.id)?.ok === false)
    .map((entry) => ({ id: entry.id, command: entry.argv.join(" "), automatic: !manualCoreBootstrap(entry.argv) }));
  // skillspector est un extra (réseau) : il n'apparaît pas en mode core.
  const skillspectorMissing = !existsSync(skillspectorShim());
  const pythonPlan =
    coreOnly || (!skillspectorMissing && !flagOn(parsed, "update"))
      ? []
      : [{
          id: "skillspector",
          version: SKILLSPECTOR_VERSION,
          command: `uv python install ${SKILLSPECTOR_PYTHON} && uv tool install --python ${SKILLSPECTOR_PYTHON} skillspector[mcp]==${SKILLSPECTOR_VERSION}`,
          automatic: true
        }];
  const bootstrapPlan = missingPrerequisites(spec).map((entry) => ({
    provider: entry.provider.id,
    step: "bootstrap",
    requires: entry.missing,
    automatic: true
  }));
  const installed = new Set(scanSkills(spec, []).map((skill) => skill.id));
  // --update: refresh every pack from upstream instead of skipping the ones
  // already present. Without it, pendingInstallCommands drops installed packs,
  // so /novahiz-skills-update could never bring flutter/dart/expo up to date.
  const updating = flagOn(parsed, "update");
  const pending = updating ? updateCommands(spec) : pendingInstallCommands(spec, installed);
  const installPlan = pending.map((entry) => ({
    provider: entry.id,
    step: updating ? "update" : "install",
    command: entry.command.join(" "),
    // Present in the dry run too: a shared `skills update -g` collapsed onto a
    // single plan line must still name every pack it will refresh, otherwise
    // the plan hides three of the four providers it actually covers.
    ...(entry.covers ? { covers: entry.covers } : {})
  }));

  if (!flagOn(parsed, "yes")) {
    // Dry run by default: show what would run without touching the machine;
    // --yes opts into execution explicitly.
    print({ core: corePlan, npm: npmPlan, python: pythonPlan, bootstrapCore: bootstrapCorePlan, bootstrap: bootstrapPlan, install: installPlan, note: "dry run: pass --yes to execute" });
    return;
  }

  const results: Record<string, unknown>[] = [];

  // 1. System tools — one automatic path on Windows, Linux and macOS. Each
  // tool is downloaded from its pinned URL, extracted into a user directory
  // and its launcher added to the user's PATH. No sudo, no manual step.
  for (const result of installAllTools(undefined, undefined, root, process.env, updating)) {
    const status = result.skipped ? "already" : result.ok ? "ok  " : "fail";
    process.stdout.write(`${status} tool ${result.id}${result.skipped ? "" : ` (${result.path ?? "not installed"})`}\n`);
    if (!result.ok && result.error) process.stderr.write(`${result.id}: ${result.error}\n`);
    results.push({ step: "tool", tool: result.id, ok: result.ok, skipped: result.skipped, path: result.path ?? null, error: result.error ?? null });
  }

  // On Windows a freshly written user PATH is not visible to a process that
  // started before the write: reload it from the registry before re-probing.
  if (process.platform === "win32") {
    reloadPathFromRegistry();
  }
  const still = toolchainStatus().filter((tool) => !tool.ok).map((tool) => tool.id);
  const verifyOk = still.length === 0;
  process.stdout.write(`${verifyOk ? "ok  " : "warn"} tool verify: ${verifyOk ? "all present" : `still missing ${still.join(", ")}`}\n`);
  results.push({ step: "tool", verify: verifyOk ? "all present" : `still missing: ${still.join(", ")}`, ok: verifyOk });

  if (coreOnly) {
    print(results);
    return;
  }

  // 1b. Bootstrap systeme des outils media et de Python quand ils manquent.
  // uv reste au telechargement epingle ci-dessus. Une commande manuelle
  // (sudo, shell, script telecharge) n'est jamais executee : elle est affichee.
  for (const entry of coreBootstrap()) {
    if (entry.id === "uv") continue;
    const tool = report.toolchain.find((item) => item.id === entry.id);
    if (tool?.ok) continue;
    if (manualCoreBootstrap(entry.argv)) {
      process.stdout.write(`manual bootstrap ${entry.id}: ${entry.argv.join(" ")}\n`);
      results.push({ step: "bootstrap", tool: entry.id, command: entry.argv.join(" "), ok: false, manual: true });
      continue;
    }
    const run = spawnSync(entry.argv[0], entry.argv.slice(1), { stdio: "inherit", windowsHide: true });
    const ok = run.status === 0;
    process.stdout.write(`${ok ? "ok  " : "fail"} bootstrap ${entry.id}\n`);
    results.push({ step: "bootstrap", tool: entry.id, command: entry.argv.join(" "), ok });
  }

  // 2. npm health: a declared package without its node_modules folder, or a
  // missing lockfile -> npm install, scoped to the home (never the global
  // prefix) and --ignore-scripts so nothing in home re-enters the installer.
  if (!report.npm.ok) {
    const result = spawnSync("npm", ["install", "--ignore-scripts"], {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, npm_config_global: "false" }
    });
    const ok = result.status === 0;
    process.stdout.write(`${ok ? "ok  " : "fail"} npm install (${report.npm.missing.length} missing)\n`);
    if (!ok && result.stderr) process.stderr.write(result.stderr);
    results.push({ step: "npm", ok, missing: report.npm.missing, note: report.npm.note });
  }

  // 2b. Skill Inspector (skillspector) : outil Python isolé installé par uv.
  // C'est un extra : il vient après le retour core-only, comme les packs.
  {
    const result = installSkillspector(process.platform, process.env, updating);
    const status = result.skipped ? "already" : result.ok ? "ok  " : "fail";
    process.stdout.write(`${status} tool skillspector${result.skipped ? "" : ` (${result.path ?? "not installed"})`}\n`);
    if (!result.ok && result.error) process.stderr.write(`skillspector: ${result.error}\n`);
    results.push({ step: "tool", tool: "skillspector", ok: result.ok, skipped: result.skipped, path: result.path ?? null, error: result.error ?? null });
  }

  // 3. Provider prerequisites were provisioned by the automatic tool step.
  // Anything still missing means the download failed: say so with the exact
  // command rather than pretending a manual step is part of a normal install.
  for (const entry of missingPrerequisites(spec)) {
    const bootstrap = bootstrapFor(entry.provider);
    const command = bootstrap && bootstrap.length > 0 ? bootstrap.join(" ") : entry.missing.join(", ");
    process.stdout.write(`fail bootstrap ${entry.provider.id}: ${command}\n`);
    results.push({ provider: entry.provider.id, step: "bootstrap", command, ok: false, note: `still missing ${entry.missing.join(", ")}` });
  }

  // 4. Provider installs — pendingInstallCommands already dropped the packs
  // whose installedWhen skills are all on disk: a re-run installs nothing.
  // In --update mode nothing is skipped: refreshing an installed pack is the
  // requested behaviour, so every update command runs and reports as "update".
  const pendingIds = new Set(pending.map((entry) => entry.id));
  const skipped = updating ? [] : installCommands(spec).filter((entry) => !pendingIds.has(entry.id)).map((entry) => entry.id);
  if (skipped.length > 0) {
    results.push({ step: "install", skipped, note: "already installed (installedWhen satisfied)" });
  }
  for (const entry of pending) {
    const result = runScript(entry.command);
    const step = updating ? "update" : "install";
    process.stdout.write(`${result.ok ? "ok  " : "fail"} ${step} ${entry.id}\n`);
    if (!result.ok && result.stderr) process.stderr.write(result.stderr);
    if (result.error) process.stderr.write(`${result.error}\n`);
    results.push({
      provider: entry.id,
      step,
      command: entry.command.join(" "),
      ...(entry.covers ? { covers: entry.covers } : {}),
      ok: result.ok
    });
  }
  print(results);
}


export function commandDispatch(parsed: Parsed): void {
  const root = NovahizHome();
  const spec = loadSpec(root);
  const session = asString(parsed.flags.session);
  const db = openDb(dbPathFor(root, spec));
  try {
    const taskId = asString(parsed.flags.task) || activeTask(db, session || undefined)?.id;
    if (!taskId) {
      print({ error: "dispatch requires --task or an active task" });
      process.exitCode = 1;
      return;
    }
    const packets = buildWorkPackets(db, taskId);
    const ownership = new Map<string, string[]>();
    for (const packet of packets) {
      for (const file of packet.files) {
        ownership.set(file, [...(ownership.get(file) ?? []), packet.todo]);
      }
    }
    const conflicts = [...ownership.entries()]
      .filter(([, owners]) => owners.length > 1)
      .map(([file, owners]) => ({ file, todos: owners }));
    print({ task: getTask(db, taskId), packets, conflicts });
  } catch (error) {
    print({ error: String((error as Error)?.message ?? error) });
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

