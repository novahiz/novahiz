#!/usr/bin/env node
// Originality gate for Novahiz-authored Three.js skills.
//
// Compares word 8-grams between a skill we write and a third-party reference
// corpus (downloaded outside the repository, never installed). Shared API
// identifiers are expected to overlap; shared prose is not. Fail-closed above
// the threshold so "zero plagiarism" is a measured fact, not an intention.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const N = 8;
const THRESHOLD = 0.05;

function tokens(text) {
  // Strip frontmatter: catalogue metadata is structural, not authored prose.
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  return body
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function grams(list, n = N) {
  const set = new Set();
  for (let i = 0; i + n <= list.length; i += 1) set.add(list.slice(i, i + n).join(" "));
  return set;
}

function collectFiles(path, out = []) {
  if (!existsSync(path)) return out;
  if (statSync(path).isFile()) {
    if (path.endsWith(".md")) out.push(path);
    return out;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    collectFiles(join(path, entry.name), out);
  }
  return out;
}

function corpusGrams(dir) {
  const all = new Set();
  for (const file of collectFiles(dir)) {
    for (const gram of grams(tokens(readFileSync(file, "utf8")))) all.add(gram);
  }
  return all;
}

const target = process.argv[2];
const reference =
  process.argv[3] ?? process.env.NOVAHIZ_THREEJS_REFERENCE ?? join(dirname(process.cwd()), "threejs-skills-audit");

if (!target) {
  console.error("usage: node scripts/threejs-originality.mjs <skill-dir-or-file> [reference-dir]");
  process.exit(2);
}
if (!existsSync(reference)) {
  console.error(`reference corpus absent: ${reference} (set NOVAHIZ_THREEJS_REFERENCE)`);
  process.exit(2);
}

const targetFiles = collectFiles(resolve(target));
if (targetFiles.length === 0) {
  console.error(`no markdown found under ${target}`);
  process.exit(2);
}

const referenceSet = corpusGrams(reference);
let total = 0;
let overlap = 0;
const samples = [];
for (const file of targetFiles) {
  const own = grams(tokens(readFileSync(file, "utf8")));
  total += own.size;
  for (const gram of own) {
    if (referenceSet.has(gram)) {
      overlap += 1;
      if (samples.length < 5) samples.push(gram);
    }
  }
}
const ratio = total === 0 ? 0 : overlap / total;
const verdict = ratio > THRESHOLD ? "FAIL" : "PASS";
console.log(
  JSON.stringify({
    verdict,
    threshold: THRESHOLD,
    n: N,
    targetGrams: total,
    sharedGrams: overlap,
    ratio: Math.round(ratio * 10000) / 10000,
    samples
  })
);
process.exit(verdict === "PASS" ? 0 : 1);
