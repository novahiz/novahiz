// Gate reload for gate FAIL results.
//
// When the gate denies a tool call because required skills are not loaded,
// the denial must be actionable: parse the structured FAIL payload and build
// a directive the agent executes immediately (load the named skills, retry
// the exact same call, resume the user's task) without asking the user and
// without bypassing the gate.
//
// Design guardrails:
// - Fail-closed: this only rewrites the denial message. It never grants the
//   call. The retry passes only when the gate CLI itself sees the skills.
// - Attempt tracking: repeating the identical failure means the skill()
//   loads did not register (skill not installed, index stale) — the message
//   escalates to a diagnosis instead of looping forever.
// - No bypass: the directive never mentions NOVAHIZ_GATE or an alternate
//   tool as a remedy.
// - P7, truthful: the directive never asks for a load that cannot change the
//   verdict. A skill the index does not know is named as such (sync first), a
//   skill already loaded in the session is not asked for again, and when
//   nothing can be loaded the message says so instead of promising a retry.

export type GateFailure = {
  tool: string;
  missingSkills: string[];
  reasons: string[];
  error: string | null;
  /**
   * Skills the gate demands while the installed index does not know them.
   * `skill({id})` cannot clear these: the index must be realigned first.
   */
  unavailableSkills: string[];
};

/**
 * Parse the JSON printed by `novahiz gate` on exit 2. Returns null when the
 * payload is not readable — the caller then falls back to the raw stdout.
 */
export function parseGateFailure(stdout: string): GateFailure | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  const asStringArray = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string")
      : [];
  const tool = typeof record.tool === "string" && record.tool.length > 0 ? record.tool : "tool";
  const reasons = asStringArray(record.reasons);
  const unavailableSkills: string[] = [];
  for (const reason of reasons) {
    const match = /required skill absent from index, still enforced: (\S+)/.exec(reason);
    if (match && !unavailableSkills.includes(match[1])) unavailableSkills.push(match[1]);
  }
  return {
    tool,
    missingSkills: asStringArray(record.missingSkills),
    reasons,
    error: typeof record.error === "string" ? record.error : null,
    unavailableSkills
  };
}

/**
 * Build the actionable denial for a gate failure.
 *
 * attempt 1  — missing skills: the gate reload protocol, restricted to what
 *              can actually change the verdict.
 * attempt 2+ — the same skills are still missing: the loads did not take
 *              effect, so the directive escalates to diagnosis and stops
 *              the loop instead of repeating itself.
 *
 * `options.loaded` is the session's loaded set, when the caller knows it.
 */
export function buildRepairDirective(
  failure: GateFailure,
  attempt: number,
  options: { loaded?: string[] } = {}
): string {
  const head = `Novahiz gate blocked ${failure.tool}.`;
  const missing = failure.missingSkills;
  const loaded = new Set(options.loaded ?? []);

  if (missing.length === 0) {
    // Nothing the agent can repair by loading — state the reasons and stop.
    const detail =
      failure.error ?? (failure.reasons.length > 0 ? failure.reasons.join("; ") : "no reason reported");
    return `${head}\nBlocked by a rule, not by a missing skill: ${detail}\nResolve the listed rule, then retry once. Never bypass the gate.`;
  }

  const unavailable = missing.filter((skill) => failure.unavailableSkills.includes(skill));
  const alreadyLoaded = missing.filter((skill) => loaded.has(skill) && !unavailable.includes(skill));
  const toLoad = missing.filter((skill) => !loaded.has(skill) && !unavailable.includes(skill));

  if (attempt > 1) {
    const lines = [
      `${head} GATE RELOAD FAILED on attempt ${attempt}: still missing ${missing.join(", ")} after skill() loads.`,
      "The loads did not register — diagnose instead of retrying:",
      "  1. Confirm the skill is installed and the index matches (`novahiz doctor`).",
      "  2. Realign the index (`novahiz sync`), then load the named skills again.",
      "  3. If doctor shows the skill installed for another root but not this one (for example ~/.agents/skills vs ~/.config/opencode/skills), run `novahiz install --yes` to place it, restart opencode so it discovers the new skills, then load again."
    ];
    if (unavailable.length > 0) {
      lines.push(
        `  - Not in the installed index: ${unavailable.join(", ")}. No load can count until \`novahiz sync\` realigns it.`
      );
    }
    const loadedMissing = missing.filter((skill) => loaded.has(skill));
    if (loadedMissing.length > 0) {
      lines.push(
        `  - Already loaded in this session: ${loadedMissing.join(", ")}. The gate is not seeing them: check \`novahiz doctor\` (resolved session, skill index).`
      );
    }
    lines.push("If the skill genuinely does not exist, report that honestly to the user and stop. Never bypass the gate.");
    return lines.join("\n");
  }

  const lines = [`${head} Missing skills: ${missing.join(", ")}.`];
  if (toLoad.length > 0) {
    // novahiz-gate explains the block; only add it when it is not loaded yet.
    const loads = loaded.has("novahiz-gate") || toLoad.includes("novahiz-gate") ? [...toLoad] : [...toLoad, "novahiz-gate"];
    lines.push("GATE RELOAD — execute now, do not ask the user, do not stop:");
    for (const [index, skill] of loads.entries()) lines.push(`  ${index + 1}. skill({id:"${skill}"})`);
    lines.push(
      `  ${loads.length + 1}. Retry this exact ${failure.tool} call once, then continue the user's task where it left off.`
    );
  } else {
    lines.push("Nothing can be loaded to clear this: no missing skill is both unloaded and present in the index.");
  }
  if (unavailable.length > 0) {
    lines.push(`Not in the installed index, so a load cannot count: ${unavailable.join(", ")}.`);
    lines.push("Run `novahiz sync` first (or `novahiz install --yes` if the skill is not on disk), then retry.");
  }
  if (alreadyLoaded.length > 0) {
    lines.push(
      `Already loaded in this session: ${alreadyLoaded.join(", ")}. The gate is not seeing them: run \`novahiz doctor\` (resolved session, skill index) before retrying.`
    );
  }
  lines.push("Never bypass the gate: no NOVAHIZ_GATE, no alternate tool, no shell write, no editing around the block.");
  return lines.join("\n");
}
