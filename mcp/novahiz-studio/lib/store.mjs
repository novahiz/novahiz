// Project store for novahiz-studio.
//
// Design constraints, all deliberate:
// - No database, no queue server, no object storage. A project is a directory
//   under `<projectRoot>/.novahiz/studio/<projectId>/`.
// - File bytes are content-addressed (`objects/<sha256>`), so a version is a
//   map of path -> sha256 and two identical files cost one object.
// - Every commit is all-or-nothing: the whole next tree is staged, hashed and
//   validated before anything under `files/` is touched. A failure mid-way
//   leaves the previous revision intact. (OpenMotion commits a prefix of an
//   ordered batch on failure; that is the bug this avoids.)
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";

const STORE_DIR = ".novahiz/studio";
const PROJECT_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const MAX_FILES = 2000;
const MAX_FILE_BYTES = 32 * 1024 * 1024;

export class StudioError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export function storeRoot(projectRoot) {
  return resolve(projectRoot, STORE_DIR);
}

export function projectDir(projectRoot, projectId) {
  assertProjectId(projectId);
  return join(storeRoot(projectRoot), projectId);
}

export function assertProjectId(projectId) {
  if (typeof projectId !== "string" || !PROJECT_ID_RE.test(projectId)) {
    throw new StudioError("INVALID_PROJECT_ID", `Invalid project id: ${String(projectId)}`);
  }
}

// Rejects absolute paths, drive letters, `..` and backslash separators. Every
// path that reaches the filesystem goes through here.
export function normalizeRelPath(path) {
  if (typeof path !== "string" || path.length === 0) {
    throw new StudioError("INVALID_PATH", "Path must be a non-empty string");
  }
  if (path.length > 400) throw new StudioError("INVALID_PATH", "Path is too long");
  const slash = path.replaceAll("\\", "/");
  if (/^[a-zA-Z]:/.test(slash) || slash.startsWith("/")) {
    throw new StudioError("INVALID_PATH", `Absolute paths are not allowed: ${path}`);
  }
  const normalized = posix.normalize(slash);
  if (normalized === "." || normalized.startsWith("../") || normalized === "..") {
    throw new StudioError("INVALID_PATH", `Path escapes the project: ${path}`);
  }
  if (normalized.split("/").some((part) => part === "" || part === ".")) {
    throw new StudioError("INVALID_PATH", `Path is not normalised: ${path}`);
  }
  return normalized;
}

export function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

// Revision = hash over the sorted path/hash pairs, so it changes when a file is
// added, removed, renamed or edited, and never when a write is a no-op.
export function revisionOf(tree) {
  const lines = Object.keys(tree)
    .sort()
    .map((path) => `${path}\u0000${tree[path]}\n`);
  return sha256(Buffer.from(lines.join(""), "utf8"));
}

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function walkFiles(root, base = root, out = []) {
  if (!existsSync(root)) return out;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, base, out);
    } else if (entry.isFile()) {
      const rel = relative(base, full).split(sep).join("/");
      out.push(rel);
    }
  }
  return out;
}

export function treeOfFiles(filesDir) {
  const tree = {};
  for (const rel of walkFiles(filesDir)) {
    tree[rel] = sha256(readFileSync(join(filesDir, rel)));
  }
  return tree;
}

function objectsDir(dir) {
  return join(dir, "objects");
}

function filesDir(dir) {
  return join(dir, "files");
}

function versionsDir(dir) {
  return join(dir, "versions");
}

function storeObject(dir, buffer) {
  const hash = sha256(buffer);
  const target = join(objectsDir(dir), hash);
  if (!existsSync(target)) {
    mkdirSync(objectsDir(dir), { recursive: true });
    writeFileSync(target, buffer);
  }
  return hash;
}

// Writes a version record and its missing objects. Idempotent: committing an
// unchanged tree returns the existing head instead of appending a version.
export function commitTree(dir, meta, tree, { source = "agent", summary = "", expectRevision } = {}) {
  const head = meta.versions.at(-1) ?? null;
  const revision = revisionOf(tree);
  if (head && head.revision === revision) {
    return { versionId: head.versionId, revision, unchanged: true, versionNumber: head.versionNumber };
  }
  if (expectRevision && head && head.revision !== expectRevision) {
    throw new StudioError("REVISION_CONFLICT", "The project changed since expectedRevision", {
      expectedRevision: expectRevision,
      currentRevision: head.revision
    });
  }
  const versionNumber = head ? head.versionNumber + 1 : 1;
  const versionId = `v${versionNumber}`;
  for (const [path, hash] of Object.entries(tree)) {
    const objectPath = join(objectsDir(dir), hash);
    if (!existsSync(objectPath)) {
      throw new StudioError("MISSING_OBJECT", `Object ${hash} for ${path} was not staged`);
    }
  }
  const record = {
    versionId,
    versionNumber,
    revision,
    source,
    summary: String(summary).slice(0, 300),
    createdAt: new Date().toISOString(),
    files: tree
  };
  writeJson(join(versionsDir(dir), `${versionId}.json`), record);
  meta.versions.push(record);
  meta.currentVersionId = versionId;
  meta.revision = revision;
  meta.updatedAt = record.createdAt;
  writeJson(join(dir, "project.json"), meta);
  return { versionId, revision, unchanged: false, versionNumber };
}

