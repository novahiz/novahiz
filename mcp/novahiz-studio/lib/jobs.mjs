// Job queue for novahiz-studio.
//
// Deliberately small: a job is a JSON file, the queue is a directory scan, and
// concurrency is one running job per project. No Redis, no worker process, no
// daemon that can drift from the state on disk. The state file is the truth;
// the in-memory map only caches running children so a cancel can reach them.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { StudioError, assertProjectId, projectDir } from "./store.mjs";

const JOB_ID_RE = /^job_[a-z0-9]{12}$/;
const TERMINAL = new Set(["completed", "failed", "cancelled"]);
const running = new Map();

export function newJobId() {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8).padEnd(6, "0");
  return `job_${(stamp + rand).slice(0, 12)}`;
}

function jobsDir(projectRoot, projectId) {
  assertProjectId(projectId);
  const dir = join(projectDir(projectRoot, projectId), "jobs");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function jobPath(projectRoot, projectId, jobId) {
  if (!JOB_ID_RE.test(String(jobId))) throw new StudioError("INVALID_JOB_ID", `Invalid job id: ${String(jobId)}`);
  return join(jobsDir(projectRoot, projectId), `${jobId}.json`);
}

export function writeJob(projectRoot, projectId, job) {
  writeFileSync(jobPath(projectRoot, projectId, job.jobId), `${JSON.stringify(job, null, 2)}\n`, "utf8");
  return job;
}

function readRaw(projectRoot, projectId, jobId) {
  try {
    return JSON.parse(readFileSync(jobPath(projectRoot, projectId, jobId), "utf8"));
  } catch {
    return null;
  }
}

export function readJob(projectRoot, projectId, jobId) {
  const path = jobPath(projectRoot, projectId, jobId);
  if (!existsSync(path)) throw new StudioError("JOB_NOT_FOUND", `No job ${jobId}`);
  return reconcile(projectRoot, projectId, JSON.parse(readFileSync(path, "utf8")));
}

// A job whose state is not terminal but whose process-side registration is gone
// belonged to a server process that died (or a one-shot CLI call that exited).
// Mark it failed on read so it can never block the queue forever.
function reconcile(projectRoot, projectId, job) {
  if (TERMINAL.has(job.state) || running.has(job.jobId)) return job;
  job.state = "failed";
  job.endedAt = new Date().toISOString();
  job.error = { code: "JOB_LOST", message: "The studio server exited before this job finished" };
  writeJob(projectRoot, projectId, job);
  return job;
}

export function listJobs(projectRoot, projectId, limit = 20) {
  const dir = jobsDir(projectRoot, projectId);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => reconcile(projectRoot, projectId, JSON.parse(readFileSync(join(dir, name), "utf8"))))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, limit)
    .map(summarizeJob);
}

function summarizeJob(job) {
  return {
    jobId: job.jobId,
    kind: job.kind,
    state: job.state,
    createdAt: job.createdAt,
    startedAt: job.startedAt ?? null,
    endedAt: job.endedAt ?? null,
    durationMs: job.startedAt ? new Date(job.endedAt ?? Date.now()).getTime() - new Date(job.startedAt).getTime() : null,
    versionId: job.versionId ?? null,
    revision: job.revision ?? null,
    progress: job.progress ?? null,
    output: job.output ?? null,
    error: job.error ?? null
  };
}

export function activeJob(projectRoot, projectId) {
  for (const job of listJobs(projectRoot, projectId, 50)) {
    if (!TERMINAL.has(job.state)) return job;
  }
  return null;
}

// Appends a line to the job log. Kept separate from the JSON state so a long
// render does not rewrite its own status file on every chunk of output.
export function appendLog(projectRoot, projectId, jobId, text) {
  appendFileSync(join(jobsDir(projectRoot, projectId), `${jobId}.log`), text, "utf8");
}

export function readLog(projectRoot, projectId, jobId, maxBytes = 20000) {
  const path = join(jobsDir(projectRoot, projectId), `${jobId}.log`);
  if (!existsSync(path)) return "";
  const text = readFileSync(path, "utf8");
  return text.length > maxBytes ? `…${text.slice(-maxBytes)}` : text;
}

