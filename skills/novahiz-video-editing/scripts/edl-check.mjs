#!/usr/bin/env node
// Valide une EDL avant rendu. Aucune dépendance externe, aucun fichier modifié.

import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

const HELP = `Usage: node edl-check.mjs <edl.json> [--duration <seconds>] [--vertical]

Checks: version, ordered beats, no overlap, target duration, reasons for cuts,
split edits (audioLead/sourceHeadroom), pacing variation, sorted captions,
relative and existing insert files, optional 25-char vertical caption limit.
Prints JSON with a pacing report, exits 2 on error.
`;

const args = process.argv.slice(2);
if (args.includes("--help") || args.length === 0) {
  process.stdout.write(HELP);
  process.exit(0);
}

const file = args[0];
const durationIndex = args.indexOf("--duration");
const expectedDuration = durationIndex >= 0 ? Number(args[durationIndex + 1]) : undefined;

let edl;
try {
  edl = JSON.parse(readFileSync(file, "utf8"));
} catch (error) {
  process.stderr.write(`EDL illisible : ${error.message}\n`);
  process.exit(2);
}

const errors = [];
if (edl.version !== 1) errors.push("version doit valoir 1");
if (typeof edl.targetDuration !== "number" || edl.targetDuration <= 0) errors.push("targetDuration invalide");
const beats = Array.isArray(edl.beats) ? edl.beats : [];
if (beats.length === 0) errors.push("beats doit contenir au moins un élément");

let previousEnd = -1;
for (let index = 0; index < beats.length; index += 1) {
  const beat = beats[index];
  if (typeof beat.start !== "number" || typeof beat.end !== "number" || beat.end <= beat.start) {
    errors.push(`beats[${index}]: bornes invalides`);
    continue;
  }
  if (beat.start < previousEnd) errors.push(`beats[${index}]: chevauchement`);
  previousEnd = beat.end;
  if ((beat.action === "cut" || beat.action === "replace") && !beat.reason?.trim()) {
    errors.push(`beats[${index}]: raison requise pour ${beat.action}`);
  }
  if (!beat.action?.trim()) errors.push(`beats[${index}]: action absente`);
  const lead = beat.audioLead ?? 0;
  if (typeof lead !== "number" || !Number.isFinite(lead)) {
    errors.push(`beats[${index}]: audioLead doit être un nombre`);
  } else {
    if (index === 0 && lead !== 0) errors.push("beats[0]: audioLead doit valoir 0");
    if (Math.abs(lead) >= 0.0001) {
      const headroom = beat.sourceHeadroom ?? 0;
      if (typeof headroom !== "number" || headroom < Math.abs(lead)) {
        errors.push(`beats[${index}]: sourceHeadroom insuffisant pour audioLead ${lead}`);
      }
      if (Math.abs(lead) < 0.15) errors.push(`beats[${index}]: split edit inaudible sous 0,15 s`);
    }
  }
}

if (typeof edl.targetDuration === "number" && beats.length > 0) {
  const last = beats[beats.length - 1];
  if (Math.abs(last.end - edl.targetDuration) > 0.5) {
    errors.push(`durée des beats (${last.end}) différente de targetDuration (${edl.targetDuration})`);
  }
}
if (Number.isFinite(expectedDuration) && typeof edl.targetDuration === "number") {
  if (Math.abs(expectedDuration - edl.targetDuration) > 0.5) {
    errors.push(`durée mesurée (${expectedDuration}) différente de targetDuration (${edl.targetDuration})`);
  }
}

const durations = beats.map((beat) => beat.end - beat.start).filter((value) => Number.isFinite(value) && value > 0);
const meanShot = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
const variance = durations.length > 0
  ? durations.reduce((sum, value) => sum + (value - meanShot) ** 2, 0) / durations.length
  : 0;
const variation = meanShot > 0 ? Math.sqrt(variance) / meanShot : 0;
const finalShot = durations.length > 0 ? durations[durations.length - 1] : 0;
const pacing = { meanShot: Number(meanShot.toFixed(3)), variation: Number(variation.toFixed(3)), finalShot: Number(finalShot.toFixed(3)), warnings: [] };
if (variation > 0 && variation < 0.15) pacing.warnings.push("variation des durées < 15 % : montage mécanique");
if (meanShot > 0 && finalShot < meanShot) pacing.warnings.push("dernier plan plus court que la moyenne : finale précipité");

const vertical = args.includes("--vertical");
const captions = Array.isArray(edl.captions) ? edl.captions : [];
let lastCaptionEnd = -1;
for (let index = 0; index < captions.length; index += 1) {
  const caption = captions[index];
  if (caption.start < lastCaptionEnd) errors.push(`captions[${index}]: chevauchement`);
  lastCaptionEnd = caption.end;
  if (!caption.text?.trim()) errors.push(`captions[${index}]: texte vide`);
  if (vertical) {
    for (const line of String(caption.text ?? "").split(/\r?\n/)) {
      if ([...line].length > 25) errors.push(`captions[${index}]: ligne de ${[...line].length} caractères > 25 en vertical`);
    }
  }
}

const base = dirname(file);
for (const [index, insert] of (Array.isArray(edl.inserts) ? edl.inserts : []).entries()) {
  if (typeof insert.file !== "string" || isAbsolute(insert.file)) {
    errors.push(`inserts[${index}]: chemin relatif requis`);
    continue;
  }
  if (!existsSync(join(base, insert.file))) errors.push(`inserts[${index}]: fichier absent ${insert.file}`);
  if (!insert.license?.trim()) errors.push(`inserts[${index}]: licence absente`);
}

console.log(JSON.stringify({
  ok: errors.length === 0,
  errors,
  beats: beats.length,
  captions: captions.length,
  vertical,
  pacing
}));
process.exit(errors.length === 0 ? 0 : 2);