export function materialize(dir, tree) {
  const target = filesDir(dir);
  const staging = `${target}.staging`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  for (const [path, hash] of Object.entries(tree)) {
    const dest = join(staging, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, readFileSync(join(objectsDir(dir), hash)));
  }
  rmSync(target, { recursive: true, force: true });
  renameSync(staging, target);
}

export function loadProject(projectRoot, projectId) {
  const dir = projectDir(projectRoot, projectId);
  const meta = readJson(join(dir, "project.json"), null);
  if (!meta) throw new StudioError("PROJECT_NOT_FOUND", `No project ${projectId} in ${storeRoot(projectRoot)}`);
  meta.versions = readdirSync(versionsDir(dir))
    .filter((name) => name.endsWith(".json"))
    .map((name) => readJson(join(versionsDir(dir), name), null))
    .filter(Boolean)
    .sort((a, b) => a.versionNumber - b.versionNumber);
  return { dir, meta };
}

export function listProjects(projectRoot) {
  const root = storeRoot(projectRoot);
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && PROJECT_ID_RE.test(entry.name))
    .map((entry) => {
      const meta = readJson(join(root, entry.name, "project.json"), null);
      return meta ? { projectId: entry.name, ...summarize(meta) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

function summarize(meta) {
  const head = meta.versions?.at(-1) ?? null;
  return {
    title: meta.title,
    ratio: meta.ratio,
    fps: meta.fps,
    duration: meta.duration,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    currentVersionId: head?.versionId ?? meta.currentVersionId ?? null,
    revision: head?.revision ?? meta.revision ?? null,
    versions: meta.versions?.length ?? 0
  };
}

export function createProject(projectRoot, { projectId, title, ratio = "16:9", fps = 30, duration = 6, templateFiles, extraFiles = {}, templateId = null }) {
  assertProjectId(projectId);
  const dir = projectDir(projectRoot, projectId);
  if (existsSync(join(dir, "project.json"))) {
    throw new StudioError("PROJECT_EXISTS", `Project ${projectId} already exists`);
  }
  mkdirSync(join(dir, "objects"), { recursive: true });
  mkdirSync(join(dir, "versions"), { recursive: true });
  mkdirSync(filesDir(dir), { recursive: true });
  const files = { ...(templateFiles ?? defaultComposition({ title, ratio, fps, duration })), ...extraFiles };
  const tree = {};
  for (const [path, content] of Object.entries(files)) {
    const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    tree[normalizeRelPath(path)] = storeObject(dir, buffer);
  }
  const now = new Date().toISOString();
  const meta = {
    projectId,
    title,
    ratio,
    fps,
    duration,
    templateId,
    createdAt: now,
    updatedAt: now,
    currentVersionId: null,
    revision: null,
    versions: []
  };
  materialize(dir, tree);
  const committed = commitTree(dir, meta, tree, { source: "create", summary: "Initial composition" });
  return { projectId, ...committed };
}

// A minimal but valid HyperFrames composition: one root, one timed clip, an
// explicit fps/duration so the render contract is unambiguous from the start.
function defaultComposition({ title, ratio, fps, duration }) {
  const [w, h] = ratio === "9:16" ? [1080, 1920] : ratio === "1:1" ? [1080, 1080] : ratio === "4:5" ? [1080, 1350] : [1920, 1080];
  return {
    "hyperframes.json": `${JSON.stringify({ blocks: "compositions", components: "compositions/components", assets: "assets" }, null, 2)}\n`,
    "index.html": `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="compositions/main.css" />
  </head>
  <body>
    <div
      id="root"
      data-composition-id="main"
      data-width="${w}"
      data-height="${h}"
      data-fps="${fps}"
      data-duration="${duration}"
    >
      <section class="clip" data-start="0" data-duration="${duration}" data-track-index="0">
        <h1 data-hf-id="headline">${escapeHtml(title)}</h1>
      </section>
    </div>
    <script src="compositions/main.js"></script>
  </body>
</html>
`,
    "compositions/main.css": `:root { color-scheme: dark; }
html, body { margin: 0; height: 100%; background: #0b0e11; }
#root { position: relative; width: ${w}px; height: ${h}px; overflow: hidden; }
.clip { position: absolute; inset: 0; display: grid; place-items: center; }
h1 { margin: 0; font: 600 96px/1.05 system-ui, sans-serif; color: #f4f6f8; letter-spacing: -0.02em; }
`,
    "compositions/main.js": `window.__timelines = window.__timelines || {};
window.__timelines.main = [];
`,
    "assets/.gitkeep": ""
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

// Applies typed ops to an in-memory copy of the tree, then stages every
// resulting file as an object. Nothing under `files/` is touched until the
// caller commits, so a throw here is a clean no-op.
export function applyOps(dir, tree, ops) {
  const next = { ...tree };
  const contents = new Map();
  const readCurrent = (path) => {
    if (contents.has(path)) return contents.get(path);
    const hash = next[path];
    if (!hash) throw new StudioError("FILE_NOT_FOUND", `No file ${path} in the current version`);
    return readFileSync(join(objectsDir(dir), hash));
  };
  for (const op of ops) {
    if (!op || typeof op !== "object") throw new StudioError("INVALID_OP", "Each op must be an object");
    switch (op.op) {
      case "write": {
        const path = normalizeRelPath(op.path);
        if (typeof op.content !== "string") throw new StudioError("INVALID_OP", `write ${path} needs a string content`);
        contents.set(path, Buffer.from(op.content, "utf8"));
        next[path] = storeObject(dir, contents.get(path));
        break;
      }
      case "writeBytes": {
        // Internal op used by the asset importer: binary payload already decoded.
        const path = normalizeRelPath(op.path);
        if (!Buffer.isBuffer(op.buffer)) throw new StudioError("INVALID_OP", `writeBytes ${path} needs a Buffer`);
        contents.set(path, op.buffer);
        next[path] = storeObject(dir, op.buffer);
        break;
      }
      case "delete": {
        const path = normalizeRelPath(op.path);
        if (!next[path]) throw new StudioError("FILE_NOT_FOUND", `No file ${path} in the current version`);
        delete next[path];
        contents.delete(path);
        break;
      }
      case "rename": {
        const from = normalizeRelPath(op.from);
        const to = normalizeRelPath(op.to);
        if (!next[from]) throw new StudioError("FILE_NOT_FOUND", `No file ${from} in the current version`);
        if (next[to]) throw new StudioError("FILE_EXISTS", `rename target ${to} already exists`);
        const buffer = readCurrent(from);
        contents.set(to, buffer);
        next[to] = storeObject(dir, buffer);
        delete next[from];
        contents.delete(from);
        break;
      }
      case "splice": {
        const path = normalizeRelPath(op.path);
        const buffer = readCurrent(path);
        const updated = applySplices(buffer, op.splices, path);
        contents.set(path, updated);
        next[path] = storeObject(dir, updated);
        break;
      }
      default:
        throw new StudioError("INVALID_OP", `Unknown op: ${String(op.op)}`);
    }
    if (Object.keys(next).length > MAX_FILES) {
      throw new StudioError("TOO_MANY_FILES", `A project is limited to ${MAX_FILES} files`);
    }
  }
  for (const [path, hash] of Object.entries(next)) {
    const size = statSync(join(objectsDir(dir), hash)).size;
    if (size > MAX_FILE_BYTES) {
      throw new StudioError("FILE_TOO_LARGE", `${path} exceeds ${MAX_FILE_BYTES} bytes`);
    }
  }
  return next;
}

// Byte-offset splices, applied against the original buffer and validated as a
// whole before anything is written: strictly increasing, non-overlapping, in
// range, and never splitting a UTF-8 sequence.
export function applySplices(buffer, splices, path = "file") {
  if (!Array.isArray(splices) || splices.length === 0) {
    throw new StudioError("INVALID_OP", `splice ${path} needs at least one [offset, deleteBytes, insert] tuple`);
  }
  const parts = [];
  let cursor = 0;
  for (const splice of splices) {
    if (!Array.isArray(splice) || splice.length !== 3) {
      throw new StudioError("INVALID_OP", `splice ${path}: each tuple must be [offset, deleteBytes, insert]`);
    }
    const [offset, deleteBytes, insert] = splice;
    if (!Number.isInteger(offset) || !Number.isInteger(deleteBytes) || offset < 0 || deleteBytes < 0) {
      throw new StudioError("INVALID_OP", `splice ${path}: offset and deleteBytes must be non-negative integers`);
    }
    if (typeof insert !== "string") throw new StudioError("INVALID_OP", `splice ${path}: insert must be a string`);
    if (offset < cursor) throw new StudioError("INVALID_OP", `splice ${path}: offsets must be strictly increasing`);
    if (offset + deleteBytes > buffer.length) {
      throw new StudioError("INVALID_OP", `splice ${path}: range ${offset}+${deleteBytes} is past the end (${buffer.length} bytes)`);
    }
    if (offset > 0 && (buffer[offset] & 0xc0) === 0x80) {
      throw new StudioError("INVALID_OP", `splice ${path}: offset ${offset} splits a UTF-8 character`);
    }
    parts.push(buffer.subarray(cursor, offset), Buffer.from(insert, "utf8"));
    cursor = offset + deleteBytes;
  }
  parts.push(buffer.subarray(cursor));
  return Buffer.concat(parts);
}

export function readProjectFile(projectRoot, projectId, path, versionId = null) {
  const { dir, meta } = loadProject(projectRoot, projectId);
  const rel = normalizeRelPath(path);
  const head = meta.versions.at(-1);
  const version = versionId ? meta.versions.find((item) => item.versionId === versionId) : head;
  if (!version) throw new StudioError("VERSION_NOT_FOUND", `No version ${versionId}`);
  const hash = version.files?.[rel];
  if (!hash) throw new StudioError("FILE_NOT_FOUND", `No file ${rel} at ${version.versionId}`);
  const buffer = readFileSync(join(objectsDir(dir), hash));
  const isText = !buffer.includes(0) && buffer.length < 1024 * 1024;
  return {
    projectId,
    path: rel,
    versionId: version.versionId,
    revision: version.revision,
    bytes: buffer.length,
    sha256: hash,
    encoding: isText ? "utf8" : "base64",
    content: isText ? buffer.toString("utf8") : buffer.toString("base64")
  };
}

export function diffVersions(projectRoot, projectId, fromVersionId, toVersionId = null) {
  const { meta } = loadProject(projectRoot, projectId);
  const from = meta.versions.find((item) => item.versionId === fromVersionId);
  if (!from) throw new StudioError("VERSION_NOT_FOUND", `No version ${fromVersionId}`);
  const to = toVersionId ? meta.versions.find((item) => item.versionId === toVersionId) : meta.versions.at(-1);
  if (!to) throw new StudioError("VERSION_NOT_FOUND", `No version ${toVersionId}`);
  const added = [];
  const removed = [];
  const changed = [];
  const same = [];
  for (const [path, hash] of Object.entries(to.files)) {
    if (!(path in from.files)) added.push(path);
    else if (from.files[path] !== hash) changed.push(path);
    else same.push(path);
  }
  for (const path of Object.keys(from.files)) {
    if (!(path in to.files)) removed.push(path);
  }
  return {
    from: { versionId: from.versionId, revision: from.revision },
    to: { versionId: to.versionId, revision: to.revision },
    added: added.sort(),
    removed: removed.sort(),
    changed: changed.sort(),
    unchangedCount: same.length
  };
}

export function commitOps(projectRoot, projectId, { ops, expectRevision, summary, source = "agent" }) {
  const { dir, meta } = loadProject(projectRoot, projectId);
  const head = meta.versions.at(-1);
  if (!head) throw new StudioError("NO_VERSION", "Project has no committed version");
  if (expectRevision && head.revision !== expectRevision) {
    throw new StudioError("REVISION_CONFLICT", "The project changed since expectedRevision", {
      expectedRevision: expectRevision,
      currentRevision: head.revision
    });
  }
  const next = applyOps(dir, head.files, ops);
  const committed = commitTree(dir, meta, next, { source, summary, expectRevision });
  materialize(dir, next);
  return committed;
}

export function restoreVersion(projectRoot, projectId, versionId, { expectRevision } = {}) {
  const { dir, meta } = loadProject(projectRoot, projectId);
  const target = meta.versions.find((version) => version.versionId === versionId);
  if (!target) throw new StudioError("VERSION_NOT_FOUND", `No version ${versionId}`);
  const committed = commitTree(dir, meta, target.files, {
    source: "restore",
    summary: `Restore ${versionId}`,
    expectRevision
  });
  materialize(dir, target.files);
  return { ...committed, restoredFrom: versionId };
}

export function copyTemplateTree(dir, sourceRoot) {
  const staging = join(dir, "files.template");
  rmSync(staging, { recursive: true, force: true });
  cpSync(sourceRoot, staging, { recursive: true });
  const tree = {};
  for (const rel of walkFiles(staging)) {
    tree[normalizeRelPath(rel)] = storeObject(dir, readFileSync(join(staging, rel)));
  }
  rmSync(staging, { recursive: true, force: true });
  return tree;
}

export function workingTree(projectRoot, projectId) {
  const { dir } = loadProject(projectRoot, projectId);
  return { dir, tree: treeOfFiles(filesDir(dir)) };
}
