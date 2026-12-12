/**
 * Shared state of the single Playwright browser (2026-12-12).
 *
 * Decision: one browser instance, one persistent profile, never a second
 * profile. A Chromium profile can only be held by one process (singleton
 * lock), but several sessions can share ONE browser by attaching to it over
 * CDP: the first caller launches Edge with the profile, the next ones attach
 * to the same process and open their own tab.
 *
 * This module owns the on-disk state, testable without a browser:
 *
 *   browser.json        the shared process (pid, CDP port, start date)
 *   session-<pid>.json  one attached session (pid, date, label)
 *   browser.lock/       atomic launch mutex (mkdir)
 *
 * The tab discipline itself (open a dedicated tab first, never close another
 * session's tab, never kill the browser) is carried by the agent instructions
 * and the launcher: a CDP connection exposes the whole context, so isolation
 * between tabs is cooperative, and this module says so instead of pretending.
 *
 * The previous design (LOT 1) gave each session its own sibling profile
 * (`playwright-profile-1`, `-2`, …). It avoided the lock, but it multiplied
 * browser instances and split the login state, which is exactly what the
 * single-profile rule forbids.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type BrowserState = {
  /** Pid of the shared browser process. */
  pid: number;
  /** CDP port it listens on (127.0.0.1). */
  port: number;
  startedAt: string;
  /** Browser binary used, for the status display. */
  executable?: string;
};

export type SessionLease = {
  pid: number;
  startedAt: string;
  label: string;
};

export type SessionInventory = {
  attached: SessionLease[];
  stale: SessionLease[];
};

/** Leases live next to the profile, never in the package. */
export function leaseDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.NOVAHIZ_PLAYWRIGHT_LEASES;
  if (typeof override === "string" && override.length > 0) return override;
  return join(homedir(), ".opencode", "playwright-leases");
}

/**
 * A pid is alive if it accepts signal 0. `EPERM` means alive without the right
 * to signal it: another user's process still owns its profile, so it counts as
 * alive rather than being stolen.
 */
export function processAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

// ---------------------------------------------------------------------------
// Shared browser state
// ---------------------------------------------------------------------------

export function browserStatePath(dir: string): string {
  return join(dir, "browser.json");
}

export function readBrowserState(dir: string): BrowserState | null {
  try {
    const parsed = JSON.parse(readFileSync(browserStatePath(dir), "utf8")) as Partial<BrowserState>;
    if (typeof parsed.pid !== "number" || typeof parsed.port !== "number") return null;
    if (!Number.isInteger(parsed.port) || parsed.port <= 0) return null;
    return {
      pid: parsed.pid,
      port: parsed.port,
      startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : "",
      ...(typeof parsed.executable === "string" ? { executable: parsed.executable } : {})
    };
  } catch {
    return null;
  }
}

export function writeBrowserState(dir: string, state: BrowserState): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(browserStatePath(dir), `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export function clearBrowserState(dir: string): void {
  rmSync(browserStatePath(dir), { force: true });
}

/** A recorded browser is reusable only while its process lives. */
export function browserStateLive(state: BrowserState | null, alive: (pid: number) => boolean = processAlive): state is BrowserState {
  return state !== null && alive(state.pid);
}

// ---------------------------------------------------------------------------
// Launch mutex: two sessions must not launch two browsers at once
// ---------------------------------------------------------------------------

function lockPath(dir: string): string {
  return join(dir, "browser.lock");
}

/** Atomic (mkdir is exclusive). Returns false when another launch holds it. */
export function acquireBrowserLock(dir: string): boolean {
  try {
    mkdirSync(lockPath(dir), { recursive: false });
    writeFileSync(join(lockPath(dir), "owner.json"), `${JSON.stringify({ pid: process.pid, at: new Date().toISOString() })}\n`, "utf8");
    return true;
  } catch {
    return false;
  }
}

export function releaseBrowserLock(dir: string): void {
  rmSync(lockPath(dir), { recursive: true, force: true });
}

/** A lock left by a dead launcher must not block forever. */
export function lockIsStale(dir: string, alive: (pid: number) => boolean = processAlive): boolean {
  try {
    const owner = JSON.parse(readFileSync(join(lockPath(dir), "owner.json"), "utf8")) as { pid?: unknown };
    return typeof owner.pid !== "number" || !alive(owner.pid);
  } catch {
    // No owner file: the launcher may be between mkdir and the write, or dead.
    return true;
  }
}

// ---------------------------------------------------------------------------
// Attached sessions
// ---------------------------------------------------------------------------

function sessionFile(pid: number): string {
  return `session-${pid}.json`;
}

export function readSessions(dir: string): SessionLease[] {
  if (!existsSync(dir)) return [];
  const leases: SessionLease[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith("session-") || !name.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(readFileSync(join(dir, name), "utf8")) as Partial<SessionLease>;
      if (typeof parsed.pid === "number") {
        leases.push({
          pid: parsed.pid,
          startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : "",
          label: typeof parsed.label === "string" ? parsed.label : ""
        });
      }
    } catch {
      // A corrupt lease never blocks: it is removed and its pid freed.
      rmSync(join(dir, name), { force: true });
    }
  }
  return leases.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** One entry per attached session; the browser itself is not a session. */
export function acquireSession(
  dir: string,
  pid: number,
  now: Date = new Date(),
  label = ""
): SessionLease {
  mkdirSync(dir, { recursive: true });
  const lease: SessionLease = { pid, startedAt: now.toISOString(), label };
  writeFileSync(join(dir, sessionFile(pid)), `${JSON.stringify(lease, null, 2)}\n`, "utf8");
  return lease;
}

/** Release only the lease this pid owns. */
export function releaseSession(dir: string, pid: number): boolean {
  const file = join(dir, sessionFile(pid));
  if (!existsSync(file)) return false;
  rmSync(file, { force: true });
  return true;
}

export function reclaimSessions(
  sessions: readonly SessionLease[],
  alive: (pid: number) => boolean = processAlive
): SessionInventory {
  const attached: SessionLease[] = [];
  const stale: SessionLease[] = [];
  for (const lease of sessions) (alive(lease.pid) ? attached : stale).push(lease);
  return { attached, stale };
}

export function purgeStaleSessions(dir: string, stale: readonly SessionLease[]): number {
  let removed = 0;
  for (const lease of stale) {
    if (releaseSession(dir, lease.pid)) removed += 1;
  }
  return removed;
}

export function sessionInventory(dir: string, alive: (pid: number) => boolean = processAlive): SessionInventory {
  return reclaimSessions(readSessions(dir), alive);
}

/**
 * A profile is locked when Chromium wrote its singleton lock there. Checked in
 * addition to the state file: an Edge launched outside Novahiz can hold the
 * folder with no lease at all.
 */
export function profileLocked(profile: string): boolean {
  return existsSync(join(profile, "SingletonLock"));
}
