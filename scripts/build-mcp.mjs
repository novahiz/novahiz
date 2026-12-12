#!/usr/bin/env node
// Compile the MCP servers' local TypeScript into .js files placed next to
// their sources.
//
// Why: the MCP entrypoints are .mjs but they load local .ts trees (clepsydre,
// novahiz-docs, lodestone). On a Node build compiled without TypeScript support
// (Kali, Debian: process.features.typescript === false) those imports fail with
// ERR_UNKNOWN_FILE_EXTENSION, which takes the server down at startup. A
// compiled .js next to each .ts lets the entrypoints fall back to it.
//
// tsc emits through a scratch folder (.mcp-build, gitignored) with the repo as
// rootDir, because lodestone imports types from src/. Copying only the mcp
// outputs back means an emitted main-tree file can never overwrite a source.
import { cpSync, existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = join(root, ".mcp-build");
const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
const project = join(root, "mcp", "tsconfig.json");

if (!existsSync(tsc)) {
  process.stderr.write("[build-mcp] typescript absent de node_modules : rien à compiler\n");
  process.exit(0);
}

rmSync(scratch, { recursive: true, force: true });
const result = spawnSync(process.execPath, [tsc, "-p", project], { cwd: root, stdio: "inherit", shell: false, windowsHide: true });
if (result.status !== 0) {
  process.stderr.write(`[build-mcp] tsc a échoué (${result.status ?? "signal"})\n`);
  process.exit(result.status ?? 1);
}

let copied = 0;
function copy(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      copy(path);
      continue;
    }
    if (!name.endsWith(".js")) continue;
    const rel = relative(join(scratch, "mcp"), path);
    const target = join(root, "mcp", rel);
    cpSync(path, target);
    copied += 1;
  }
}
copy(join(scratch, "mcp"));
rmSync(scratch, { recursive: true, force: true });
process.stdout.write(`[build-mcp] ${copied} fichier(s) JS écrits à côté de leur source\n`);
