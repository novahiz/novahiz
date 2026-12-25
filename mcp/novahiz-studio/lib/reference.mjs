// Reference-video evidence extraction for Novahiz Studio's Creative Director.
//
// Produces 20-30 timestamped PNG frames plus a layered VIDEO.md that separates
// observed facts from inferences. yt-dlp is called as an external tool only
// after the user confirms rights; no command substitution, no --exec, no
// cookies by default, and no third-party prose or footage is copied.

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { loadProject, projectDir } from "./store.mjs";

const MIN_FRAMES = 20;
const MAX_FRAMES = 30;

function run(bin, args, timeoutMs = 120000) {
  return spawnSync(bin, args, { encoding: "utf8", timeout: timeoutMs, windowsHide: true });
}

function findBinary(name) {
  // ffmpeg/ffprobe use single-dash -version; yt-dlp accepts --version.
  const flag = name.startsWith("ff") ? "-version" : "--version";
  const probe = run(name, [flag], 10000);
  return probe.error || probe.status !== 0 ? null : name;
}

export function probeVideo(file) {
  const ffprobe = findBinary("ffprobe");
  if (!ffprobe) throw new Error("MISSING_TOOL: ffprobe");
  const result = run(ffprobe, ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate,codec_name", "-of", "json", file]);
  if (result.status !== 0) throw new Error(`FFPROBE_FAILED: ${(result.stderr ?? "").trim().slice(0, 300)}`);
  const parsed = JSON.parse(result.stdout || "{}");
  const video = (parsed.streams ?? []).find((s) => s.codec_type === "video");
  const audio = (parsed.streams ?? []).find((s) => s.codec_type === "audio");
  const duration = Number(parsed.format?.duration ?? 0);
  if (!video || !(duration > 0)) throw new Error("UNREADABLE_VIDEO: no video stream or zero duration");
  const fpsParts = String(video.r_frame_rate ?? "0/1").split("/");
  const fps = Number(fpsParts[0]) / (Number(fpsParts[1]) || 1);
  return {
    duration,
    width: video.width ?? null,
    height: video.height ?? null,
    fps: Number.isFinite(fps) ? Math.round(fps * 1000) / 1000 : null,
    videoCodec: video.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
    hasAudio: Boolean(audio)
  };
}

function fetchUrlWithYtDlp(url, outDir, rightsConfirmed) {
  if (rightsConfirmed !== true) {
    throw new Error("RIGHTS_NOT_CONFIRMED: set rightsConfirmed:true before fetching a reference URL");
  }
  const yt = findBinary("yt-dlp");
  if (!yt) throw new Error("MISSING_TOOL: yt-dlp");
  const info = run(yt, ["--simulate", "--dump-json", "--no-warnings", url], 60000);
  if (info.status !== 0) throw new Error(`YOUTUBE_DLP_INFO_FAILED: ${(info.stderr ?? "").trim().slice(0, 300)}`);
  let meta = {};
  try {
    meta = JSON.parse(info.stdout.trim().split(/\r?\n/).at(-1) ?? "{}");
  } catch {
    meta = {};
  }
  const target = join(outDir, "source.%(ext)s");
  const dl = run(yt, ["-f", "bv*+ba/b", "--no-playlist", "--no-exec", "-o", target, url], 300000);
  if (dl.status !== 0) throw new Error(`YOUTUBE_DLP_FAILED: ${(dl.stderr ?? "").trim().slice(0, 300)}`);
  const requested = meta.requested_downloads?.[0]?.filepath;
  const downloaded = requested && existsSync(requested) ? requested : readdirSync(outDir)
    .filter((name) => name.startsWith("source.") && !name.endsWith(".part"))
    .sort()
    .map((name) => join(outDir, name))[0] ?? null;
  if (!downloaded) throw new Error("YOUTUBE_DLP_NO_FILE: download succeeded but no source file was found");
  return { file: downloaded, meta: { title: meta.title ?? null, uploader: meta.uploader ?? null, webpageUrl: meta.webpage_url ?? url } };
}

/** Extract exactly 20-30 evenly spaced PNG frames and write a layered VIDEO.md. */
export function extractReferenceFrames(projectRoot, projectId, options = {}) {
  // Rights are checked before any tool runs: an unconfirmed URL must fail with
  // its own code even on a machine where ffmpeg is absent.
  if (options.sourceUrl && options.rightsConfirmed !== true) {
    throw new Error("RIGHTS_NOT_CONFIRMED: set rightsConfirmed:true before fetching a reference URL");
  }
  const ffmpeg = findBinary("ffmpeg");
  if (!ffmpeg) throw new Error("MISSING_TOOL: ffmpeg");
  loadProject(projectRoot, projectId);
  const dir = projectDir(projectRoot, projectId);
  const refId = String(options.refId ?? `ref-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "");
  const refDir = join(dir, "references", refId);
  mkdirSync(refDir, { recursive: true });

  let source = options.sourcePath ? resolve(String(options.sourcePath)) : null;
  let sourceMeta = { path: source, kind: "local" };
  if (options.sourceUrl) {
    const fetched = fetchUrlWithYtDlp(String(options.sourceUrl), refDir, options.rightsConfirmed);
    source = fetched.file;
    sourceMeta = { ...fetched.meta, kind: "url", rightsConfirmed: true };
  }
  if (!source || !existsSync(source)) throw new Error("SOURCE_NOT_FOUND: provide sourcePath or sourceUrl");

  const info = probeVideo(source);
  const requestedMin = Math.max(MIN_FRAMES, Number(options.minFrames) || MIN_FRAMES);
  const requestedMax = Math.min(MAX_FRAMES, Number(options.maxFrames) || MAX_FRAMES);
  if (requestedMin > requestedMax) throw new Error("INVALID_FRAME_RANGE: minFrames must be <= maxFrames");
  const count = Math.min(requestedMax, Math.max(requestedMin, Math.round(info.duration / 2)));

  const framesDir = join(refDir, "frames");
  mkdirSync(framesDir, { recursive: true });
  const frames = [];
  for (let i = 0; i < count; i += 1) {
    const time = ((i + 0.5) * info.duration) / count;
    const name = `frame_${String(i + 1).padStart(3, "0")}.png`;
    const out = join(framesDir, name);
    const result = run(ffmpeg, ["-v", "error", "-ss", time.toFixed(3), "-i", source, "-frames:v", "1", "-y", out], 30000);
    if (result.status !== 0 || !existsSync(out)) {
      throw new Error(`FRAME_EXTRACT_FAILED at ${time.toFixed(3)}s: ${(result.stderr ?? "").trim().slice(0, 200)}`);
    }
    frames.push({ index: i + 1, time: Math.round(time * 1000) / 1000, path: out });
  }

  const videoMdPath = join(refDir, "VIDEO.md");
  const lines = [
    `# VIDEO.md — ${refId}`,
    "",
    `Source : ${sourceMeta.path ?? sourceMeta.webpageUrl}`,
    `Type : ${sourceMeta.kind}${sourceMeta.rightsConfirmed ? " (droits confirmes)" : ""}`,
    `Duree : ${info.duration} s | ${info.width}x${info.height} | ${info.fps} fps | codec ${info.videoCodec} | audio : ${info.hasAudio ? info.audioCodec : "aucun"}`,
    `Captures : ${frames.length} (entre ${MIN_FRAMES} et ${MAX_FRAMES}) | extraites le ${new Date().toISOString()}`,
    "",
    "## Regle de lecture",
    "",
    "Ce qui est **observe** a l'ecran est separe de ce qui est **infer**. Aucune affirmation",
    "sur un plan sans horodatage ni chemin de capture. Aucun plan, audio ou texte tiers n'est recopie.",
    "",
    "## Captures horodatees",
    "",
    "| # | Temps | Capture | Observation |",
    "|---|-------|---------|-------------|",
    ...frames.map((f) => `| ${f.index} | ${f.time} s | \`${f.path}\` | a completer apres lecture |`),
    "",
    "## Analyse en six couches (a completer par Creative Director)",
    "",
    "### Eclairage", "### Camera", "### Animation", "### Montage", "### Son", "### Implementation technique",
    "",
    "## Plan de remake (HyperFrames / Three.js)",
    ""
  ];
  writeFileSync(videoMdPath, lines.join("\n") + "\n", "utf8");
  writeFileSync(join(refDir, "frames.json"), JSON.stringify({ refId, sourceMeta, info, frames }, null, 2) + "\n", "utf8");

  return {
    refId,
    referenceDir: refDir,
    videoMdPath,
    frameCount: frames.length,
    frameRange: [frames[0].time, frames.at(-1).time],
    probe: info,
    frames
  };
}

/** Create a Novahiz-authored reusable style skill from the director's findings. */
export function saveStyleSkill(projectRoot, projectId, style) {
  loadProject(projectRoot, projectId);
  const slug = String(style.styleName ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug)) throw new Error("INVALID_STYLE_NAME");
  const dir = projectDir(projectRoot, projectId);
  const target = join(dir, "styles", slug);
  mkdirSync(target, { recursive: true });
  const field = (label, value) => `- **${label}** : ${Array.isArray(value) ? value.join(", ") : String(value ?? "non renseigne")}`;
  const body = [
    "---",
    `name: novahiz-style-${slug}`,
    `description: Style de video proprietaire Novahiz « ${slug} » : roles de couleurs, typographie, camera, mouvement, son, obligatoires et interdits. Chargez-le pour conserver la coherence d'une serie de videos dans le meme langage visuel.`,
    "license: Apache-2.0",
    "compatibility: opencode",
    "metadata:",
    "  author: Novahiz",
    "  organization: Novahiz",
    '  version: "1.0.0"',
    "---",
    "",
    `# Style ${slug}`,
    "",
    "Doctrine originale ecrite par Novahiz a partir d'une analyse de reference.",
    "Aucun plan, aucune musique, aucun texte tiers n'est reproduit.",
    "",
    "## Palette et typographie",
    field("Roles de couleurs", style.palette),
    field("Appariement typographique", style.typography),
    "",
    "## Camera et mouvement",
    field("Grammaire de camera", style.camera),
    field("Regles de mouvement", style.motion),
    "",
    "## Son",
    field("Regles sonores", style.sound),
    "",
    "## Cadre",
    field("Obligatoires", style.mustHaves),
    field("Interdits", style.mustAvoids),
    "",
    "## References de travail",
    field("Captures de reference", style.referenceFrames ?? []),
    ""
  ].join("\n");
  writeFileSync(join(target, "SKILL.md"), body, "utf8");
  writeFileSync(join(target, "style.json"), JSON.stringify({ projectId, styleName: slug, createdAt: new Date().toISOString(), ...style }, null, 2) + "\n", "utf8");
  return { styleName: slug, skillPath: join(target, "SKILL.md"), status: "draft-in-project", note: "Passer novahiz_gate et le controle d'originalite avant promotion dans le catalogue." };
}
