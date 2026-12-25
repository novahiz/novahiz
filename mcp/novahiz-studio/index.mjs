#!/usr/bin/env node
// mcp/novahiz-studio/index.mjs — studio video MCP server (stdio, JSON-RPC).
//
// Same transport as novahiz-gate: newline-delimited JSON-RPC on stdio, zero
// npm dependency beyond the modules in ./lib. Tools are narrow and typed:
// no `action` enum, one verb per tool.
import { createInterface } from "node:readline";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  StudioError,
  commitOps,
  createProject,
  diffVersions,
  listProjects,
  loadProject,
  normalizeRelPath,
  readProjectFile,
  restoreVersion
} from "./lib/store.mjs";
import { activeJob, cancelJob, listJobs, readJob, readLog } from "./lib/jobs.mjs";
import { cliDoctor, rendersDir, startRender } from "./lib/render.mjs";
import { verifyRenderedFile } from "./lib/verify.mjs";
import { getTemplate, listTemplates, loadCatalog } from "./lib/templates.mjs";
import { importAsset, listAssets } from "./lib/assets.mjs";
import { resolveMediaTools } from "./lib/media.mjs";
import { studioPreflight } from "./lib/preflight.mjs";
import { QUESTIONS, FOLLOW_UPS, startBrief, answerBrief, readBrief, briefStatus, renderBriefMarkdown } from "./lib/brief.mjs";
import { extractReferenceFrames, saveStyleSkill } from "./lib/reference.mjs";

const here = dirname(fileURLToPath(import.meta.url));
let SERVER_VERSION = "0.0.0";
try {
  SERVER_VERSION = JSON.parse(readFileSync(join(here, "..", "..", "package.json"), "utf8")).version ?? SERVER_VERSION;
} catch {
  /* keep default */
}
const SERVER_INFO = { name: "novahiz-studio", version: SERVER_VERSION };
const SUPPORTED_PROTOCOLS = ["2024-11-05", "2025-06-18"];

const projectRootProp = { type: "string", description: "Project root that owns .novahiz/studio/. Defaults to the server working directory." };
const projectIdProp = { type: "string", description: "Project id: lowercase letters, digits and dashes." };

