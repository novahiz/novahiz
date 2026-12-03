#!/usr/bin/env node
// Résumé déterministe d'un rapport Herald : compteur par règle et plan de lots.
// Lecture seule. Aucune dépendance externe.

import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("usage: node herald-summary.mjs <rapport.md>");
  process.exit(2);
}

const text = readFileSync(file, "utf8");
const lines = text.split(/\r?\n/);
const counts = new Map();
let total = 0;

// Herald écrit une ligne par finding avec un identifiant de règle. On accepte
// les formes "Rule id: X", "Règle : X" et "id: X" sans inventer de règles.
const pattern = /(?:Rule id|Règle|rule|id)\s*[:=]\s*([A-Za-z0-9_.-]+)/i;
for (const line of lines) {
  const match = line.match(pattern);
  if (!match) continue;
  const id = match[1];
  counts.set(id, (counts.get(id) ?? 0) + 1);
  total += 1;
}

const ordered = [...counts.entries()].sort((a, b) => b[1] - a[1]);
const auto = new Set(["line-too-long", "long-line", "format", "prettier"]);
const lot1 = ["unused-import", "unused-variable", "eqeqeq", "no-empty", "no-unneeded-ternary", "react/jsx-key", "jsx-key", "duplicate-object"];

console.log(`Rapport : ${file}`);
console.log(`Findings avec identifiant de règle : ${total}`);
console.log("");
console.log("| Règle | Count | Lot |");
console.log("|---|---:|---|");
for (const [id, count] of ordered) {
  const lot = auto.has(id) ? 0 : lot1.includes(id) ? 1 : 2;
  console.log(`| ${id} | ${count} | ${lot} |`);
}
if (ordered.length === 0) {
  console.log("| (aucun identifiant reconnu) | 0 | — |");
}