// Starts a job and returns immediately with its record. The caller supplies
// `execute(ctx)`; the queue owns the state transitions, the log and the child.
export function startJob(projectRoot, projectId, { kind, payload = {}, versionId, revision, execute, timeoutMs = 25 * 60_000 }) {
  const busy = activeJob(projectRoot, projectId);
  if (busy) {
    throw new StudioError("JOB_IN_PROGRESS", `Job ${busy.jobId} is still ${busy.state}`, { jobId: busy.jobId });
  }
  const job = {
    jobId: newJobId(),
    kind,
    projectId,
    payload,
    state: "queued",
    createdAt: new Date().toISOString(),
    startedAt: null,
    endedAt: null,
    versionId: versionId ?? null,
    revision: revision ?? null,
    progress: null,
    output: null,
    error: null,
    pid: null
  };
  writeJob(projectRoot, projectId, job);

  // Registered before the job can be observed by another request: a job known
  // to this process is never treated as lost, even before its child exists.
  running.set(job.jobId, null);

  const ctx = {
    jobId: job.jobId,
    setProgress(progress) {
      const disk = readRaw(projectRoot, projectId, job.jobId);
      if (disk && TERMINAL.has(disk.state)) return;
      job.progress = progress;
      writeJob(projectRoot, projectId, job);
    },
    log(text) {
      appendLog(projectRoot, projectId, job.jobId, text);
    },
    registerChild(child) {
      running.set(job.jobId, child);
      const disk = readRaw(projectRoot, projectId, job.jobId);
      if (disk && TERMINAL.has(disk.state)) return;
      job.pid = child.pid ?? null;
      writeJob(projectRoot, projectId, job);
    }
  };

  setImmediate(async () => {
    job.state = "running";
    job.startedAt = new Date().toISOString();
    writeJob(projectRoot, projectId, job);
    const timer = setTimeout(() => {
      cancelJob(projectRoot, projectId, job.jobId, "timeout");
    }, timeoutMs);
    // cancelJob works on its own copy of the record; re-read the file before
    // any terminal write so an external cancel is never overwritten.
    const cancelledOnDisk = () => readRaw(projectRoot, projectId, job.jobId)?.state === "cancelled";
    try {
      const result = await execute(ctx);
      if (job.state === "cancelled" || cancelledOnDisk()) return;
      job.state = "completed";
      job.output = result ?? null;
      job.progress = { percent: 100 };
    } catch (error) {
      if (job.state === "cancelled" || cancelledOnDisk()) return;
      job.state = "failed";
      job.error = { code: error?.code ?? "JOB_FAILED", message: String(error?.message ?? error) };
    } finally {
      clearTimeout(timer);
      running.delete(job.jobId);
      if (!cancelledOnDisk()) {
        if (!TERMINAL.has(job.state)) {
          job.state = "failed";
          job.error = job.error ?? { code: "JOB_FAILED", message: "Job ended without a result" };
        }
        job.endedAt = new Date().toISOString();
        writeJob(projectRoot, projectId, job);
      }
    }
  });

  return summarizeJob(job);
}

// Kills the whole child tree. On Windows a plain kill leaves ffmpeg and the
// browser running, so the tree is killed through taskkill.
export function cancelJob(projectRoot, projectId, jobId, reason = "cancelled") {
  const job = readJob(projectRoot, projectId, jobId);
  if (TERMINAL.has(job.state)) {
    return { jobId, state: job.state, cancelled: false, reason: "already terminal" };
  }
  const child = running.get(jobId);
  if (child?.pid) {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          /* already gone */
        }
      }
    }
  }
  job.state = "cancelled";
  job.endedAt = new Date().toISOString();
  job.error = { code: "CANCELLED", message: `Cancelled by ${reason}` };
  writeJob(projectRoot, projectId, job);
  appendLog(projectRoot, projectId, jobId, `\n[cancelled] ${reason}\n`);
  return { jobId, state: "cancelled", cancelled: true, reason };
}