const TOOLS = [
  {
    name: "novahiz_studio_projects_list",
    description: "List studio video projects under <projectRoot>/.novahiz/studio, newest first.",
    inputSchema: { type: "object", properties: { projectRoot: projectRootProp } }
  },
  {
    name: "novahiz_studio_project_create",
    description: "Create a project with a minimal valid HyperFrames composition (version v1). Optionally attach a motion-guide reference from templateId.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        title: { type: "string", description: "Project title, also the initial headline." },
        ratio: { type: "string", enum: ["16:9", "9:16", "1:1", "4:5"], description: "Canvas ratio (default 16:9)." },
        fps: { type: "number", description: "Frames per second, 1-120 (default 30)." },
        duration: { type: "number", description: "Duration in seconds, 0.5-600 (default 6)." },
        templateId: { type: "string", description: "Optional motion-<uuid> guide id to attach as references/<id>.md." },
        projectRoot: projectRootProp
      },
      required: ["projectId", "title"]
    }
  },
  {
    name: "novahiz_studio_project_get",
    description: "Read a project: metadata, versions, head file list, assets and latest jobs.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        includeFiles: { type: "boolean", description: "Include head file paths (default true)." },
        projectRoot: projectRootProp
      },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_file_read",
    description: "Read one file from a project version (head by default). Text comes as utf8, binary as base64.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        path: { type: "string", description: "Path relative to the project root, e.g. index.html." },
        versionId: { type: "string", description: "Version id such as v2; defaults to head." },
        projectRoot: projectRootProp
      },
      required: ["projectId", "path"]
    }
  },
  {
    name: "novahiz_studio_files_apply",
    description:
      "Apply typed file ops (write, writeBase64, delete, rename, splice) as one all-or-nothing commit. A failure changes nothing.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        ops: {
          type: "array",
          description: "Ordered ops. write{path,content}; writeBase64{path,contentBase64}; delete{path}; rename{from,to}; splice{path,splices:[[offset,deleteBytes,insert]]}.",
          items: { type: "object" }
        },
        expectRevision: { type: "string", description: "Optimistic lock: head revision must match or the commit is refused." },
        summary: { type: "string", description: "Short description stored with the version." },
        projectRoot: projectRootProp
      },
      required: ["projectId", "ops"]
    }
  },
  {
    name: "novahiz_studio_version_restore",
    description: "Restore an earlier version as a new version (source=restore). History is never rewritten.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        versionId: { type: "string", description: "Version to restore, e.g. v2." },
        expectRevision: { type: "string", description: "Optimistic lock on the current head revision." },
        projectRoot: projectRootProp
      },
      required: ["projectId", "versionId"]
    }
  },
  {
    name: "novahiz_studio_diff",
    description: "Compare two project versions by path: added, removed, changed.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        fromVersionId: { type: "string", description: "Base version, e.g. v1." },
        toVersionId: { type: "string", description: "Target version; defaults to head." },
        projectRoot: projectRootProp
      },
      required: ["projectId", "fromVersionId"]
    }
  },
  {
    name: "novahiz_studio_assets_list",
    description: "List files under assets/ in the project head with sha256 and byte size.",
    inputSchema: { type: "object", properties: { projectId: projectIdProp, projectRoot: projectRootProp }, required: ["projectId"] }
  },
  {
    name: "novahiz_studio_asset_import",
    description: "Import an image, video, audio or font into assets/ after validating extension, magic bytes and size, committing one version.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        path: { type: "string", description: "Destination path under assets/, e.g. assets/logo.png." },
        sourcePath: { type: "string", description: "Local file to read (absolute, or relative to projectRoot)." },
        contentBase64: { type: "string", description: "Inline base64 payload for small assets." },
        expectRevision: { type: "string", description: "Optimistic lock on the current head revision." },
        summary: { type: "string" },
        projectRoot: projectRootProp
      },
      required: ["projectId", "path"]
    }
  },
  {
    name: "novahiz_studio_preflight",
    description:
      "Check a studio project before rendering: composition root attributes against project metadata, referenced assets present in the committed tree, and Three.js doctrine for 3D compositions. Read-only. novahiz_studio_render_start runs these checks automatically and refuses on errors.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        projectRoot: projectRootProp
      },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_render_start",
    description: "Queue a HyperFrames render job for the head version (one running job per project). Returns the job id immediately.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        quality: { type: "string", enum: ["draft", "looks", "delivery"], description: "Render quality (default looks)." },
        versionId: { type: "string", description: "Version to render; defaults to head." },
        projectRoot: projectRootProp
      },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_render_status",
    description: "Get one job by id, or the active job and the most recent jobs when jobId is omitted.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        jobId: { type: "string", description: "Job id such as job_xxxxxxxxxxxx." },
        projectRoot: projectRootProp
      },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_render_log",
    description: "Read the tail of a render job log.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        jobId: { type: "string", description: "Job id; defaults to the active or latest job." },
        tailLines: { type: "number", description: "Lines from the end (default 120, max 500)." },
        projectRoot: projectRootProp
      },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_render_cancel",
    description: "Cancel the active render job (default) or a given job by killing its whole process tree.",
    inputSchema: {
      type: "object",
      properties: { projectId: projectIdProp, jobId: { type: "string" }, projectRoot: projectRootProp },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_verify_render",
    description:
      "Verify a rendered mp4: ffprobe, full decode, dimensions/fps/duration against the composition, freeze/black observations, optional frame extraction.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        jobId: { type: "string", description: "Render job id; defaults to the latest completed render job." },
        extractFrames: { type: "boolean", description: "Extract 3 PNG frames (10%, 50%, 90%) for visual review." },
        projectRoot: projectRootProp
      },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_template_list",
    description: "Search the imported motion-guide catalogue (guide text only; not runnable templates).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Free-text match on title, summary, style, use cases, visual types." },
        useCase: { type: "string", description: "Filter on promotional use case, e.g. launch." },
        limit: { type: "number", description: "Max entries (default 20, max 50)." },
        offset: { type: "number", description: "Offset for paging." }
      }
    }
  },
  {
    name: "novahiz_studio_template_get",
    description: "Read one motion guide: metadata, motion.md and TEMPLATE.md text.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Template id motion-<uuid>." } }, required: ["id"] }
  },
  {
    name: "novahiz_studio_brief_start",
    description:
      "Start or resume the production-complete adaptive video brief for a studio project. Returns the ordered questions with their rationale and the current status. Use before writing any composition.",
    inputSchema: {
      type: "object",
      properties: { projectId: projectIdProp, projectRoot: projectRootProp },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_brief_answer",
    description:
      "Record one answer to the studio brief, then return the pointed follow-ups triggered by that answer and the next question. Vague adjectives, references, live shooting, 3D, UI capture and fixed budgets each open specific questions.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        questionId: { type: "string", description: "Question id from novahiz_studio_brief_start or a triggered follow-up." },
        answer: { type: "string", description: "Client answer; for single-choice questions, one of the declared options." },
        projectRoot: projectRootProp
      },
      required: ["projectId", "questionId", "answer"]
    }
  },
  {
    name: "novahiz_studio_brief_get",
    description:
      "Return the current brief status and, when ready for sign-off, the one-page creative brief markdown derived from the answers.",
    inputSchema: {
      type: "object",
      properties: { projectId: projectIdProp, projectRoot: projectRootProp },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_reference_frames",
    description:
      "Extract 20-30 timestamped PNG frames from a reference video (local file or confirmed public URL via external yt-dlp) and write a layered VIDEO.md with six analysis sections. Frames live outside the composition tree. Refuses a URL until rightsConfirmed is true.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        sourcePath: { type: "string", description: "Absolute path to a local reference video." },
        sourceUrl: { type: "string", description: "Public video URL fetched with external yt-dlp (requires rightsConfirmed)." },
        rightsConfirmed: { type: "boolean", description: "The user confirmed rights to analyse this reference (required for sourceUrl)." },
        minFrames: { type: "number", description: "Lower bound, clamped to 20." },
        maxFrames: { type: "number", description: "Upper bound, clamped to 30." },
        refId: { type: "string", description: "Optional stable reference id." },
        projectRoot: projectRootProp
      },
      required: ["projectId"]
    }
  },
  {
    name: "novahiz_studio_style_save",
    description:
      "Create a Novahiz-authored reusable style skill inside the studio project from the Creative Director's six-layer findings, so later videos in the same family stay coherent. Returns a draft skill to be checked by the gate and the originality control before catalogue promotion.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: projectIdProp,
        styleName: { type: "string", description: "Kebab-case style slug, e.g. charcoal-editorial." },
        palette: { type: "array", items: { type: "string" } },
        typography: { type: "string" },
        camera: { type: "string" },
        motion: { type: "string" },
        sound: { type: "string" },
        mustHaves: { type: "array", items: { type: "string" } },
        mustAvoids: { type: "array", items: { type: "string" } },
        referenceFrames: { type: "array", items: { type: "string" } },
        projectRoot: projectRootProp
      },
      required: ["projectId", "styleName"]
    }
  },
  {
    name: "novahiz_studio_doctor",
    description: "Report the renderer CLI version, browser resolution and motion-guide catalogue count.",
    inputSchema: { type: "object", properties: { projectRoot: projectRootProp } }
  }
];

