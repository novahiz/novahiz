// Render runner for novahiz-studio.
//
// Calls the HyperFrames CLI that Novahiz already standardises on (skill
// `hyperframes-cli`), pinned to the version verified on this machine. The
// project's materialised files are copied into a per-job work directory so a
// render can never mutate the committed tree, and the finished mp4 is moved
// under `<project>/renders/<jobId>.mp4`.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { StudioError, loadProject, projectDir, sha256 } from "./store.mjs";
import { startJob } from "./jobs.mjs";
import { withMediaEnv } from "./media.mjs";

export const HYPERFRAMES_PIN = "0.10.52";
const QUALITIES = new Set(["draft", "looks", "delivery"]);

function npxCacheRoots() {
  const roots = [];
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    roots.push(join(process.env.LOCALAPPDATA, "npm-cache", "_npx"));
  }
  roots.push(join(homedir(), ".npm", "_npx"));
  return roots;
}

// Returns { kind: "node", cli, version } for a cached hyperframes package at the
// pinned version, or { kind: "npx" } to let npx resolve it.
export function resolveCli() {
  const override = process.env.NOVAHIZ_STUDIO_HYPERFRAMES_CLI;
  if (override) {
    const cli = override.endsWith(".mjs") || override.endsWith(".js") ? override : join(override, "bin", "hyperframes.mjs");
    if (!existsSync(cli)) throw new StudioError("CLI_NOT_FOUND", `NOVAHIZ_STUDIO_HYPERFRAMES_CLI points to a missing file: ${cli}`);
    return { kind: "node", cli, version: packageVersion(cli) };
  }
  for (const root of npxCacheRoots()) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgDir = join(root, entry.name, "node_modules", "hyperframes");
      const manifest = join(pkgDir, "package.json");
      const cli = join(pkgDir, "bin", "hyperframes.mjs");
      if (!existsSync(manifest) || !existsSync(cli)) continue;
      const json = JSON.parse(readFileSync(manifest, "utf8"));
      if (json.version === HYPERFRAMES_PIN) return { kind: "node", cli, version: json.version };
    }
  }
  return { kind: "npx", version: HYPERFRAMES_PIN };
}

function packageVersion(cli) {
  try {
    return JSON.parse(readFileSync(join(cli, "..", "..", "package.json"), "utf8")).version ?? null;
  } catch {
    return null;
  }
}

const BROWSER_CANDIDATES = {
  win32: [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  ],
  darwin: ["/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
  linux: ["/usr/bin/microsoft-edge", "/usr/bin/microsoft-edge-stable"]
};

// Uses HYPERFRAMES_BROWSER_PATH when set. Otherwise, when an Edge binary is
// present, pins the renderer to it: the same Chromium-family browser Playwright
// uses on this machine, chosen instead of downloading chrome-headless-shell.
export function resolveBrowser() {
  if (process.env.HYPERFRAMES_BROWSER_PATH) return { path: process.env.HYPERFRAMES_BROWSER_PATH, source: "env" };
  for (const candidate of BROWSER_CANDIDATES[process.platform] ?? []) {
    if (existsSync(candidate)) return { path: candidate, source: "detected-edge" };
  }
  return { path: null, source: "none" };
}

function parseProgress(line, ctx) {
  const marker = line.indexOf("@hf-progress ");
  if (marker === -1) return;
  try {
    const data = JSON.parse(line.slice(marker + "@hf-progress ".length));
    ctx.setProgress({ code: data.code ?? "render", done: data.done ?? null, total: data.total ?? null, pct: data.pct ?? null });
  } catch {
    /* keep the text in the log only */
  }
}

export function rendersDir(projectRoot, projectId) {
  return join(projectDir(projectRoot, projectId), "renders");
}

function spawnCli({ ctx, workDir, outFile, quality, env, cli }) {
  return new Promise((resolve, reject) => {
    let child;
    if (cli.kind === "node") {
      child = spawn(process.execPath, [cli.cli, "render", "--quality", quality, "-o", outFile], {
        cwd: workDir,
        env,
        windowsHide: true
      });
    } else {
      // Fallback: npx downloads and runs the pinned package. On Windows a .cmd
      // cannot be spawned without a shell, so cmd.exe wraps the line.
      const line = `npx.cmd --yes hyperframes@${HYPERFRAMES_PIN} render --quality ${quality} -o "${outFile}"`;
      child = process.platform === "win32"
        ? spawn(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", line], { cwd: workDir, env, windowsHide: true })
        : spawn("sh", ["-c", `npx --yes hyperframes@${HYPERFRAMES_PIN} render --quality ${quality} -o "${outFile}"`], {
            cwd: workDir,
            env
          });
    }
    ctx.registerChild(child);
    let tail = "";
    const onChunk = (chunk, stream) => {
      const text = chunk.toString("utf8");
      ctx.log(text);
      tail = (tail + text).slice(-4000);
      for (const line of text.split(/\r?\n/)) parseProgress(line, ctx);
      if (stream === 2 && process.env.NOVAHIZ_STUDIO_DEBUG) process.stderr.write(text);
    };
    child.stdout.on("data", (chunk) => onChunk(chunk, 1));
    child.stderr.on("data", (chunk) => onChunk(chunk, 2));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ code });
      else reject(new StudioError("RENDER_FAILED", `hyperframes render exited ${code}: ${tail.slice(-600)}`));
    });
  });
}

