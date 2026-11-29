#!/usr/bin/env node
/**
 * agent-desktop MCP launcher.
 *
 * Why this file exists: opencode.jsonc used to point straight at
 * `agent-desktop-win32-x64.exe`, a hardcoded Windows path from the npm global
 * directory. That broke every macOS and Linux install, and every machine whose
 * npm prefix differs. This launcher resolves the binary for the host platform
 * (see resolve.mjs), then hands stdio to `agent-desktop mcp`.
 *
 * Override the package location with NOVAHIZ_AGENT_DESKTOP_HOME when the prefix
 * is not discoverable.
 */
import { spawn } from "node:child_process";
import { resolveAgentDesktopBinary, triedPaths } from "./resolve.mjs";

function fail(message) {
  process.stderr.write(`novahiz agent-desktop launcher: ${message}\n`);
  process.exit(78);
}

const binary = resolveAgentDesktopBinary();
if (!binary) {
  fail(
    `no agent-desktop binary for ${process.platform}-${process.arch}.\n` +
      `Install it with: npm install -g agent-desktop@1.3.1\n` +
      `Paths tried:\n  ${triedPaths().join("\n  ")}`,
  );
}

if (process.env.NOVAHIZ_AGENT_DESKTOP_DEBUG === "1") {
  process.stderr.write(
    `novahiz agent-desktop launcher: ${binary.path} (agent-desktop ${binary.version})\n`,
  );
}

const child = spawn(binary.path, ["mcp", ...process.argv.slice(2)], {
  stdio: "inherit",
  windowsHide: true,
});

child.on("error", (error) => {
  fail(`could not start ${binary.path}: ${error.message}`);
});

child.on("exit", (code, signal) => {
  process.exit(signal ? 1 : (code ?? 0));
});

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    try {
      child.kill(signal);
    } catch {
      /* already gone */
    }
  });
}
