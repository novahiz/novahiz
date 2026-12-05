// Vérification déterministe des evals.json : schéma, compilation des regex,
// cohérence skill_name et présence des fichiers référencés. Ne mesure pas
// l'effet d'un skill sur un modèle ; cela demande un harness d'exécution.
//
// Usage : node scripts/eval-check.mjs [skill...]

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = join(root, "skills");
const args = process.argv.slice(2);
const targets = args.length ? args : readdirSync(skillsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

let total = 0;
let failed = 0;
for (const name of targets) {
  const evalsPath = join(skillsDir, name, "evals.json");
  if (!existsSync(evalsPath)) {
    console.log(`${name}: aucun evals.json`);
    continue;
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(evalsPath, "utf8"));
  } catch (error) {
    console.log(`${name}: JSON invalide — ${error.message}`);
    failed += 1;
    continue;
  }
  const problems = [];
  const declaredSkill = parsed.skill_name ?? parsed.skill;
  if (declaredSkill && declaredSkill !== name) problems.push(`skill_name "${declaredSkill}" != "${name}"`);
  if (!Array.isArray(parsed.evals) || parsed.evals.length === 0) problems.push("aucun eval");
  const ids = new Set();
  for (const item of parsed.evals ?? []) {
    if (ids.has(item.id)) problems.push(`id duplique ${item.id}`);
    ids.add(item.id);
    if (!item.prompt) problems.push(`eval ${item.id}: prompt absent`);
    const hasOutput = item.expected_output || item.expected;
    const hasExpectations = Array.isArray(item.expectations) || Array.isArray(item.expect) || Array.isArray(item.checks);
    if (!hasOutput && !hasExpectations && item.should_trigger === undefined) problems.push(`eval ${item.id}: ni sortie attendue ni expectations`);
    for (const expectation of item.expectations ?? item.expect ?? item.checks ?? []) {
      if (typeof expectation === "string" && expectation.startsWith("regex:")) {
        let pattern = expectation.slice("regex:".length);
        const flags = pattern.startsWith("(?i)") ? "i" : "";
        if (flags) pattern = pattern.slice(4);
        try {
          new RegExp(pattern, flags);
        } catch (error) {
          problems.push(`eval ${item.id}: regex invalide ${pattern} — ${error.message}`);
        }
      }
      if (typeof expectation === "string" && expectation.startsWith("file_exists:")) {
        const relative = expectation.slice("file_exists:".length);
        if (!existsSync(join(skillsDir, name, relative))) problems.push(`eval ${item.id}: fichier absent ${relative}`);
      }
    }
  }
  total += 1;
  if (problems.length) {
    failed += 1;
    console.log(`${name}: ECHEC (${problems.length})`);
    for (const problem of problems) console.log(`  - ${problem}`);
  } else {
    console.log(`${name}: OK (${parsed.evals.length} evals)`);
  }
}
console.log(`\nSkills vérifiés : ${total}, en échec : ${failed}`);
process.exit(failed > 0 ? 1 : 0);
