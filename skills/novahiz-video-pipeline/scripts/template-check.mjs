#!/usr/bin/env node
// Valide un contrat de template avant une génération en série.
// Aucune dépendance externe, aucun fichier modifié, sortie JSON.

import { readFileSync } from "node:fs";

const HELP = `Usage: node template-check.mjs <template.json> <data.json> [--edl <edl.json>]

Checks version, measured duration, required fields, asset licenses,
deterministic flag, dated human approval and poster frames. Prints JSON.
Exits 2 on error.
`;

const args = process.argv.slice(2);
if (args.includes("--help") || args.length < 2) {
  process.stdout.write(HELP);
  process.exit(0);
}

function read(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    process.stderr.write(`${label} illisible : ${error.message}\n`);
    process.exit(2);
  }
}

const template = read(args[0], "template");
const data = read(args[1], "data");
const edlIndex = args.indexOf("--edl");
const edl = edlIndex >= 0 ? read(args[edlIndex + 1], "edl") : undefined;
const errors = [];

if (template.version !== 1) errors.push("version doit valoir 1");
if (template.duration?.source !== "measured") errors.push("duration.source doit être 'measured'");
if (!Number.isFinite(template.duration?.seconds) || template.duration.seconds <= 0) {
  errors.push("duration.seconds invalide");
}

const fields = Array.isArray(template.requiredFields) ? template.requiredFields : [];
if (fields.length === 0) errors.push("requiredFields doit contenir au moins un champ");
for (const field of fields) {
  const value = data?.[field];
  if (value === undefined || value === null || String(value).trim() === "") {
    errors.push(`champ requis absent ou vide : ${field}`);
  }
}

const assets = Array.isArray(template.assets) ? template.assets : [];
for (const [index, asset] of assets.entries()) {
  if (!asset.id || !asset.kind) errors.push(`assets[${index}]: id et kind requis`);
  if (!asset.license?.trim()) errors.push(`assets[${index}]: licence absente`);
  if (asset.license === "generated" && !asset.reviewedAt) {
    errors.push(`assets[${index}]: un actif généré doit être inspecté (reviewedAt)`);
  }
}

if (template.deterministic !== true) errors.push("deterministic doit être true");
if (!template.review?.templateApprovedAt || Number.isNaN(Date.parse(template.review.templateApprovedAt))) {
  errors.push("review.templateApprovedAt doit être une date ISO");
}
const posters = Array.isArray(template.review?.posterFrames) ? template.review.posterFrames : [];
if (posters.length === 0) errors.push("review.posterFrames doit contenir au moins un moment");

if (edl) {
  const beats = Array.isArray(edl.beats) ? edl.beats : [];
  const last = beats[beats.length - 1];
  if (!last || !Number.isFinite(last.end)) errors.push("EDL: beat final invalide");
  else if (Math.abs(last.end - template.duration.seconds) > (template.duration.tolerance ?? 0.5)) {
    errors.push(`durée EDL (${last.end}) différente du template (${template.duration.seconds})`);
  }
}

console.log(JSON.stringify({ ok: errors.length === 0, errors, fields: fields.length, assets: assets.length }));
process.exit(errors.length === 0 ? 0 : 2);
