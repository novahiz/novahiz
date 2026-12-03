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
let pending = null;

// Format Herald : titre "### Nom — Attention ×123" puis ligne "Règle id : ...".
const heading = /^###\s+(.+?)\s+—\s+[^\n×]*×(\d+)/;
const ruleLine = /(?:Règle|Rule)\s+([A-Za-z0-9_.-]+)\s*:/i;
for (const line of lines) {
  const h = line.match(heading);
  if (h) {
    pending = { title: h[1].trim(), count: Number(h[2]) };
    continue;
  }
  const r = line.match(ruleLine);
  if (r && pending) {
    const id = r[1];
    counts.set(id, (counts.get(id) ?? 0) + pending.count);
    total += pending.count;
    pending = null;
  }
}

const ordered = [...counts.entries()].sort((a, b) => b[1] - a[1]);
const auto = new Set(["line-too-long", "long-line", "format", "prettier"]);
const lot1 = [
  "unused-import", "unused-variable", "no_unused_vars", "unused-parameter", "unused-export",
  "loose-equality", "eqeqeq", "empty-catch", "no-empty", "redundant-boolean", "no-unneeded-ternary",
  "jsx-missing-key", "react/jsx-key", "jsx-key", "else-after-return", "else-after-return",
  "commented-out-code", "duplicate-object", "no_alert", "no_debug_print"
];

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
