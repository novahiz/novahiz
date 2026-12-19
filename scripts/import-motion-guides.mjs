#!/usr/bin/env node
// Imports the guide text of the OpenMotion template catalogue into
// novahiz-studio.
//
// What is copied: `source/motion.md` and `TEMPLATE.md` per template, plus a
// derived `catalog.json`. What is never copied: source HTML/CSS/JS, demos,
// previews, and every file under `source/assets/` (reference footage, brands,
// screenshots and fonts keep their original rights per each TEMPLATE.md).
//
// Usage:
//   node scripts/import-motion-guides.mjs --from <repo>/library/templates/catalog
//        [--to mcp/novahiz-studio/library/motion-guides]
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const from = resolve(arg("from", ""));
const to = resolve(arg("to", join(repoRoot, "mcp", "novahiz-studio", "library", "motion-guides")));

if (!from || !existsSync(join(from, "catalog.json"))) {
  console.error("Missing --from <path containing catalog.json>");
  process.exit(1);
}

const sourceCatalog = JSON.parse(readFileSync(join(from, "catalog.json"), "utf8"));
const entries = [];
let skipped = 0;

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });

// Apache-2.0 requires shipping the licence text alongside the copied content.
const licencePath = resolve(from, "..", "..", "..", "LICENSE");
if (existsSync(licencePath)) cpSync(licencePath, join(to, "LICENSE-OPENMOTION"));
else console.warn("note: repository LICENSE not found, nothing copied as LICENSE-OPENMOTION");

for (const entry of readdirSync(from, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const id = entry.name;
  const dir = join(from, id);
  const motionPath = join(dir, "source", "motion.md");
  const templatePath = join(dir, "TEMPLATE.md");
  if (!existsSync(motionPath) || !existsSync(templatePath)) {
    skipped += 1;
    continue;
  }
  const targetDir = join(to, id);
  mkdirSync(targetDir, { recursive: true });
  cpSync(motionPath, join(targetDir, "motion.md"));
  cpSync(templatePath, join(targetDir, "TEMPLATE.md"));

  let meta = {};
  try {
    meta = JSON.parse(readFileSync(join(dir, "template.json"), "utf8"));
  } catch {
    /* metadata optional */
  }
  let manifest = {};
  try {
    manifest = JSON.parse(readFileSync(join(dir, "source", "manifest.json"), "utf8"));
  } catch {
    /* manifest optional */
  }
  const en = meta.locales?.en?.original ?? {};
  const base = meta.entry?.original ?? {};
  const pick = (key, fallback = "") => String(en[key] ?? base[key] ?? "").slice(0, 500);
  entries.push({
    id,
    title: pick("templateName", id),
    summary: pick("summary"),
    style: pick("styleDescription"),
    useCases: pick("promotionalUseCases"),
    visual: pick("visualPresentation"),
    tags: Array.isArray(base.motionTags) ? base.motionTags.map(String).slice(0, 12) : [],
    category: String(base.category ?? "").slice(0, 80),
    canvas: manifest.canvas ?? null,
    fps: manifest.fps ?? null,
    durationSeconds: manifest.durationSeconds ?? null,
    sourceUrl: String(base.sourceUrl ?? manifest.provenance?.sourceIdentity?.sourceUrl ?? "").slice(0, 300),
    locales: Object.keys(meta.locales ?? {}),
    files: { motion: `${id}/motion.md`, template: `${id}/TEMPLATE.md` }
  });
}

entries.sort((a, b) => a.title.localeCompare(b.title));

const catalog = {
  schema_version: 1,
  source: {
    repository: "https://github.com/nexu-io/openmotion",
    head: "056d885",
    license: "Apache-2.0",
    license_note:
      "Guide text only. Reference footage, brands, screenshots and fonts retain their original rights and are not imported.",
    included: ["source/motion.md", "TEMPLATE.md", "derived metadata"],
    excluded: ["source/assets/**", "source/demos/**", "source/preview.html", "template visuals"]
  },
  count: entries.length,
  entries
};

writeFileSync(join(to, "catalog.json"), `${JSON.stringify(catalog, null, 2)}\n`, "utf8");
const digest = createHash("sha256").update(readFileSync(join(to, "catalog.json"))).digest("hex").slice(0, 16);
console.log(`imported ${entries.length} motion guides (skipped ${skipped}) into ${to}`);
console.log(`catalog.json catalogue sha256:${digest} count=${catalog.count}`);
