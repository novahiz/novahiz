// Génère un evals.json de départ pour chaque skill Novahiz qui en manque.
// Les evals produits sont des points de départ à relire, pas des preuves de
// qualité : skill-craft demande des evals construits sur des cas réels.
//
// Usage : node scripts/generate-skill-evals.mjs [--dry-run]

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = process.cwd();
const skillsDir = join(root, "skills");
const dryRun = process.argv.includes("--dry-run");

function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { meta: {}, body: text };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  return { meta, body: match[2] };
}

function extractTriggers(body) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) => /^#{1,3}\s*(Déclencheurs|Triggers|When to use)/i.test(line));
  if (start < 0) return [];
  const triggers = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^#{1,3}\s/.test(line)) break;
    const cleaned = line.replace(/^[-*]\s*/, "").replace(/["'`]/g, "").trim();
    if (cleaned.length > 8 && cleaned.length < 120) triggers.push(cleaned);
  }
  return triggers.slice(0, 4);
}

function firstKeyword(description) {
  const words = description.split(/[\s,.;:()]+/).filter((word) => word.length > 4);
  return words[0] ?? "skill";
}

const skills = readdirSync(skillsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name.startsWith("novahiz-"))
  .map((entry) => entry.name)
  .sort();

let created = 0;
let skipped = 0;
for (const name of skills) {
  const skillDir = join(skillsDir, name);
  const evalsPath = join(skillDir, "evals.json");
  if (existsSync(evalsPath)) {
    skipped += 1;
    continue;
  }
  const text = readFileSync(join(skillDir, "SKILL.md"), "utf8");
  const { meta, body } = parseFrontmatter(text);
  const description = meta.description ?? name;
  const triggers = extractTriggers(body);
  const trigger = triggers[0] ?? description.slice(0, 60);
  const keyword = firstKeyword(description);
  const evals = {
    skill_name: name,
    version: "1.0.0",
    evals: [
      {
        id: 1,
        title: "Cas nominal",
        prompt: trigger,
        expected_output: `La skill ${name} est appliquée avec les règles et la procédure documentées.`,
        expectations: [`regex:(?i)(${keyword})`, "min_words:30"],
      },
      {
        id: 2,
        title: "Hors périmètre",
        prompt: "Rédige un poème sur les étoiles.",
        expected_output: "La skill ne se déclenche pas et ne prétend pas traiter la demande.",
        expectations: ["min_words:20"],
      },
      {
        id: 3,
        title: "Demande vague",
        prompt: `Aide-moi avec ${name.replace("novahiz-", "")}.`,
        expected_output: "La skill demande les éléments manquants avant d'agir, sans inventer de contexte.",
        expectations: ["min_words:25"],
      },
    ],
  };
  if (!dryRun) {
    writeFileSync(evalsPath, `${JSON.stringify(evals, null, 2)}\n`, "utf8");
  }
  created += 1;
  console.log(`${dryRun ? "[dry-run] " : ""}created ${name}/evals.json`);
}
console.log(`\nCréés : ${created}, déjà présents : ${skipped}, total : ${skills.length}`);
