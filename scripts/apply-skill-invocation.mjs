#!/usr/bin/env node
// Applique la politique d'invocation des skills : une skill que le classifieur
// route de toute facon (elle est requise par une roadmap de categorie) n'a pas
// besoin d'etre annoncee au modele a chaque requete. OpenCode omet de la liste
// les skills dont le frontmatter porte `metadata.opencode/autoinvoke: false`
// (https://opencode.ai/docs/skills/ § Frontmatter) ; elles restent chargeables
// par nom via le gate ou par @mention.
//
// Regle : cible = skills requises par une roadmap ou par defaultSkills d'une
// categorie, MOINS celles de la roadmap `general` (le socle toujours utile).
//
//   node scripts/apply-skill-invocation.mjs --dry-run
//   node scripts/apply-skill-invocation.mjs
//   node scripts/apply-skill-invocation.mjs --check   (exit 1 si derive)

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS = join(ROOT, "skills");
const KEY = "opencode/autoinvoke";

function usage() {
  console.log(`Usage: node scripts/apply-skill-invocation.mjs [--dry-run | --check]

Ajoute \`metadata.${KEY}: false\` aux skills requises par une roadmap de
categorie (hors roadmap general), pour qu'OpenCode ne les annonce plus a chaque
requete. Idempotent.

  --dry-run  liste ce qui changerait, sans ecrire
  --check    exit 1 si une skill cible n'a pas encore la cle`);
}

/** Ids des skills que le classifieur route : defaultSkills + requireSkills des roadmaps. */
export function routedSkillIds(categories) {
  const routed = new Set();
  const general = new Set();
  for (const category of categories) {
    for (const skill of category.defaultSkills ?? []) routed.add(skill);
    for (const step of category.roadmap?.steps ?? []) {
      for (const skill of step.requireSkills ?? []) {
        routed.add(skill);
        if (category.id === "general") general.add(skill);
      }
    }
  }
  for (const skill of general) routed.delete(skill);
  return routed;
}

/** Ajoute la cle au frontmatter ; rend le texte inchange si elle y est deja. */
export function withAutoinvokeOff(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return text;
  const frontmatter = match[1];
  if (new RegExp(`^\\s*${KEY.replace("/", "\\/")}\\s*:`, "m").test(frontmatter)) return text;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const patched = /^metadata:\s*$/m.test(frontmatter)
    ? frontmatter.replace(/^metadata:\s*$/m, `metadata:${eol}  ${KEY}: false`)
    : `${frontmatter}${eol}metadata:${eol}  ${KEY}: false`;
  return text.slice(0, match.index) + text.slice(match.index).replace(frontmatter, patched);
}

function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    usage();
    return 0;
  }
  const dryRun = argv.includes("--dry-run");
  const check = argv.includes("--check");
  const categories = JSON.parse(readFileSync(join(ROOT, "catalog", "categories.json"), "utf8"));
  const routed = routedSkillIds(categories);
  const changed = [];
  const missing = [];
  const untouched = [];
  for (const entry of readdirSync(SKILLS)) {
    const file = join(SKILLS, entry, "SKILL.md");
    try {
      if (!statSync(file).isFile()) continue;
    } catch {
      continue;
    }
    const text = readFileSync(file, "utf8");
    const next = routed.has(entry) ? withAutoinvokeOff(text) : text;
    if (next !== text) {
      changed.push(entry);
      if (!dryRun && !check) writeFileSync(file, next, "utf8");
    } else if (routed.has(entry)) {
      missing.push(entry);
    } else {
      untouched.push(entry);
    }
  }
  console.log(
    JSON.stringify(
      {
        routed: routed.size,
        changed: changed.length,
        alreadySet: missing.length,
        untouched: untouched.length,
        dryRun,
        check,
        changedIds: changed.sort()
      },
      null,
      2
    )
  );
  if (check && changed.length > 0) {
    console.error(`derive : ${changed.length} skill(s) cible(s) sans ${KEY}: false`);
    return 1;
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
