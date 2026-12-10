/**
 * `novahiz deploy` — guard a deployment archive before it leaves the machine.
 *
 * Read-only by design: it inspects, never extracts. Exit code 1 when an archive
 * carries a secret, a traversal entry, an escaping symlink or a copy of itself;
 * warnings (junk, nested archives, plain symlinks) keep the exit code 0.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { emit, flagOn, type Parsed } from "./context.ts";
import { inspectArchive, type ArchiveVerdict } from "../deploy-archive.ts";

const HELP = `novahiz deploy — guard a deployment archive before it leaves this machine

Usage:
  novahiz deploy check <archive...>   Inspect .zip / .tar / .tar.gz archives without extracting them
  novahiz deploy help                Show this help

A directory expands to the archives directly inside it.

The check fails (exit 1) on: a credential or private state (.env, project-memory/,
*.pem, .git/, …), an entry that escapes the extraction root (absolute path, '..'),
a symlink whose target escapes it, or the archive containing a copy of itself.
It warns on: node_modules/, caches, logs, nested archives and plain symlinks.

Options:
  --json, --format json   Machine-readable output
`;

function expand(targets: string[]): string[] {
  const out: string[] = [];
  for (const target of targets) {
    const full = resolve(target);
    if (!existsSync(full)) {
      out.push(full);
      continue;
    }
    if (statSync(full).isDirectory()) {
      for (const name of readdirSync(full).sort()) {
        if (/\.(zip|tar|tar\.gz|tgz)$/i.test(name)) out.push(join(full, name));
      }
    } else {
      out.push(full);
    }
  }
  return out;
}

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

function render(verdict: ArchiveVerdict): string {
  const name = verdict.archive.split(/[\\/]/).pop() ?? verdict.archive;
  const lines = [
    `${name}  ${verdict.format}  ${verdict.entries} entries, ${size(verdict.uncompressedBytes)} uncompressed (${size(verdict.archiveBytes)} on disk)`
  ];
  for (const finding of verdict.findings) {
    const tag = finding.severity === "error" ? "ERROR" : finding.severity === "warn" ? "WARN " : "INFO ";
    lines.push(`  ${tag} ${finding.code.padEnd(14)} ${finding.path}`);
    lines.push(`        ${finding.message}`);
  }
  lines.push(verdict.ok ? "  OK" : "  NOT OK: fix the errors above before deploying");
  return lines.join("\n");
}

export function commandDeploy(parsed: Parsed): void {
  const sub = (parsed.positionals[1] ?? "check").toLowerCase();
  if (sub === "help" || flagOn(parsed, "help")) {
    process.stdout.write(HELP + "\n");
    return;
  }
  if (sub !== "check") {
    process.stderr.write(`novahiz deploy: unknown subcommand '${sub}'. Run \`novahiz deploy help\`.\n`);
    process.exitCode = 2;
    return;
  }
  const targets = expand(parsed.positionals.slice(2));
  if (targets.length === 0) {
    process.stderr.write("novahiz deploy check: give at least one archive (or a directory holding some).\n");
    process.exitCode = 2;
    return;
  }
  const verdicts = targets.map((target) => inspectArchive(target));
  const failed = verdicts.filter((verdict) => !verdict.ok);
  emit(parsed, { ok: failed.length === 0, archives: verdicts }, () => verdicts.map(render).join("\n\n"));
  if (failed.length > 0) process.exitCode = 1;
}
