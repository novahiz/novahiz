// Commandes Novahiz de politique de qualité : init / check / install / format.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import type { Parsed } from "./context.ts";
import { asString, splitList } from "./context.ts";
import {
  checkTool,
  oxlintBin,
  prettierBin,
  qualityCheck,
  qualityInit,
  qualityInstall,
  type ToolId
} from "../quality.ts";

function targetRoot(parsed: Parsed, repoRoot: string): string {
  const value = asString(parsed.flags.root);
  return value ? resolve(value) : repoRoot;
}

function json(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

export function commandQuality(parsed: Parsed): number {
  const action = parsed.positionals[1] ?? "check";
  const root = targetRoot(parsed, process.cwd());

  if (action === "init") {
    const result = qualityInit(root);
    json(result);
    if (parsed.flags.install === true) {
      const installed = qualityInstall(root);
      json(installed);
      const failed = installed.results.find((entry) => entry.status !== 0);
      return failed ? 1 : 0;
    }
    return result.installCommands.length === 0 ? 0 : 2;
  }

  if (action === "check") {
    const report = qualityCheck(root);
    if (parsed.flags.json === true) {
      json(report);
    } else {
      for (const tool of report.tools) {
        const state = tool.ready ? "OK" : "MANQUANT";
        console.log(`[${state}] ${tool.id} ${tool.missing.join(" ; ")}`);
        if (!tool.ready) console.log(`       ${tool.install}`);
      }
      console.log(`stack: ${report.stack.join(", ") || "inconnue"}`);
    }
    return report.ready ? 0 : 1;
  }

  if (action === "tool") {
    const id = asString(parsed.positionals[2]) as ToolId;
    if (!id) {
      console.error("usage: novahiz quality tool <id> [--root <dir>]");
      return 2;
    }
    try {
      json(checkTool(root, id));
      return 0;
    } catch (error) {
      console.error((error as Error).message);
      return 2;
    }
  }

  if (action === "install") {
    const only = splitList(parsed.flags.tools) as ToolId[];
    const result = qualityInstall(root, only.length > 0 ? only : undefined);
    json(result);
    const failed = result.results.find((entry) => entry.status !== 0);
    return failed ? 1 : 0;
  }

  if (action === "lint") {
    const bin = oxlintBin(root);
    if (!bin) {
      console.error("oxlint introuvable : lancez `novahiz quality init --install` ou `novahiz quality install --tools oxlint`.");
      return 2;
    }
    const args: string[] = [];
    const config = resolve(root, ".oxlintrc.json");
    if (existsSync(config)) args.push("-c", config);
    if (parsed.flags.fix === true) args.push("--fix");
    const files = parsed.positionals.slice(2);
    args.push(...(files.length > 0 ? files : ["."]));
    const isCmd = bin.endsWith(".cmd");
    const run = isCmd
      ? spawnSync(bin, args, { cwd: root, stdio: "inherit", env: process.env, shell: true })
      : spawnSync(bin, args, { cwd: root, stdio: "inherit", env: process.env });
    if (run.error) {
      console.error(run.error.message);
      return 2;
    }
    return run.status ?? 1;
  }

  if (action === "format") {
    const bin = prettierBin(root);
    if (!bin) {
      console.error("Prettier introuvable : lancez `novahiz quality init --install` ou `novahiz quality install --tools prettier`.");
      return 2;
    }
    const check = parsed.flags.check === true;
    const files = parsed.positionals.slice(2);
    const args: string[] = [check ? "--check" : "--write"];
    const config = resolve(root, ".prettierrc.json");
    const ignore = resolve(root, ".prettierignore");
    if (existsSync(config)) args.push("--config", config);
    if (existsSync(ignore)) args.push("--ignore-path", ignore);
    args.push(...(files.length > 0 ? files : ["."]));

    const isCmd = bin.endsWith(".cmd");
    const run = isCmd
      ? spawnSync(bin, args, { cwd: root, stdio: "inherit", env: process.env, shell: true })
      : spawnSync(process.execPath, [bin, ...args], { cwd: root, stdio: "inherit", env: process.env });
    if (run.error) {
      console.error(run.error.message);
      return 2;
    }
    return run.status ?? 1;
  }

  console.error(`action quality inconnue : ${action} (attendu init|check|tool|install|lint|format)`);
  return 2;
}
