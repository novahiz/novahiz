#!/usr/bin/env node
// Valide une EDL avant rendu. Aucune dépendance externe, aucun fichier modifié.

import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

const HELP = `Usage: node edl-check.mjs <edl.json> [--duration <seconds>]

Checks: version, ordered beats, no overlap, target duration, reasons for cuts,
sorted captions, relative and existing insert files. Prints JSON, exits 2 on error.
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

const captions = Array.isArray(edl.captions) ? edl.captions : [];
let lastCaptionEnd = -1;
for (let index = 0; index < captions.length; index += 1) {
  const caption = captions[index];
  if (caption.start < lastCaptionEnd) errors.push(`captions[${index}]: chevauchement`);
  lastCaptionEnd = caption.end;
  if (!caption.text?.trim()) errors.push(`captions[${index}]: texte vide`);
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

console.log(JSON.stringify({ ok: errors.length === 0, errors, beats: beats.length, captions: captions.length }));
process.exit(errors.length === 0 ? 0 : 2);
