/**
 * Locates the platform binary shipped by the `agent-desktop` npm package.
 *
 * The package publishes every platform build in `bin/`:
 *   agent-desktop-darwin-arm64,  agent-desktop-darwin-x64,
 *   agent-desktop-linux-arm64,   agent-desktop-linux-x64,
 *   agent-desktop-win32-arm64.exe, agent-desktop-win32-x64.exe
 *
 * Shared by `index.mjs` (the MCP launcher) and `install/install.mjs` (which only
 * declares the MCP server when the binary is actually present, so a machine
 * without the optional dependency never gets a dead entry).
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);

export function agentDesktopBinaryName(platform = process.platform, arch = process.arch) {
  if (platform === "win32") return `agent-desktop-win32-${arch}.exe`;
  if (platform === "darwin") return `agent-desktop-darwin-${arch}`;
  if (platform === "linux") return `agent-desktop-linux-${arch}`;
  return null;
}

function packageDirCandidates() {
  const candidates = [];

  const override = process.env.NOVAHIZ_AGENT_DESKTOP_HOME;
  if (override) candidates.push(override);

  // Installed as an optional dependency of novahiz: resolvable from this file.
  try {
    candidates.push(path.dirname(require.resolve("agent-desktop/package.json")));
  } catch {
    /* not a novahiz dependency, look at the global prefixes below */
  }

  const roots = [];
  try {
    roots.push(
      execFileSync("npm", ["root", "-g"], {
        encoding: "utf8",
        timeout: 15000,
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim(),
    );
  } catch {
    /* npm missing or slow: fall back to well-known prefixes */
  }

  const home = os.homedir();
  if (process.platform === "win32") {
    if (process.env.APPDATA) roots.push(path.join(process.env.APPDATA, "npm", "node_modules"));
  } else {
    roots.push(
      "/usr/local/lib/node_modules",
      "/opt/homebrew/lib/node_modules",
      "/usr/lib/node_modules",
      path.join(home, ".npm-global", "lib", "node_modules"),
    );
  }

  for (const root of roots) {
    if (root) candidates.push(path.join(root, "agent-desktop"));
  }
  return candidates.filter(Boolean);
}

/**
 * @returns {{ path: string, version: string } | null}
 */
export function resolveAgentDesktopBinary() {
  const name = agentDesktopBinaryName();
  if (!name) return null;

  for (const dir of packageDirCandidates()) {
    const exe = path.join(dir, "bin", name);
    if (!fs.existsSync(exe)) continue;

    let version = "unknown";
    try {
      version = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
    } catch {
      /* version is diagnostic only */
    }
    return { path: exe, version };
  }
  return null;
}

export function triedPaths() {
  const name = agentDesktopBinaryName() ?? "agent-desktop-<platform>-<arch>";
  return packageDirCandidates().map((dir) => path.join(dir, "bin", name));
}
