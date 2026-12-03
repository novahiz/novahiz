import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { emit, flagOn, type Parsed } from "./context.ts";
import { loadSpec, NovahizHome } from "../spec.ts";
import { loadInstalledSkills } from "../catalog.ts";
import { findContextFile } from "../impeccable.ts";
import { ensureMemoryRoot, memoryRoot, writeEntry } from "../memory.ts";
import { ensureCredentialIndexSlot } from "../credentials.ts";
import { readProjectName } from "../autodocs.ts";
import { ensureProjectAutoDocsConfig } from "./autodocs.ts";
import { projectInit, syncProjectDocsToVault } from "./second-memory.ts";
import { qualityInit, qualityInstall } from "../quality.ts";
import * as ui from "../render.ts";

type StepStatus = "created" | "skipped" | "dry-run" | "failed";

type InitStep = {
  id: string;
  label: string;
  status: StepStatus;
  detail: string;
  /** One-shot hint appended to the `next` line when present. */
  advice?: string;
};

type CleanupCandidate = {
  path: string;
  reason: string;
};

type ProjectInfo = {
  kind: string;
  name: string;
  version: string;
  markers: string[];
};

const DOC_FILES = ["ARCHITECTURE.md", "CONVENTIONS.md", "DECISIONS.md", "STANDARDS.md"] as const;

const CLEANUP_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /^\.DS_Store$/, reason: "macOS folder metadata" },
  { pattern: /^Thumbs\.db$/i, reason: "Windows thumbnail cache" },
  { pattern: /\.orig$/i, reason: "merge leftover" },
  { pattern: /\.rej$/i, reason: "patch reject leftover" },
  { pattern: /^npm-debug\.log.*$/i, reason: "npm debug log" },
  { pattern: /^yarn-error\.log.*$/i, reason: "yarn error log" },
  { pattern: /^.*\.novahiz-bak$/i, reason: "Novahiz installer backup" }
];

function detectProject(cwd: string): ProjectInfo {
  const markers: string[] = [];
  let name = "";
  let version = "";
  let kind = "unknown";

  const pkgPath = join(cwd, "package.json");
  if (existsSync(pkgPath)) {
    markers.push("package.json");
    kind = "node";
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { name?: string; version?: string };
      name = typeof pkg.name === "string" ? pkg.name : "";
      version = typeof pkg.version === "string" ? pkg.version : "";
    } catch {
      // name falls back to the folder below
    }
  }
  if (existsSync(join(cwd, "Cargo.toml"))) {
    markers.push("Cargo.toml");
    if (kind === "unknown") kind = "rust";
  }
  if (existsSync(join(cwd, "pyproject.toml")) || existsSync(join(cwd, "requirements.txt"))) {
    markers.push("python-manifest");
    if (kind === "unknown") kind = "python";
  }
  if (existsSync(join(cwd, "go.mod"))) {
    markers.push("go.mod");
    if (kind === "unknown") kind = "go";
  }
  if (existsSync(join(cwd, ".git"))) markers.push(".git");
  if (existsSync(join(cwd, "README.md"))) markers.push("README.md");

  if (!name) {
    name = readProjectName(cwd);
  }
  return { kind, name, version, markers };
}

function scanCleanup(cwd: string): CleanupCandidate[] {
  const candidates: CleanupCandidate[] = [];
  const skipDirs = new Set(["node_modules", ".git", "project-memory", "novahiz-docs", "dist", "build", ".next", "coverage"]);

  const walk = (dir: string, depth: number): void => {
    if (depth > 3) return;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (skipDirs.has(entry)) continue;
      const full = join(dir, entry);
      let isDir = false;
      try {
        isDir = statSync(full).isDirectory();
      } catch {
        continue;
      }
      if (isDir) {
        walk(full, depth + 1);
        continue;
      }
      for (const { pattern, reason } of CLEANUP_PATTERNS) {
        if (pattern.test(entry)) {
          candidates.push({ path: relative(cwd, full).split("\\").join("/"), reason });
          break;
        }
      }
    }
  };

  walk(cwd, 0);
  return candidates.sort((a, b) => a.path.localeCompare(b.path));
}

