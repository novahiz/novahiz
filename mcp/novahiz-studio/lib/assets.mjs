// Asset import for novahiz-studio.
//
// An asset is just a file under `assets/` in the project tree whose bytes are
// content-addressed like everything else. Import validates extension, magic
// bytes and size before storing, so a renamed executable cannot pass as an
// image and nothing large is silently truncated.
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, isAbsolute, resolve } from "node:path";
import { StudioError, commitOps, normalizeRelPath, projectDir, loadProject } from "./store.mjs";

export const MAX_ASSET_BYTES = 32 * 1024 * 1024;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(buffer, bytes) {
  if (buffer.length < bytes.length) return false;
  return bytes.every((value, index) => buffer[index] === value);
}

function ascii(buffer, start, length) {
  return buffer.subarray(start, start + length).toString("latin1");
}

const SNIFFERS = {
  ".png": (b) => startsWith(b, PNG),
  ".jpg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  ".jpeg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  ".webp": (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP",
  ".gif": (b) => /^GIF8[79]a$/.test(ascii(b, 0, 6)),
  ".svg": (b) => {
    const head = b.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
    return head.startsWith("<svg") || (head.startsWith("<?xml") && b.subarray(0, 4096).toString("utf8").toLowerCase().includes("<svg"));
  },
  ".mp4": (b) => ascii(b, 4, 4) === "ftyp",
  ".m4a": (b) => ascii(b, 4, 4) === "ftyp",
  ".mov": (b) => ascii(b, 4, 4) === "ftyp",
  ".webm": (b) => startsWith(b, [0x1a, 0x45, 0xdf, 0xa3]),
  ".mp3": (b) => ascii(b, 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  ".wav": (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WAVE",
  ".ogg": (b) => ascii(b, 0, 4) === "OggS",
  ".ttf": (b) => startsWith(b, [0x00, 0x01, 0x00, 0x00]),
  ".otf": (b) => ascii(b, 0, 4) === "OTTO",
  ".woff": (b) => ascii(b, 0, 4) === "wOFF",
  ".woff2": (b) => ascii(b, 0, 4) === "wOF2",
  ".json": (b) => {
    const head = b.subarray(0, 64).toString("utf8").trimStart();
    return head.startsWith("{") || head.startsWith("[");
  }
};

export const ALLOWED_EXTENSIONS = Object.keys(SNIFFERS);

export function sniff(path, buffer) {
  const ext = extname(path).toLowerCase();
  const test = SNIFFERS[ext];
  if (!test) {
    throw new StudioError("UNSUPPORTED_ASSET_TYPE", `Extension ${ext || "(none)"} is not allowed; allowed: ${ALLOWED_EXTENSIONS.join(", ")}`);
  }
  if (buffer.length === 0) throw new StudioError("EMPTY_ASSET", `${path} is empty`);
  if (buffer.length > MAX_ASSET_BYTES) throw new StudioError("ASSET_TOO_LARGE", `${path} exceeds ${MAX_ASSET_BYTES} bytes`);
  if (!test(buffer)) throw new StudioError("MIME_MISMATCH", `${path} does not look like a valid ${ext} file`);
  return ext;
}

export function listAssets(projectRoot, projectId) {
  const { dir, meta } = loadProject(projectRoot, projectId);
  const head = meta.versions.at(-1);
  if (!head) return [];
  return Object.entries(head.files)
    .filter(([path]) => path.startsWith("assets/"))
    .map(([path, hash]) => {
      const stat = statSync(resolve(projectDir(projectRoot, projectId), "objects", hash));
      return { path, sha256: hash, bytes: stat.size };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function importAsset(projectRoot, projectId, { path, sourcePath, contentBase64, expectRevision, summary } = {}) {
  if (typeof path !== "string" || path.length === 0) throw new StudioError("INVALID_PATH", "Asset path is required");
  let rel = normalizeRelPath(path);
  if (!rel.startsWith("assets/")) rel = `assets/${rel}`;
  let buffer;
  if (typeof sourcePath === "string" && sourcePath.length > 0) {
    if (typeof contentBase64 === "string" && contentBase64.length > 0) {
      throw new StudioError("INVALID_PARAMS", "Give either sourcePath or contentBase64, not both");
    }
    const full = isAbsolute(sourcePath) ? sourcePath : resolve(projectRoot, sourcePath);
    if (!existsSync(full)) throw new StudioError("SOURCE_NOT_FOUND", `No source file: ${sourcePath}`);
    const stat = statSync(full);
    if (!stat.isFile()) throw new StudioError("SOURCE_NOT_FILE", `Not a file: ${sourcePath}`);
    if (stat.size > MAX_ASSET_BYTES) throw new StudioError("ASSET_TOO_LARGE", `${sourcePath} exceeds ${MAX_ASSET_BYTES} bytes`);
    buffer = readFileSync(full);
  } else if (typeof contentBase64 === "string" && contentBase64.length > 0) {
    if (contentBase64.length > 44 * 1024 * 1024) throw new StudioError("ASSET_TOO_LARGE", "contentBase64 is too large");
    buffer = Buffer.from(contentBase64, "base64");
  } else {
    throw new StudioError("INVALID_PARAMS", "Give sourcePath or contentBase64");
  }
  sniff(rel, buffer);
  const result = commitOps(projectRoot, projectId, {
    ops: [{ op: "writeBytes", path: rel, buffer }],
    expectRevision,
    summary: summary ?? `Import ${rel}`
  });
  return { path: rel, bytes: buffer.length, ...result };
}
