// Verification for a rendered video, built on ffprobe and ffmpeg.
//
// The contract: a render is "verified" only when (1) ffprobe reads a video
// stream, (2) the full decode exits 0, (3) width/height/fps/duration match the
// composition root's data attributes, and (4) the file is non-empty. Freeze and
// black detection are reported as observations, not failures: a static title
// card is legitimately frozen.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { StudioError, sha256, readProjectFile } from "./store.mjs";
import { resolveMediaTool } from "./media.mjs";

// The harness may start this server with a PATH that lacks the FFmpeg install
// directory; resolve each binary once per call instead of trusting bare names.
function bin(name) {
  return resolveMediaTool(name).path ?? name;
}

function run(bin, args, timeoutMs = 300_000) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true });
    } catch (error) {
      resolve({ code: null, stdout: "", stderr: String(error?.message ?? error), missing: true });
      return;
    }
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* gone */
      }
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: `${stderr}${String(error?.message ?? error)}`, missing: error?.code === "ENOENT" });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export async function probeVideo(file) {
  const result = await run(bin("ffprobe"), ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], 60_000);
  if (result.missing) throw new StudioError("FFPROBE_MISSING", "ffprobe was not found (PATH, the usual install locations, HYPERFRAMES_FFPROBE_PATH)");
  if (result.code !== 0) throw new StudioError("FFPROBE_FAILED", `ffprobe failed: ${result.stderr.slice(0, 400)}`);
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    throw new StudioError("FFPROBE_FAILED", "ffprobe returned unparsable JSON");
  }
  const video = (parsed.streams ?? []).find((stream) => stream.codec_type === "video");
  if (!video) throw new StudioError("NO_VIDEO_STREAM", "The file has no video stream");
  const [num, den] = String(video.r_frame_rate ?? "0/1").split("/").map(Number);
  const fps = den ? num / den : 0;
  const audio = (parsed.streams ?? []).find((stream) => stream.codec_type === "audio");
  return {
    width: video.width,
    height: video.height,
    fps: Number(fps.toFixed(3)),
    codec: video.codec_name,
    pixelFormat: video.pix_fmt,
    duration: Number(Number(parsed.format?.duration ?? 0).toFixed(3)),
    bytes: Number(parsed.format?.size ?? 0),
    frames: Number(video.nb_frames ?? 0),
    hasAudio: Boolean(audio)
  };
}

export async function decodeCheck(file) {
  const result = await run(bin("ffmpeg"), ["-v", "error", "-i", file, "-f", "null", "-"]);
  if (result.missing) throw new StudioError("FFMPEG_MISSING", "ffmpeg was not found (PATH, the usual install locations, HYPERFRAMES_FFMPEG_PATH)");
  const errors = result.stderr.trim();
  return { ok: result.code === 0 && errors.length === 0, exitCode: result.code, errors: errors.slice(0, 1000) };
}

// Reports freeze and black intervals found across the file. Observations only.
export async function detectIntervals(file) {
  const filter = "blackdetect=d=0.5:pix_th=0.10,freezedetect=n=-50dB:d=1";
  const result = await run(bin("ffmpeg"), ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", filter, "-f", "null", "-"]);
  if (result.missing) return { available: false, black: [], freeze: [] };
  const text = result.stderr;
  const black = [];
  const freeze = [];
  const blackRe = /black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/g;
  for (let match = blackRe.exec(text); match; match = blackRe.exec(text)) {
    black.push({ start: Number(match[1]), end: Number(match[2]), duration: Number(match[3]) });
  }
  const freezeStartRe = /freeze_start:\s*([\d.]+)/g;
  const freezeEndRe = /freeze_end:\s*([\d.]+)/g;
  const starts = [];
  for (let match = freezeStartRe.exec(text); match; match = freezeStartRe.exec(text)) starts.push(Number(match[1]));
  const ends = [];
  for (let match = freezeEndRe.exec(text); match; match = freezeEndRe.exec(text)) ends.push(Number(match[1]));
  for (let i = 0; i < starts.length; i += 1) {
    const start = starts[i];
    const end = ends[i] ?? null;
    freeze.push({ start, end, duration: end !== null ? Number((end - start).toFixed(3)) : null });
  }
  return { available: true, black, freeze };
}

export async function extractFrames(file, outDir, times = [0.1, 0.5, 0.9], duration = null) {
  mkdirSync(outDir, { recursive: true });
  const out = [];
  for (let index = 0; index < times.length; index += 1) {
    const at = duration ? Number((duration * times[index]).toFixed(3)) : times[index];
    const target = join(outDir, `frame-${index + 1}-t${at}.png`);
    const result = await run(bin("ffmpeg"), ["-y", "-v", "error", "-ss", String(at), "-i", file, "-frames:v", "1", target], 60_000);
    if (result.code === 0 && existsSync(target)) out.push({ at, path: target });
  }
  return out;
}

// Reads the expected width/height/fps/duration from the composition root in
// index.html. Missing attributes are reported as null, never invented.
export function expectedFromComposition(projectRoot, projectId) {
  let html;
  try {
    html = readProjectFile(projectRoot, projectId, "index.html").content;
  } catch {
    return { width: null, height: null, fps: null, duration: null };
  }
  const rootMatch = html.match(/<[^>]*data-composition-id\s*=\s*["'][^"']+["'][^>]*>/i);
  const tag = rootMatch ? rootMatch[0] : "";
  const attr = (name) => {
    const match = tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i"));
    return match ? Number(match[1]) : null;
  };
  return {
    width: attr("data-width"),
    height: attr("data-height"),
    fps: attr("data-fps"),
    duration: attr("data-duration")
  };
}

// Full verdict for a rendered file against the project's current composition.
export async function verifyRenderedFile(projectRoot, projectId, file, { extract = false, framesDir = null } = {}) {
  if (!existsSync(file)) throw new StudioError("RENDER_FILE_MISSING", `No rendered file at ${file}`);
  const stat = statSync(file);
  const checks = { nonEmpty: stat.size > 0 };
  const probe = await probeVideo(file);
  const expected = expectedFromComposition(projectRoot, projectId);
  const decode = await decodeCheck(file);
  checks.decode = decode.ok;
  checks.width = expected.width === null ? null : probe.width === expected.width;
  checks.height = expected.height === null ? null : probe.height === expected.height;
  checks.fps = expected.fps === null ? null : Math.abs(probe.fps - expected.fps) <= 0.5;
  checks.duration =
    expected.duration === null ? null : Math.abs(probe.duration - expected.duration) <= Math.max(0.1, 1 / (probe.fps || 30));
  const intervals = await detectIntervals(file);
  const failedChecks = Object.entries(checks)
    .filter(([, value]) => value === false)
    .map(([name]) => name);
  const report = {
    file,
    sha256: sha256(readFileSync(file)),
    bytes: stat.size,
    probe,
    expected,
    checks,
    decode,
    intervals,
    pass: failedChecks.length === 0,
    failedChecks
  };
  if (extract && framesDir) {
    report.frames = await extractFrames(file, framesDir, [0.1, 0.5, 0.9], probe.duration);
  }
  return report;
}
