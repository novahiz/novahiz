#!/usr/bin/env node
// Compare le script voulu à la parole réellement retranscrite après rendu.
// Aucune dépendance externe, aucun fichier modifié. Sortie JSON.

import { readFileSync } from "node:fs";

const HELP = `Usage: node transcript-diff.mjs --intended <file.json> --actual <file.json>

Each file is either an array of strings or { "words": [{ "text": "..." }] }.
Prints LCS opcodes (equal, replace, delete, insert), ratio and warnings.
Matching is exact: no token is ignored for being "popular". This mirrors
difflib with autojunk=False, which is required for a faithful script diff.
Exits 2 on unreadable input.
`;

const args = process.argv.slice(2);
if (args.includes("--help") || args.length === 0) {
  process.stdout.write(HELP);
  process.exit(0);
}

function option(name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

function tokens(path) {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const words = Array.isArray(raw) ? raw : raw.words;
  if (!Array.isArray(words)) throw new Error(`${path}: tableau de mots attendu`);
  return words.map((word) => String(typeof word === "string" ? word : word.text ?? "").trim()).filter(Boolean);
}

let intended, actual;
try {
  intended = tokens(option("intended"));
  actual = tokens(option("actual"));
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(2);
}

const warnings = [];
if (intended.length > 2000 || actual.length > 2000) {
  warnings.push("séquence > 2000 tokens : comparaison tronquée pour éviter un coût quadratique");
}
const a = intended.slice(0, 2000);
const b = actual.slice(0, 2000);

warnings.push("appariement exact : aucun token populaire ignoré (autojunk désactivé)");

const n = a.length;
const m = b.length;
const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
for (let i = n - 1; i >= 0; i -= 1) {
  for (let j = m - 1; j >= 0; j -= 1) {
    const match = a[i] === b[j];
    dp[i][j] = match ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
}

const opcodes = [];
let i = 0;
let j = 0;
while (i < n || j < m) {
  if (i < n && j < m && a[i] === b[j]) {
    opcodes.push({ tag: "equal", intended: [i, i + 1], actual: [j, j + 1], text: a[i] });
    i += 1;
    j += 1;
  } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
    opcodes.push({ tag: "insert", actual: [j, j + 1], text: b[j] });
    j += 1;
  } else {
    opcodes.push({ tag: "delete", intended: [i, i + 1], text: a[i] });
    i += 1;
  }
}

const compact = [];
for (const opcode of opcodes) {
  const last = compact[compact.length - 1];
  if (last && last.tag === opcode.tag) {
    last.count += 1;
    if (opcode.tag === "equal") last.text += ` ${opcode.text}`;
    else last.text += ` ${opcode.text}`;
  } else {
    compact.push({ ...opcode, count: 1 });
  }
}

const changes = compact.filter((entry) => entry.tag !== "equal");
const matched = dp[0][0];
const ratio = n + m > 0 ? (2 * matched) / (n + m) : 1;
for (const filler of ["euh", "uh", "hm", "mm"]) {
  if (b.some((token) => token.toLowerCase() === filler)) warnings.push(`mot de remplissage entendu : ${filler}`);
}

console.log(JSON.stringify({
  ratio: Number(ratio.toFixed(4)),
  intendedTokens: n,
  actualTokens: m,
  matched,
  changes: changes.map((entry) => ({ tag: entry.tag, count: entry.count, text: entry.text.trim() })),
  warnings
}, null, 2));
process.exit(0);