function copyDocs(templatesDir: string, targetDir: string, dryRun: boolean): InitStep {
  if (!existsSync(templatesDir)) {
    return { id: "docs", label: "Documentation skeleton", status: "failed", detail: `templates missing: ${templatesDir}` };
  }
  if (existsSync(targetDir)) {
    const existing = readdirSync(targetDir).filter((name) => name.endsWith(".md"));
    return {
      id: "docs",
      label: "Documentation skeleton",
      status: "skipped",
      detail: `novahiz-docs/ already has ${existing.length} file(s)`
    };
  }
  if (dryRun) {
    return {
      id: "docs",
      label: "Documentation skeleton",
      status: "dry-run",
      detail: `would create ${DOC_FILES.length} files under novahiz-docs/`
    };
  }
  try {
    mkdirSync(targetDir, { recursive: true });
    for (const file of DOC_FILES) {
      const src = join(templatesDir, file);
      if (existsSync(src)) copyFileSync(src, join(targetDir, file));
    }
    return {
      id: "docs",
      label: "Documentation skeleton",
      status: "created",
      detail: `${DOC_FILES.length} files in novahiz-docs/`
    };
  } catch (error) {
    return {
      id: "docs",
      label: "Documentation skeleton",
      status: "failed",
      detail: (error as Error).message
    };
  }
}

function initMemory(cwd: string, dryRun: boolean, seed: boolean, project: ProjectInfo): InitStep {
  const root = memoryRoot(cwd);
  if (dryRun) {
    const present = existsSync(root);
    return {
      id: "memory",
      label: "Project memory",
      status: "dry-run",
      detail: present ? "project-memory/ already present, seed would append" : "would create project-memory/"
    };
  }
  try {
    const index = ensureMemoryRoot(root);
    const seeded = index.slots.length === 0 && seed;
    if (seeded) {
      const stackLine = project.markers.length > 0 ? project.markers.join(", ") : "no manifest detected";
      writeEntry({
        title: "Project baseline",
        description: `Initial memory for ${project.name}`,
        tags: ["init", project.kind],
        root,
        content: [
          `Name: ${project.name}`,
          project.version ? `Version: ${project.version}` : null,
          `Kind: ${project.kind}`,
          `Markers: ${stackLine}`,
          `Initialized: ${new Date().toISOString()}`,
          "",
          "Next: fill novahiz-docs/ from a deep read of the codebase (skill novahiz-init)."
        ]
          .filter((line): line is string => line !== null)
          .join("\n")
      });
    }
    // Le registre d'identifiants existe des l'initialisation, meme vide: sans
    // ce slot le bloc injecte n'apparait qu'apres le premier `credentials set`,
    // ce qui donnait l'impression que la fonctionnalite n'existait pas.
    let credentialsSlot = "";
    try {
      credentialsSlot = ensureCredentialIndexSlot(root).id;
    } catch {
      // Un coffre illisible ou une cle absente ne bloque pas l'init.
    }
    return {
      id: "memory",
      label: "Project memory",
      status: "created",
      detail: seeded
        ? `project-memory/ created with baseline slot${credentialsSlot ? ` + credentials index ${credentialsSlot}` : ""}`
        : `project-memory/ ready (${index.slots.length} slot(s))${credentialsSlot ? `, credentials index ${credentialsSlot}` : ""}`
    };
  } catch (error) {
    return {
      id: "memory",
      label: "Project memory",
      status: "failed",
      detail: (error as Error).message
    };
  }
}

export function ensureProjectVerifyConfig(cwd: string): "created" | "exists" | "failed" {
  const dir = join(cwd, ".novahiz");
  const file = join(dir, "verify.json");
  if (existsSync(file)) return "exists";
  // A project that cannot declare what proves its work cannot use novahiz_verify.
  // Detect the usual scripts once, at init time, so every new project starts
  // with a usable contract instead of an empty promise.
  const commands: Record<string, string> = {};
  try {
    const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8")) as { scripts?: Record<string, unknown> };
    const scripts = pkg.scripts ?? {};
    const candidates: Record<string, string[]> = {
      typecheck: ["typecheck", "tsc"],
      test: ["test", "test:unit", "test:ci"],
      lint: ["lint", "eslint"],
      build: ["build"]
    };
    for (const [name, keys] of Object.entries(candidates)) {
      const key = keys.find((candidate) => typeof scripts[candidate] === "string");
      if (key) commands[name] = `npm run ${key}`;
    }
  } catch {
    // No package.json (or unreadable): the file is still created, empty, with
    // the shape a human can fill in.
  }
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, `${JSON.stringify({ commands }, null, 2)}\n`, "utf8");
    return "created";
  } catch {
    return "failed";
  }
}

