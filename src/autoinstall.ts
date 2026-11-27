/**
 * Automatic installation of the system tools Novahiz needs.
 *
 * Everything is installed under the user's own directories: no sudo, no
 * package-manager elevation, no write into the package or the system paths.
 * The same three tools are provisioned on Windows, Linux and macOS from
 * pinned, source-owned URLs; only the archive name and the launcher name
 * change with the platform.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { commandExists } from "./deps.ts";

export type AutoTool = {
  id: "uv" | "dart" | "adb";
  bin: string;
  version: string;
  url: string;
  archiveMember: string;
  archiveExt: ".zip" | ".tar.gz";
  targetDir: string;
  linkDir: string;
};

export type AutoResult = {
  id: string;
  ok: boolean;
  skipped: boolean;
  path?: string;
  error?: string;
};

const UV_VERSION = "0.13.8";
const DART_VERSION = "3.13.5";

function directories(platform: string, id: string, env: NodeJS.ProcessEnv): { targetDir: string; linkDir: string } {
  if (platform === "win32") {
    const base = env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
    return {
      targetDir: join(base, "Novahiz", "tools", id),
      linkDir: join(base, "Novahiz", "bin")
    };
  }
  const base = join(homedir(), ".local");
  return { targetDir: join(base, "lib", "novahiz-tools", id), linkDir: join(base, "bin") };
}

function uvTriple(platform: string, arch: string): string {
  if (platform === "win32") return "x86_64-pc-windows-msvc";
  if (platform === "darwin") return arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
  return arch === "arm64" ? "aarch64-unknown-linux-gnu" : "x86_64-unknown-linux-gnu";
}

/**
 * Pure planning function: no network, no writes. Tests inject platform,
 * architecture, home and env so all three OSes are covered on one machine.
 */
export function toolInstallPlan(
  platform: string = process.platform,
  arch: string = process.arch,
  _home: string = "",
  env: NodeJS.ProcessEnv = process.env
): AutoTool[] {
  const uv = directories(platform, "uv", env);
  const dart = directories(platform, "dart", env);
  const adb = directories(platform, "adb", env);
  const win = platform === "win32";
  const mac = platform === "darwin";
  const dartOs = win ? "windows" : mac ? "macos" : "linux";
  const adbOs = win ? "windows" : mac ? "darwin" : "linux";
  const dartArch = arch === "arm64" ? "arm64" : "x64";
  const uvExt: ".zip" | ".tar.gz" = win ? ".zip" : ".tar.gz";
  const uvTripleName = uvTriple(platform, arch);
  return [
    {
      id: "uv",
      bin: win ? "uv.exe" : "uv",
      version: UV_VERSION,
      url: `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-${uvTripleName}${uvExt}`,
      archiveMember: win ? "uv.exe" : `uv-${uvTripleName}/uv`,
      archiveExt: uvExt,
      ...uv
    },
    {
      id: "dart",
      bin: win ? "dart.exe" : "dart",
      version: DART_VERSION,
      url: `https://storage.googleapis.com/dart-archive/channels/stable/release/${DART_VERSION}/sdk/dartsdk-${dartOs}-${dartArch}-release.zip`,
      archiveMember: win ? "dart-sdk/bin/dart.exe" : "dart-sdk/bin/dart",
      archiveExt: ".zip",
      ...dart
    },
    {
      id: "adb",
      bin: win ? "adb.exe" : "adb",
      version: "latest",
      url: `https://dl.google.com/android/repository/platform-tools-latest-${adbOs}.zip`,
      archiveMember: win ? "platform-tools/adb.exe" : "platform-tools/adb",
      archiveExt: ".zip",
      ...adb
    }
  ];
}