// Starts a render job and returns its initial record. The caller polls status.
export function startRender(projectRoot, projectId, { quality = "looks", versionId } = {}) {
  if (!QUALITIES.has(quality)) throw new StudioError("INVALID_QUALITY", `quality must be one of draft, looks, delivery`);
  const { dir, meta } = loadProject(projectRoot, projectId);
  const version = versionId ? meta.versions.find((item) => item.versionId === versionId) : meta.versions.at(-1);
  if (!version) throw new StudioError("VERSION_NOT_FOUND", `No version ${versionId ?? "(head)"}`);
  const cli = resolveCli();
  const browser = resolveBrowser();

  return startJob(projectRoot, projectId, {
    kind: "render",
    versionId: version.versionId,
    revision: version.revision,
    payload: { quality, cli: cli.kind, cliVersion: cli.version, browser: browser.source },
    async execute(ctx) {
      const jobDir = join(dir, "jobs", ctx.jobId);
      const workDir = join(jobDir, "work");
      rmSync(workDir, { recursive: true, force: true });
      mkdirSync(workDir, { recursive: true });
      // Copy only what the version tree lists: the work dir is exactly the
      // committed files, no leftover from a prior render.
      for (const path of Object.keys(version.files)) {
        const from = join(dir, "files", path);
        if (!existsSync(from)) continue;
        const to = join(workDir, path);
        mkdirSync(dirname(to), { recursive: true });
        cpSync(from, to);
      }
      const outDir = rendersDir(projectRoot, projectId);
      mkdirSync(outDir, { recursive: true });
      const outFile = join(outDir, `${ctx.jobId}.mp4`);
      const env = { ...process.env };
      const media = withMediaEnv(env);
      Object.assign(env, media.env);
      if (browser.path) env.HYPERFRAMES_BROWSER_PATH = browser.path;
      ctx.log(
        `[studio] quality=${quality} version=${version.versionId} cli=${cli.kind}:${cli.version} browser=${browser.source} ` +
          `ffmpeg=${media.tools.ffmpeg.source} ffprobe=${media.tools.ffprobe.source}\n`
      );
      await spawnCli({ ctx, workDir, outFile, quality, env, cli });
      if (!existsSync(outFile)) throw new StudioError("RENDER_NO_OUTPUT", "hyperframes reported success but wrote no file");
      const size = statSync(outFile).size;
      if (size === 0) throw new StudioError("RENDER_EMPTY", "hyperframes wrote an empty file");
      const hash = sha256(readFileSync(outFile));
      return { file: outFile, bytes: size, sha256: hash, quality, versionId: version.versionId, revision: version.revision, cliVersion: cli.version };
    }
  });
}

export function cliDoctor() {
  const cli = resolveCli();
  const browser = resolveBrowser();
  let version = cli.version;
  if (cli.kind === "node") {
    try {
      const result = spawnSync(process.execPath, [cli.cli, "--version"], { encoding: "utf8", timeout: 120_000, windowsHide: true });
      version = (result.stdout || "").trim() || version;
    } catch {
      /* keep package version */
    }
  }
  return { pin: HYPERFRAMES_PIN, cli, version, browser };
}