function negotiateProtocol(requested) {
  return SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[SUPPORTED_PROTOCOLS.length - 1];
}

function toolResult(value, isError = false) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text }], isError };
}

function requireString(args, key) {
  const value = args?.[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid params: ${key} must be a non-empty string`);
  }
  return value.trim();
}

function optionalString(args, key) {
  const value = args?.[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`Invalid params: ${key} must be a string`);
  return value.trim() || undefined;
}

function optionalNumber(args, key, fallback, min, max) {
  const value = args?.[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Invalid params: ${key} must be a number`);
  if (value < min || value > max) throw new Error(`Invalid params: ${key} must be between ${min} and ${max}`);
  return value;
}

function resolveRoot(args) {
  const raw = optionalString(args, "projectRoot");
  return raw ? resolve(raw) : process.cwd();
}

function requireProjectId(args) {
  return requireString(args, "projectId").toLowerCase();
}

function summarizeJob(job) {
  return {
    jobId: job.jobId,
    kind: job.kind,
    state: job.state,
    createdAt: job.createdAt,
    startedAt: job.startedAt ?? null,
    endedAt: job.endedAt ?? null,
    versionId: job.versionId ?? null,
    revision: job.revision ?? null,
    progress: job.progress ?? null,
    output: job.output ?? null,
    error: job.error ?? null,
    pid: job.pid ?? null
  };
}

