// Media tool resolution for novahiz-studio.
//
// The renderer and the verifier both need FFmpeg and FFprobe. When the server is
// started by a harness, its PATH is the one declared in the MCP entry, which may
// not contain the directory where FFmpeg was installed (for example the WinGet
// links folder on Windows). Resolution order: the explicit HYPERFRAMES_*_PATH
// override, PATH, then the usual install locations per platform. Nothing is
// downloaded or installed here.
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

const EXE = process.platform === "win32" ? ".exe" : "";

function envOverride(name) {
  return process.env[name === "ffmpeg" ? "HYPERFRAMES_FFMPEG_PATH" : "HYPERFRAMES_FFPROBE_PATH"] ?? null;
}

function candidateDirs() {
  const dirs = [];
  if (process.platform === "win32") {
    if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Links"));
    if (process.env.ProgramData) dirs.push(join(process.env.ProgramData, "chocolatey", "bin"));
    if (process.env.USERPROFILE) dirs.push(join(process.env.USERPROFILE, "scoop", "shims"));
    dirs.push("C:\\ffmpeg\\bin", "C:\\Program Files\\ffmpeg\\bin");
  } else {
    dirs.push("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin");
  }
  return dirs;
}

function fromPath(name) {
  const file = name + EXE;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, file);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

// Returns { path, source } where source is env | path | detected | none.
export function resolveMediaTool(name) {
  const override = envOverride(name);
  if (override) {
    return existsSync(override) ? { path: override, source: "env" } : { path: null, source: "none" };
  }
  const onPath = fromPath(name);
  if (onPath) return { path: onPath, source: "path" };
  for (const dir of candidateDirs()) {
    const candidate = join(dir, name + EXE);
    if (existsSync(candidate)) return { path: candidate, source: "detected" };
  }
  return { path: null, source: "none" };
}

export function resolveMediaTools() {
  return { ffmpeg: resolveMediaTool("ffmpeg"), ffprobe: resolveMediaTool("ffprobe") };
}

// Environment for a child process that must find FFmpeg/FFprobe, plus the
// resolved tools so the caller can report where they came from.
export function withMediaEnv(base = process.env) {
  const env = { ...base };
  const tools = resolveMediaTools();
  if (tools.ffmpeg.path) env.HYPERFRAMES_FFMPEG_PATH = tools.ffmpeg.path;
  if (tools.ffprobe.path) env.HYPERFRAMES_FFPROBE_PATH = tools.ffprobe.path;
  return { env, tools };
}
