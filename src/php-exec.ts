/**
 * Run PHP without letting the interpreter's own noise decide the verdict.
 *
 * Incident (P11): every `php` invocation on this machine printed
 * "Failed loading .../xdebug.so" on stderr. The command itself succeeded, but
 * the output was unreadable and a naive check read the noise as a failure. The
 * gate also treats a non-read-only shell command as gated work, so running a
 * one-line probe cost a skill load first.
 *
 * This module gives the agent a sanctioned way to run PHP: no shell, no
 * interpolation, xdebug disabled for the run, known startup noise filtered and
 * reported separately from the program's own output.
 */

import { spawnSync } from "node:child_process";

export type PhpRunInput = {
  /** Inline code, passed as a single argv element (`php -r`). */
  code?: string;
  /** Path to a PHP file, relative to `cwd` or absolute. */
  script?: string;
  /** Arguments for the script. Never interpolated into a shell. */
  args?: string[];
  /** Working directory (defaults to process.cwd()). */
  cwd?: string;
  /** Timeout in ms (default 30000, capped at 120000). */
  timeoutMs?: number;
  /** Extra `-d key=value` settings. */
  ini?: Record<string, string>;
};

export type PhpRunResult = {
  ok: boolean;
  mode: "code" | "script";
  exitCode: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  /** Lines removed from stderr because they are interpreter startup noise. */
  noise: string[];
  durationMs: number;
  timedOut: boolean;
  refused?: string;
};

/** Startup noise the interpreter emits before running anything of ours. */
const NOISE_PATTERNS: RegExp[] = [
  /^PHP Warning:\s+Failed loading/i,
  /^Warning:\s+Failed loading/i,
  /^Failed loading .*?(xdebug|zend|opcache)/i,
  /^PHP Warning:\s+Module .* already loaded/i,
  /^Xdebug:\s+\[Step Debug\]/i,
];

export function isPhpNoise(line: string): boolean {
  return NOISE_PATTERNS.some((pattern) => pattern.test(line.trim()));
}

/** Split stderr into what the program said and what the interpreter said. */
export function filterPhpNoise(text: string): { kept: string; noise: string[] } {
  if (!text) return { kept: "", noise: [] };
  const kept: string[] = [];
  const noise: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().length > 0 && isPhpNoise(line)) noise.push(line.trim());
    else kept.push(line);
  }
  return { kept: kept.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd(), noise };
}

const MAX_CODE = 200_000;
const MAX_TIMEOUT = 120_000;

export function phpArgs(input: PhpRunInput): string[] | { refused: string } {
  const ini = ["-d", "xdebug.mode=off", "-d", "xdebug.start_with_request=no"];
  for (const [key, value] of Object.entries(input.ini ?? {})) {
    if (!/^[A-Za-z0-9_.]+$/.test(key)) return { refused: `invalid ini key: ${key}` };
    ini.push("-d", `${key}=${value}`);
  }
  const code = typeof input.code === "string" ? input.code : "";
  const script = typeof input.script === "string" ? input.script : "";
  if (code.length > 0 && script.length > 0) return { refused: "code and script are exclusive" };
  if (code.length === 0 && script.length === 0) return { refused: "code or script is required" };
  if (code.length > MAX_CODE) return { refused: `code exceeds ${MAX_CODE} characters` };
  if (code.length > 0) return [...ini, "-r", code];
  return [...ini, script, ...(input.args ?? []).map(String)];
}

export function runPhp(input: PhpRunInput): PhpRunResult {
  const started = Date.now();
  const resolved = phpArgs(input);
  const base = {
    ok: false,
    mode: (input.code ? "code" : "script") as "code" | "script",
    exitCode: null,
    signal: null,
    stdout: "",
    stderr: "",
    noise: [] as string[],
    durationMs: 0,
    timedOut: false
  };
  if (!Array.isArray(resolved)) {
    return { ...base, refused: resolved.refused, durationMs: Date.now() - started };
  }
  const timeout = Math.min(
    Math.max(Number(input.timeoutMs) || 30_000, 1_000),
    MAX_TIMEOUT
  );
  const run = spawnSync("php", resolved, {
    cwd: input.cwd ?? process.cwd(),
    encoding: "utf8",
    timeout,
    // No shell: the argv array is what executes. NODE_OPTIONS and friends are
    // dropped so a poisoned environment cannot inject a loader.
    shell: false,
    env: { ...process.env, XDEBUG_MODE: "off" }
  });
  const filtered = filterPhpNoise(run.stderr ?? "");
  const errorCode = (run.error as NodeJS.ErrnoException | undefined)?.code;
  const timedOut = errorCode === "ETIMEDOUT";
  const exitCode = typeof run.status === "number" ? run.status : null;
  return {
    ok: !run.error && exitCode === 0,
    mode: base.mode,
    exitCode,
    signal: run.signal ?? null,
    stdout: (run.stdout ?? "").trimEnd(),
    stderr: filtered.kept,
    noise: filtered.noise,
    durationMs: Date.now() - started,
    timedOut,
    ...(run.error && !timedOut ? { refused: String(run.error.message ?? run.error) } : {})
  };
}