function versionBrief(version) {
  return {
    versionId: version.versionId,
    versionNumber: version.versionNumber,
    revision: version.revision,
    source: version.source,
    summary: version.summary,
    createdAt: version.createdAt,
    fileCount: Object.keys(version.files).length
  };
}

function normalizeOp(op) {
  if (!op || typeof op !== "object" || Array.isArray(op)) throw new Error("Invalid params: each op must be an object");
  if (op.op === "writeBase64") {
    if (typeof op.path !== "string" || typeof op.contentBase64 !== "string") {
      throw new Error("Invalid params: writeBase64 needs path and contentBase64");
    }
    return { op: "writeBytes", path: normalizeRelPath(op.path), buffer: Buffer.from(op.contentBase64, "base64") };
  }
  if (op.op === "write" || op.op === "delete" || op.op === "rename" || op.op === "splice") return op;
  throw new Error(`Invalid params: unsupported op ${String(op.op)}`);
}

async function handleTool(name, args) {
  switch (name) {
    case "novahiz_studio_projects_list": {
      return toolResult({ projects: listProjects(resolveRoot(args)) });
    }
    case "novahiz_studio_project_create": {
      const projectId = requireProjectId(args);
      const title = requireString(args, "title");
      const ratio = optionalString(args, "ratio") ?? "16:9";
      if (!["16:9", "9:16", "1:1", "4:5"].includes(ratio)) throw new Error("Invalid params: ratio must be 16:9, 9:16, 1:1 or 4:5");
      const fps = optionalNumber(args, "fps", 30, 1, 120);
      const duration = optionalNumber(args, "duration", 6, 0.5, 600);
      const templateId = optionalString(args, "templateId");
      const extraFiles = {};
      let template = null;
      if (templateId) {
        const guide = getTemplate({ id: templateId });
        extraFiles[`references/${templateId}.md`] = `# Reference guide: ${guide.title}\n\n${guide.guide.motion}\n\n---\n\n${guide.guide.template}\n`;
        template = { id: guide.id, title: guide.title };
      }
      const created = createProject(resolveRoot(args), {
        projectId,
        title,
        ratio,
        fps,
        duration,
        extraFiles,
        templateId: template?.id ?? null
      });
      return toolResult({ projectId, ...created, template });
    }
    case "novahiz_studio_project_get": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      const { meta } = loadProject(root, projectId);
      const head = meta.versions.at(-1) ?? null;
      const includeFiles = args?.includeFiles !== false;
      let files = null;
      if (includeFiles && head) files = Object.keys(head.files).sort();
      const jobs = listJobs(root, projectId, 10);
      return toolResult({
        projectId,
        title: meta.title,
        ratio: meta.ratio,
        fps: meta.fps,
        duration: meta.duration,
        templateId: meta.templateId ?? null,
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
        currentVersionId: head?.versionId ?? null,
        revision: head?.revision ?? null,
        versions: meta.versions.map(versionBrief),
        files,
        assets: listAssets(root, projectId),
        activeJob: activeJob(root, projectId),
        recentJobs: jobs
      });
    }
    case "novahiz_studio_file_read": {
      const projectId = requireProjectId(args);
      const path = requireString(args, "path");
      const versionId = optionalString(args, "versionId") ?? null;
      return toolResult(readProjectFile(resolveRoot(args), projectId, path, versionId));
    }
    case "novahiz_studio_files_apply": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      if (!Array.isArray(args?.ops) || args.ops.length === 0) throw new Error("Invalid params: ops must be a non-empty array");
      if (args.ops.length > 200) throw new Error("Invalid params: at most 200 ops per call");
      const ops = args.ops.map(normalizeOp);
      const expectRevision = optionalString(args, "expectRevision");
      const summary = optionalString(args, "summary") ?? `Apply ${ops.length} op(s)`;
      const committed = commitOps(root, projectId, { ops, expectRevision, summary });
      return toolResult({ projectId, ops: ops.length, ...committed });
    }
    case "novahiz_studio_version_restore": {
      const projectId = requireProjectId(args);
      const versionId = requireString(args, "versionId");
      const expectRevision = optionalString(args, "expectRevision");
      return toolResult({ projectId, ...restoreVersion(resolveRoot(args), projectId, versionId, { expectRevision }) });
    }
    case "novahiz_studio_diff": {
      const projectId = requireProjectId(args);
      const fromVersionId = requireString(args, "fromVersionId");
      const toVersionId = optionalString(args, "toVersionId") ?? null;
      return toolResult({ projectId, ...diffVersions(resolveRoot(args), projectId, fromVersionId, toVersionId) });
    }
    case "novahiz_studio_assets_list": {
      const projectId = requireProjectId(args);
      return toolResult({ projectId, assets: listAssets(resolveRoot(args), projectId) });
    }
    case "novahiz_studio_asset_import": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      const path = requireString(args, "path");
      const sourcePath = optionalString(args, "sourcePath");
      const contentBase64 = optionalString(args, "contentBase64");
      const expectRevision = optionalString(args, "expectRevision");
      const summary = optionalString(args, "summary");
      return toolResult({ projectId, ...importAsset(root, projectId, { path, sourcePath, contentBase64, expectRevision, summary }) });
    }
    case "novahiz_studio_preflight": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      return toolResult(studioPreflight(root, projectId));
    }
    case "novahiz_studio_render_start": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      const quality = optionalString(args, "quality") ?? "looks";
      const versionId = optionalString(args, "versionId");
      const preflight = studioPreflight(root, projectId);
      if (!preflight.ok) {
        throw new StudioError(
          "PREFLIGHT_FAILED",
          `studio preflight found ${preflight.errors.length} blocking issue(s): ${preflight.errors.map((e) => e.detail).join("; ")}`
        );
      }
      return toolResult({ ...startRender(root, projectId, { quality, versionId }), preflight });
    }
    case "novahiz_studio_render_status": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      const jobId = optionalString(args, "jobId");
      if (jobId) return toolResult({ job: summarizeJob(readJob(root, projectId, jobId)) });
      const active = activeJob(root, projectId);
      const recent = listJobs(root, projectId, 10);
      return toolResult({ active, recent });
    }
    case "novahiz_studio_render_log": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      let jobId = optionalString(args, "jobId");
      if (!jobId) {
        const active = activeJob(root, projectId);
        const latest = listJobs(root, projectId, 1)[0] ?? null;
        jobId = active?.jobId ?? latest?.jobId ?? null;
      }
      if (!jobId) throw new StudioError("JOB_NOT_FOUND", "No job to read");
      const tailLines = optionalNumber(args, "tailLines", 120, 1, 500);
      const text = readLog(root, projectId, jobId, 200_000);
      const lines = text.split(/\r?\n/);
      return toolResult({ jobId, lines: lines.slice(-tailLines).join("\n"), truncated: lines.length > tailLines });
    }
    case "novahiz_studio_render_cancel": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      let jobId = optionalString(args, "jobId");
      if (!jobId) {
        const active = activeJob(root, projectId);
        if (!active) return toolResult({ cancelled: false, reason: "no active job" });
        jobId = active.jobId;
      }
      return toolResult(cancelJob(root, projectId, jobId, "agent cancel"));
    }
    case "novahiz_studio_verify_render": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      let jobId = optionalString(args, "jobId");
      if (!jobId) {
        const completed = listJobs(root, projectId, 50).find((job) => job.kind === "render" && job.state === "completed");
        if (!completed) throw new StudioError("NO_COMPLETED_RENDER", "No completed render job in this project");
        jobId = completed.jobId;
      }
      const job = readJob(root, projectId, jobId);
      if (job.kind !== "render") throw new StudioError("NOT_A_RENDER_JOB", `${jobId} is a ${job.kind} job`);
      const file = join(rendersDir(root, projectId), `${jobId}.mp4`);
      const extractFrames = args?.extractFrames === true;
      const framesDir = join(rendersDir(root, projectId), jobId);
      const report = await verifyRenderedFile(root, projectId, file, { extract: extractFrames, framesDir });
      return toolResult({ projectId, jobId, ...report });
    }
    case "novahiz_studio_template_list": {
      const query = optionalString(args, "query") ?? "";
      const useCase = optionalString(args, "useCase") ?? "";
      const limit = optionalNumber(args, "limit", 20, 1, 50);
      const offset = optionalNumber(args, "offset", 0, 0, 100000);
      return toolResult(listTemplates({ query, useCase, limit, offset }));
    }
    case "novahiz_studio_template_get": {
      const id = requireString(args, "id");
      return toolResult(getTemplate({ id }));
    }
    case "novahiz_studio_brief_start": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      const brief = startBrief(root, projectId);
      return toolResult({
        projectId,
        level: brief.level,
        state: brief.state ?? "started",
        ...briefStatus(brief),
        questions: QUESTIONS.map((q) => ({ id: q.id, block: q.block, prompt: q.prompt, why: q.why, type: q.type, options: q.options ?? null, required: q.required, follows: q.follows ?? null })),
        followUpCatalogue: FOLLOW_UPS.map((f) => ({ id: f.id, prompt: f.prompt, why: f.why, type: f.type, options: f.options ?? null }))
      });
    }
    case "novahiz_studio_brief_answer": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      const questionId = requireString(args, "questionId");
      const answer = requireString(args, "answer");
      return toolResult(answerBrief(root, projectId, questionId, answer));
    }
    case "novahiz_studio_brief_get": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      const brief = readBrief(root, projectId);
      if (!brief) throw new StudioError("BRIEF_NOT_FOUND", `No brief for ${projectId}; call novahiz_studio_brief_start first`);
      const status = briefStatus(brief);
      return toolResult({
        projectId,
        level: brief.level,
        ...status,
        answers: brief.answers,
        briefMarkdown: status.ready ? renderBriefMarkdown(brief) : null
      });
    }
    case "novahiz_studio_reference_frames": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      return toolResult(extractReferenceFrames(root, projectId, {
        sourcePath: optionalString(args, "sourcePath"),
        sourceUrl: optionalString(args, "sourceUrl"),
        rightsConfirmed: args?.rightsConfirmed === true,
        minFrames: optionalNumber(args, "minFrames", 20, 20, 30),
        maxFrames: optionalNumber(args, "maxFrames", 30, 20, 30),
        refId: optionalString(args, "refId")
      }));
    }
    case "novahiz_studio_style_save": {
      const root = resolveRoot(args);
      const projectId = requireProjectId(args);
      return toolResult(saveStyleSkill(root, projectId, {
        styleName: requireString(args, "styleName"),
        palette: args?.palette,
        typography: args?.typography,
        camera: args?.camera,
        motion: args?.motion,
        sound: args?.sound,
        mustHaves: args?.mustHaves,
        mustAvoids: args?.mustAvoids,
        referenceFrames: args?.referenceFrames
      }));
    }
    case "novahiz_studio_doctor": {
      const root = resolveRoot(args);
      const doctor = cliDoctor();
      let libraryCount = null;
      try {
        libraryCount = loadCatalog().count ?? null;
      } catch {
        libraryCount = null;
      }
      return toolResult({ ...doctor, media: resolveMediaTools(), libraryCount, projectRoot: root });
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// handleTool may be async (verify). Wrap call path so both resolve uniformly.
async function callTool(name, args) {
  if (typeof name !== "string" || name.length === 0) throw new Error("Invalid params: tool name is required");
  if (args !== undefined && args !== null && (typeof args !== "object" || Array.isArray(args))) {
    throw new Error("Invalid params: arguments must be an object");
  }
  try {
    return await handleTool(name, args ?? {});
  } catch (error) {
    const raw = String(error?.message ?? error);
    if (raw.startsWith("Invalid params:") || raw.startsWith("Unknown tool:")) throw error;
    if (error instanceof StudioError) {
      return toolResult({ error: { code: error.code, message: error.message, details: error.details ?? null } }, true);
    }
    return toolResult({ error: { code: "INTERNAL", message: raw } }, true);
  }
}

async function handle(message) {
  const id = message?.id;
  const method = message?.method;
  const params = message?.params ?? {};
  const hasId = id !== undefined && id !== null;
  if (!hasId) return null;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiateProtocol(params.protocolVersion),
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    };
  }
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    try {
      const result = await callTool(params.name, params.arguments ?? {});
      return { jsonrpc: "2.0", id, result };
    } catch (error) {
      const raw = String(error?.message ?? error);
      const msg = raw.replace(/[^\x20-\x7E]/g, "").slice(0, 300);
      if (raw.startsWith("Unknown tool:")) return { jsonrpc: "2.0", id, error: { code: -32601, message: msg } };
      if (raw.startsWith("Invalid params:")) return { jsonrpc: "2.0", id, error: { code: -32602, message: msg } };
      return { jsonrpc: "2.0", id, result: toolResult({ error: { code: "INTERNAL", message: msg } }, true) };
    }
  }
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();

if (isMain) {
  if (process.argv[2] === "--call") {
    const name = String(process.argv[3] ?? "");
    let args = {};
    let parseError = null;
    try {
      const raw = process.stdin.isTTY ? "" : readFileSync(0, "utf8").trim();
      if (raw.length > 0) args = JSON.parse(raw);
    } catch (error) {
      parseError = String(error?.message ?? error);
    }
    const response = parseError
      ? { jsonrpc: "2.0", id: 1, error: { code: -32700, message: `Parse error: ${parseError}` } }
      : await handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    process.stdout.write(`${JSON.stringify(response)}\n`);
    const ok = Boolean(response?.result) && response.result.isError !== true;
    process.exit(ok ? 0 : 1);
  }
  const reader = createInterface({ input: process.stdin });
  const safeWrite = (text) => {
    try {
      process.stdout.write(text);
    } catch (err) {
      if (err?.code === "EPIPE") process.exit(0);
      throw err;
    }
  };
  reader.on("line", async (line) => {
    const trimmed = line.trim();
    if (trimmed.length === 0) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      safeWrite(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
      return;
    }
    const response = await handle(message);
    if (response) safeWrite(`${JSON.stringify(response)}\n`);
  });
  reader.on("close", () => process.exit(0));
}