function projectDoctor(project: ProjectInfo): InitStep {
  if (project.markers.length === 0) {
    return {
      id: "doctor",
      label: "Project detection",
      status: "failed",
      detail: "no package.json, Cargo.toml, pyproject.toml, go.mod, or .git in cwd"
    };
  }
  return {
    id: "doctor",
    label: "Project detection",
    status: "created",
    detail: `${project.kind}: ${project.name}${project.version ? `@${project.version}` : ""} (${project.markers.join(", ")})`
  };
}

// Advisory: report where the Impeccable design context stands. Never writes,
// never fails — `impeccable init` itself is an agent workflow (it asks the
// user questions), so the CLI only detects and points at the next command.
function impeccableContext(home: string, cwd: string, dryRun: boolean): InitStep {
  const label = "Impeccable context";
  let indexAvailable = false;
  let installed = false;
  try {
    const spec = loadSpec(home);
    const index = loadInstalledSkills(spec);
    indexAvailable = index.available;
    installed = index.available && index.skills.has("impeccable");
  } catch {
    // A broken catalog must not fail init; the step degrades to "unavailable".
  }
  const product = findContextFile(cwd, "PRODUCT.md");
  const design = findContextFile(cwd, "DESIGN.md");
  const rel = (path: string): string => relative(cwd, path).split("\\").join("/");
  const state = [product ? `PRODUCT.md at ${rel(product)}` : null, design ? `DESIGN.md at ${rel(design)}` : null]
    .filter((part): part is string => part !== null)
    .join(", ");

  if (!indexAvailable) {
    return { id: "impeccable", label, status: "skipped", detail: "skills index unavailable, run novahiz sync to detect skills" };
  }
  if (!installed) {
    return { id: "impeccable", label, status: "skipped", detail: "skill not installed (optional: npx skills add pbakaus/impeccable)" };
  }
  if (!product) {
    return {
      id: "impeccable",
      label,
      status: "skipped",
      detail: `${state || "no context files"} — PRODUCT.md missing`,
      advice: "Run /impeccable init in an agent to capture product context (audience, goals, constraints)."
    };
  }
  return {
    id: "impeccable",
    label,
    status: dryRun ? "dry-run" : "created",
    detail: state + (design ? "" : " — no DESIGN.md yet (run /impeccable document to record a visual system)")
  };
}

/** Étape Obsidian : quand un vault existe et que le projet est détecté, le
 *  dossier projet apparaît dans le vault (docs/journal/decisions + binding) —
 *  c'est le prompt 2 : initialiser un projet crée sa place dans Obsidian.
 *  Sans vault ou sans signal de branche, l'étape saute avec un conseil : init
 *  ne doit jamais échouer pour ça, et aucun dossier n'est inventé (prompt 5). */
function obsidianProject(dryRun: boolean, project: ProjectInfo): InitStep {
  const label = "Obsidian project folder";
  const name = project.name.trim();
  if (name.length === 0) {
    return { id: "obsidian", label, status: "skipped", detail: "no project name detected (package.json)" };
  }
  let result;
  try {
    result = projectInit(name, undefined, !dryRun);
  } catch (error) {
    return { id: "obsidian", label, status: "failed", detail: String(error).slice(0, 160) };
  }
  if (result.domain.length === 0) {
    const reason = result.warnings[0] ?? "no branch signal";
    return {
      id: "obsidian",
      label,
      status: "skipped",
      detail: reason,
      advice: `Link it: novahiz second-memory project-init --name <project> --branch Domain/Branch --apply`
    };
  }
  const created = result.actions.filter((action) => action.startsWith("create folder")).length;
  const existing = result.actions.filter((action) => action.startsWith("exists")).length;
  const where = `${result.domain}/${result.branch}/${result.slug}`;
  if (dryRun) {
    return { id: "obsidian", label, status: "dry-run", detail: `${where}: ${created} folder(s) would be created, ${existing} already there` };
  }
  if (result.warnings.length > 0) {
    return { id: "obsidian", label, status: created > 0 ? "created" : "failed", detail: `${where}: ${result.warnings.join("; ").slice(0, 160)}` };
  }
  return {
    id: "obsidian",
    label,
    status: created > 0 ? "created" : "skipped",
    detail: created > 0 ? `${where}: ${created} folder(s) + binding` : `${where}: already initialized`
  };
}

