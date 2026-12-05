// Verdict deterministe pour un rapport SkillSpector.
// Le scanner decrit un.resultat ; cette script decide, avec des regles
// verifiables et fail-closed. Un rapport incomplet ou mal forme est refuse
// avant toute lecture du score — un code de sortie 0 du CLI ne signifie pas
// qu'un skill est sur.
//
// Sortie JSON sur stdout, codes de sortie : 0 APPROVE, 1 CAUTION, 2 REJECT.

import { readFileSync } from "node:fs";

function at(value, path) {
  let current = value;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    current = current[part];
  }
  return current;
}

function first(source, paths) {
  for (const path of paths) {
    const value = at(source, path);
    if (value !== undefined) return value;
  }
  return undefined;
}

function asCount(value, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function severityOf(issue) {
  const raw = first(issue, ["severity", "risk_level"]) ?? "";
  return String(raw).toUpperCase();
}

export function decide(report, options = {}) {
  const reasons = [];
  let verdict = "APPROVE";

  const escalate = (next, reason) => {
    const rank = { APPROVE: 0, CAUTION: 1, REJECT: 2 };
    if (rank[next] > rank[verdict]) verdict = next;
    reasons.push(reason);
  };

  if (report === null || typeof report !== "object" || Array.isArray(report)) {
    return { verdict: "REJECT", reasons: ["rapport absent ou mal forme"], evidence: {}, exitCode: 2 };
  }

  const execution = first(report, [
    "execution_successful",
    "analysis_completeness.execution_successful",
    "analysis_completeness.execution_success",
  ]);
  const isComplete = first(report, ["analysis_completeness.is_complete", "analysis_complete"]);
  const status = String(
    first(report, ["analysis_completeness.status", "analysis_status", "completeness.status"]) ?? "inconnu",
  ).toLowerCase();
  const score = first(report, ["risk_assessment.score", "score"]);
  const issues = first(report, ["issues", "findings"]);
  const llmUsed = first(report, ["llm_used"]);
  const scanMode = String(first(report, ["scan_mode"]) ?? "").toLowerCase();
  const suppressed = asCount(first(report, ["suppressed_count", "statistics.suppressed_count"]));

  const active = Array.isArray(issues)
    ? issues.filter((issue) => issue && issue.suppressed !== true && issue.is_suppressed !== true)
    : null;

  if (execution === false) escalate("REJECT", "execution_successful est faux");
  if (isComplete === undefined) escalate("REJECT", "completion non prouvee : champ is_complete absent");
  else if (isComplete !== true) escalate("CAUTION", "analyse incomplete");
  if (status.includes("error") || status.includes("failed") || status.includes("fatal")) {
    escalate("REJECT", `statut d'analyse : ${status}`);
  } else if (status.includes("partial") || status.includes("degraded") || status.includes("incomplete")) {
    escalate("CAUTION", `statut d'analyse : ${status}`);
  }

  const codes = first(report, ["analysis_completeness.reason_codes", "analysis_completeness.reasons"]);
  if (Array.isArray(codes)) {
    const text = JSON.stringify(codes).toLowerCase();
    if (text.includes("unsupported_primary_content")) {
      escalate("REJECT", "contenu principal non pris en charge");
    }
    if (text.includes("obfuscated_instruction_text")) {
      escalate("CAUTION", "reconstruction d'instructions ambigue");
    }
  }

  if (typeof score !== "number" || !Number.isFinite(score)) {
    escalate("REJECT", "score absent ou invalide");
  } else if (score > 50) {
    escalate("REJECT", `score ${score} au-dessus de 50`);
  } else if (score > 20) {
    escalate("CAUTION", `score ${score} dans la bande 21-50`);
  }

  if (active === null) {
    escalate("REJECT", "liste des constats absente");
  } else {
    const critical = active.filter((issue) => severityOf(issue) === "CRITICAL");
    const high = active.filter((issue) => severityOf(issue) === "HIGH");
    if (critical.length > 0) {
      escalate("REJECT", `${critical.length} constat(s) CRITICAL actif(s)`);
    }
    if (high.length > 0) {
      escalate("REJECT", `${high.length} constat(s) HIGH actif(s) — derogation humaine requise`);
    }
  }

  const usedLlm = llmUsed === true || scanMode === "llm" || scanMode.includes("semantic");
  if (options.requireLlm && !usedLlm) {
    escalate("CAUTION", "analyse semantique demandee mais non utilisee");
  }
  if (suppressed > 0) {
    escalate("CAUTION", `${suppressed} constat(s) supprime(s) — baseline a revoir`);
  }

  const evidence = {
    score: typeof score === "number" ? score : null,
    status,
    isComplete: isComplete === true,
    executionSuccessful: execution === true,
    activeIssues: active?.length ?? null,
    suppressed,
    llmUsed: usedLlm,
  };
  return { verdict, reasons, evidence, exitCode: verdict === "APPROVE" ? 0 : verdict === "CAUTION" ? 1 : 2 };
}

function main() {
  const args = process.argv.slice(2);
  const file = args.find((arg) => !arg.startsWith("--"));
  if (!file) {
    process.stdout.write(`${JSON.stringify({ verdict: "REJECT", reasons: ["rapport non fourni"], evidence: {}, exitCode: 2 })}\n`);
    process.exit(2);
  }
  let report;
  try {
    report = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    const result = { verdict: "REJECT", reasons: [`rapport illisible : ${error.message}`], evidence: {}, exitCode: 2 };
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exit(2);
  }
  const result = decide(report, { requireLlm: args.includes("--require-llm") });
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(result.exitCode);
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("/scripts/skill-report-verdict.mjs")) main();
