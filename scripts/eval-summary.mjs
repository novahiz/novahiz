// Agrège les fichiers comparison*.json des runs d'évaluation et imprime un
// tableau récapitulatif par skill et par eval. Lecture seule, sortie stable.
//
// Usage : node scripts/eval-summary.mjs [--json]

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = join(root, "skills");
const asJson = process.argv.includes("--json");

const rows = [];
for (const skill of readdirSync(skillsDir, { withFileTypes: true })) {
  if (!skill.isDirectory()) continue;
  const runsDir = join(skillsDir, skill.name, "evals", "runs");
  if (!existsSync(runsDir)) continue;
  for (const file of readdirSync(runsDir)) {
    if (!file.startsWith("comparison") || !file.endsWith(".json")) continue;
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(join(runsDir, file), "utf8"));
    } catch {
      rows.push({ skill: skill.name, file, error: "JSON invalide" });
      continue;
    }
    // Deux formats existent : arms agrégés, ou liste runs + aggregate.
    if (parsed.runs && parsed.aggregate) {
      rows.push({
        skill: skill.name,
        eval: `${parsed.eval_id} ${parsed.eval_name ?? ""}`.trim(),
        runs: parsed.runs.length,
        withSkill: `${parsed.aggregate.with_skill.passed}/${parsed.aggregate.with_skill.total}`,
        withoutSkill: `${parsed.aggregate.without_skill.passed}/${parsed.aggregate.without_skill.total}`,
        delta: (parsed.aggregate.with_skill.pass_rate - parsed.aggregate.without_skill.pass_rate).toFixed(2),
      });
    } else if (parsed.arms) {
      rows.push({
        skill: skill.name,
        eval: `${parsed.eval_id} ${parsed.eval_name ?? ""}`.trim(),
        runs: 1,
        withSkill: `${parsed.arms.with_skill.passed}/${parsed.arms.with_skill.total}`,
        withoutSkill: `${parsed.arms.without_skill.passed}/${parsed.arms.without_skill.total}`,
        delta: (parsed.arms.with_skill.pass_rate - parsed.arms.without_skill.pass_rate).toFixed(2),
      });
    }
  }
}
rows.sort((a, b) => a.skill.localeCompare(b.skill) || String(a.eval).localeCompare(String(b.eval)));

if (asJson) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log("| Skill | Eval | Runs | Avec skill | Sans skill | Delta |");
  console.log("| --- | --- | ---: | --- | --- | ---: |");
  for (const row of rows) {
    console.log(`| ${row.skill} | ${row.eval ?? row.error} | ${row.runs ?? 0} | ${row.withSkill ?? "—"} | ${row.withoutSkill ?? "—"} | ${row.delta ?? "—"} |`);
  }
  console.log(`\n${rows.length} cycle(s) d'évaluation archivé(s).`);
}