/** Étape de suite : la place existe-t-elle, on la remplit.
 *  Recopie `<projet>/novahiz-docs/` dans le `<docs>/<slug>/` du vault. Elle
 *  hérite du verdict d'`obsidianProject` au lieu d'en dériver un second : si le
 *  dossier projet n'a pas pu être posé, il n'y a aucune cible légitime et cette
 *  étape se tait plutôt que d'en tenter une. Sans vault, sans binding ou sans
 *  dossier cible, elle saute avec le conseil exact ; aucun dossier n'est
 *  inventé (contrainte 1) et aucune copie ne part dans le vide. */
function obsidianDocs(cwd: string, dryRun: boolean, project: ProjectInfo, folder: InitStep): InitStep {
  const label = "Obsidian project docs";
  if (folder.status !== "created" && folder.status !== "skipped") {
    return { id: "obsidian-docs", label, status: "skipped", detail: `project folder not ready — see "${folder.label}"` };
  }
  const name = project.name.trim();
  if (name.length === 0) {
    return { id: "obsidian-docs", label, status: "skipped", detail: "no project name detected (package.json)" };
  }
  let result;
  try {
    result = syncProjectDocsToVault(name, join(cwd, "novahiz-docs"), !dryRun);
  } catch (error) {
    return { id: "obsidian-docs", label, status: "failed", detail: String(error).slice(0, 160) };
  }
  const where = result.target.length > 0 ? result.target : `${result.domain}/${result.branch}/${result.slug}`;
  if (result.warnings.length > 0 && result.copied.length === 0) {
    return {
      id: "obsidian-docs",
      label,
      status: "skipped",
      detail: `${where}: ${result.warnings.join("; ").slice(0, 160)}`,
      advice: result.target.length > 0 ? undefined : `Link it: novahiz second-memory project-init --name <project> --branch Domain/Branch --apply`
    };
  }
  const counts = `${result.copied.length} file(s)${result.absent.length > 0 ? `, ${result.absent.length} absent` : ""}`;
  if (dryRun) {
    return { id: "obsidian-docs", label, status: "dry-run", detail: `${where}: ${counts} would be copied` };
  }
  if (result.warnings.length > 0) {
    return { id: "obsidian-docs", label, status: "failed", detail: `${where}: ${result.warnings.join("; ").slice(0, 160)}` };
  }
  return {
    id: "obsidian-docs",
    label,
    status: result.copied.length > 0 ? "created" : "skipped",
    detail: result.copied.length > 0 ? `${where}: ${counts} mirrored` : `${where}: nothing to copy`
  };
}