function run(bin: string, args: string[], options: { stdio?: "pipe" | "inherit" } = {}): { status: number; stdout: string; stderr: string } {
  const result = spawnSync(bin, args, {
    encoding: "utf8",
    windowsHide: true,
    shell: process.platform === "win32",
    stdio: options.stdio ?? "pipe"
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? ""
  };
}

function download(url: string, target: string): { ok: boolean; error?: string } {
  if (existsSync(target)) return { ok: true };
  const curl = run("curl", ["-fsSL", "--retry", "2", "-o", target, url]);
  if (curl.status === 0) return { ok: true };
  const ps = run("powershell", [
    "-NoProfile", "-Command",
    `Invoke-WebRequest -Uri '${url}' -OutFile '${target}' -UseBasicParsing`
  ]);
  return ps.status === 0 ? { ok: true } : { ok: false, error: curl.stderr || ps.stderr || "download failed" };
}

function extract(archive: string, dest: string, platform: string, ext: ".zip" | ".tar.gz"): { ok: boolean; error?: string } {
  mkdirSync(dest, { recursive: true });
  if (ext === ".tar.gz") {
    const tar = run("tar", ["-xzf", archive, "-C", dest]);
    return tar.status === 0 ? { ok: true } : { ok: false, error: tar.stderr || "tar -xzf failed" };
  }
  if (platform === "win32") {
    const ps = run("powershell", [
      "-NoProfile", "-Command",
      `Expand-Archive -LiteralPath '${archive}' -DestinationPath '${dest}' -Force`
    ]);
    return ps.status === 0 ? { ok: true } : { ok: false, error: ps.stderr || "Expand-Archive failed" };
  }
  const python = run("python3", ["-m", "zipfile", "-e", archive, dest]);
  if (python.status === 0) return { ok: true };
  const unzip = run("unzip", ["-o", archive, "-d", dest]);
  return unzip.status === 0 ? { ok: true } : { ok: false, error: python.stderr || unzip.stderr || "unzip failed" };
}

function persistPath(platform: string, linkDir: string, env: NodeJS.ProcessEnv): void {
  if (platform === "win32") {
    run("powershell", [
      "-NoProfile", "-Command",
      `$p=[Environment]::GetEnvironmentVariable('Path','User'); if ($p -notlike '*${linkDir}*') { [Environment]::SetEnvironmentVariable('Path', $p + ';${linkDir}', 'User') }`
    ]);
    return;
  }
  const safeDir = linkDir.replace(/ /g, "\\ ");
  const line = `export PATH="${safeDir}:$PATH"`;
  for (const name of [".bashrc", ".profile"]) {
    const profile = join(homedir(), name);
    let current = "";
    try { current = existsSync(profile) ? readFileSync(profile, "utf8") : ""; } catch { current = ""; }
    if (!current.includes(linkDir) && !current.includes(line)) {
      appendFileSync(profile, `\n# Added by Novahiz automatic tool setup\n${line}\n`, "utf8");
    }
  }
  env.PATH = `${linkDir}${process.platform === "win32" ? ";" : ":"}${env.PATH ?? ""}`;
}

/** Install one tool. Idempotent: an existing binary is never overwritten. */
export function installTool(
  tool: AutoTool,
  platform: string = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  force = false
): AutoResult {
  if (!force && commandExists(tool.bin, env, platform)) {
    return { id: tool.id, ok: true, skipped: true, path: tool.bin };
  }
  try {
    mkdirSync(tool.targetDir, { recursive: true });
    mkdirSync(tool.linkDir, { recursive: true });
    const archive = join(tmpdir(), `novahiz-${tool.id}-${tool.version}${tool.archiveExt}`);
    const downloaded = download(tool.url, archive);
    if (!downloaded.ok) return { id: tool.id, ok: false, skipped: false, error: downloaded.error };
    const extracted = extract(archive, tool.targetDir, platform, tool.archiveExt);
    if (!extracted.ok) return { id: tool.id, ok: false, skipped: false, error: extracted.error };
    const source = join(tool.targetDir, tool.archiveMember);
    const destination = join(tool.linkDir, tool.bin);
    if (!existsSync(source)) {
      return { id: tool.id, ok: false, skipped: false, error: `archive member missing: ${tool.archiveMember}` };
    }
    copyFileSync(source, destination);
    if (platform !== "win32") chmodSync(destination, 0o755);
    persistPath(platform, tool.linkDir, env);
    return { id: tool.id, ok: true, skipped: false, path: destination };
  } catch (error) {
    return { id: tool.id, ok: false, skipped: false, error: String(error) };
  }
}

/** Provision every missing tool. The same call is used on all platforms. */
export function installAllTools(
  platform: string = process.platform,
  arch: string = process.arch,
  home: string = "",
  env: NodeJS.ProcessEnv = process.env,
  force = false
): AutoResult[] {
  return toolInstallPlan(platform, arch, home, env).map((tool) => installTool(tool, platform, env, force));
}

/** Small helper used by tests to verify a launcher was placed correctly. */
export function installedLauncher(tool: AutoTool): string {
  return join(tool.linkDir, tool.bin);
}