export function commandInit(parsed: Parsed): void {
  const cwd = process.cwd();
  const hadPackage = existsSync(join(cwd, "package.json"));
  const home = NovahizHome();
  const dryRun = flagOn(parsed, "dry-run");
  const docsOnly = flagOn(parsed, "docs-only");
  const memoryOnly = flagOn(parsed, "memory-only");
  const noSeed = flagOn(parsed, "no-seed");
  const applyCleanup = flagOn(parsed, "apply") && !dryRun;

  const project = detectProject(cwd);
  const steps: InitStep[] = [];

  steps.push(projectDoctor(project));

  const runMemory = !docsOnly;
  const runDocs = !memoryOnly;
  const runCleanup = !docsOnly && !memoryOnly;

  if (runMemory) steps.push(initMemory(cwd, dryRun, !noSeed, project));
  if (runDocs) {
    const templates = join(home, "skills", "novahiz-docs", "templates");
    steps.push(copyDocs(templates, join(cwd, "novahiz-docs"), dryRun));
  }

  if (!docsOnly && !memoryOnly) {
    if (dryRun) {
      steps.push({
        id: "autodocs",
        label: "Auto docs config",
        status: "dry-run",
        detail: "would write .novahiz/config.json with autoDocs=true"
      });
    } else {
      const status = ensureProjectAutoDocsConfig(cwd);
      steps.push({
        id: "autodocs",
        label: "Auto docs config",
        status: status === "failed" ? "failed" : status === "created" ? "created" : "skipped",
        detail: status === "failed" ? "could not write .novahiz/config.json" : `.novahiz/config.json ${status}`
      });
    }
    steps.push(impeccableContext(home, cwd, dryRun));
    if (dryRun) {
      steps.push({
        id: "verify-config",
        label: "Verification commands",
        status: "dry-run",
        detail: "would write .novahiz/verify.json with the detected test/typecheck/lint/build scripts"
      });
    } else {
      const verifyStatus = ensureProjectVerifyConfig(cwd);
      steps.push({
        id: "verify-config",
        label: "Verification commands",
        status: verifyStatus === "failed" ? "failed" : verifyStatus === "created" ? "created" : "skipped",
        detail:
          verifyStatus === "failed"
            ? "could not write .novahiz/verify.json"
            : verifyStatus === "exists"
              ? ".novahiz/verify.json already exists (left untouched)"
              : ".novahiz/verify.json created with the detected scripts"
      });
    }
    if (dryRun) {
      steps.push({
        id: "quality",
        label: "Quality policy",
        status: "dry-run",
        detail: "would write .prettierrc.json, .prettierignore, .editorconfig and .novahiz/quality.json"
      });
    } else {
      const quality = qualityInit(cwd);
      let detail = `${quality.written.length} quality file(s) written`;
      if (!hadPackage && quality.installCommands.length > 0) {
        const installed = qualityInstall(cwd);
        const failed = installed.results.filter((entry) => entry.status !== 0);
        detail += `; ${installed.results.length - failed.length}/${installed.results.length} toolchain(s) installed`;
        if (failed.length > 0) detail += `; failed: ${failed.map((entry) => entry.command).join(", ")}`;
      } else if (quality.installCommands.length > 0) {
        detail += `; run: ${quality.installCommands.join(" | ")}`;
      }
      steps.push({
        id: "quality",
        label: "Quality policy",
        status: quality.report.ready ? "skipped" : "created",
        detail,
        advice: quality.report.ready ? undefined : "novahiz format && novahiz format:check"
      });
    }
    const folder = obsidianProject(dryRun, project);
    steps.push(folder);
    steps.push(obsidianDocs(cwd, dryRun, project, folder));
  }

  let cleanup: CleanupCandidate[] = [];
  let cleanupApplied = 0;
  if (runCleanup) {
    cleanup = scanCleanup(cwd);
    if (applyCleanup && cleanup.length > 0) {
      const removed: string[] = [];
      for (const candidate of cleanup) {
        try {
          rmSync(join(cwd, candidate.path), { force: true });
          removed.push(candidate.path);
        } catch {
          // keep going; the count reflects what succeeded
        }
      }
      cleanupApplied = removed.length;
      cleanup = cleanup.filter((item) => !removed.includes(item.path));
    }
    steps.push({
      id: "cleanup",
      label: "Cleanup candidates",
      status: applyCleanup ? "created" : dryRun || cleanup.length > 0 ? "dry-run" : "skipped",
      detail: applyCleanup
        ? `removed ${cleanupApplied} file(s)`
        : cleanup.length > 0
          ? `${cleanup.length} candidate(s), none deleted (use --apply after review)`
          : "nothing safe to propose"
    });
  } else {
    steps.push({ id: "cleanup", label: "Cleanup candidates", status: "skipped", detail: "skipped by scope flag" });
  }

  const failed = steps.filter((step) => step.status === "failed");
  const advice = steps.find((step) => step.advice !== undefined)?.advice ?? null;
  const nextLine = ["Run the novahiz-init skill in an agent to fill docs and deepen memory.", advice]
    .filter((part): part is string => part !== null)
    .join(" ");
  const value = {
    cwd,
    home,
    dryRun,
    project,
    steps,
    cleanup,
    cleanupApplied,
    next: failed.length === 0 ? nextLine : null,
    failed: failed.map((step) => step.id)
  };

  emit(parsed, value, () => {
    const lines = [
      ui.heading(dryRun ? "novahiz init (dry-run)" : "novahiz init"),
      ui.kv([
        ["Project", `${project.name}${project.version ? `@${project.version}` : ""}`],
        ["Cwd", cwd],
        ["Home", home]
      ]),
      "",
      ui.table(
        ["step", "status", "detail"],
        steps.map((step) => [
          step.label,
          step.status === "failed"
            ? ui.status(false)
            : step.status === "created"
              ? ui.status(true)
              : ui.style("dim", step.status),
          step.detail
        ])
      ),
      ""
    ];
    if (cleanup.length > 0 && !applyCleanup) {
      lines.push(ui.heading("Cleanup (not applied)"));
      for (const item of cleanup) lines.push(`  ${item.path}  ${ui.style("dim", item.reason)}`);
      lines.push("");
    }
    lines.push(
      failed.length > 0
        ? ui.style("red", `${failed.length} step(s) failed.`)
        : ui.style(
            "green",
            dryRun ? "Dry-run only. Re-run without --dry-run to write." : "Scaffold ready. Load the novahiz-init skill to finish."
          )
    );
    return lines.join("\n");
  });

  if (failed.length > 0) process.exitCode = 1;
}
