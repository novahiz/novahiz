// Read access to the imported motion-guide catalogue.
//
// Only guide text is present (motion.md + TEMPLATE.md + derived metadata), so
// nothing here can render a third-party project: these entries are reference
// guidance, not runnable templates. Callers read them to plan a composition.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { StudioError } from "./store.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const ID_RE = /^motion-[a-f0-9-]{36}$/;
let cached = null;

export function libraryRoot() {
  return process.env.NOVAHIZ_STUDIO_LIBRARY || join(here, "..", "library", "motion-guides");
}

export function loadCatalog() {
  if (cached) return cached;
  try {
    const catalog = JSON.parse(readFileSync(join(libraryRoot(), "catalog.json"), "utf8"));
    cached = catalog;
    return catalog;
  } catch {
    throw new StudioError("LIBRARY_MISSING", `No motion-guide catalogue at ${libraryRoot()}`);
  }
}

const SUMMARY_FIELDS = ["id", "title", "summary", "style", "useCases", "visual", "canvas", "fps", "durationSeconds", "sourceUrl", "category", "tags"];

function brief(entry) {
  const out = {};
  for (const key of SUMMARY_FIELDS) out[key] = entry[key] ?? null;
  return out;
}

export function listTemplates({ query = "", useCase = "", limit = 20, offset = 0 } = {}) {
  const catalog = loadCatalog();
  const needle = String(query).trim().toLowerCase();
  const use = String(useCase).trim().toLowerCase();
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const matches = catalog.entries.filter((entry) => {
    if (use && !String(entry.useCases ?? "").toLowerCase().includes(use)) return false;
    if (!needle) return true;
    const haystack = [entry.title, entry.summary, entry.style, entry.useCases, entry.visual, entry.category, ...(entry.tags ?? [])]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
  return {
    total: catalog.entries.length,
    matched: matches.length,
    offset: safeOffset,
    limit: safeLimit,
    entries: matches.slice(safeOffset, safeOffset + safeLimit).map(brief)
  };
}

export function getTemplate({ id }) {
  if (!ID_RE.test(String(id))) throw new StudioError("INVALID_TEMPLATE_ID", "Template id must look like motion-<uuid>");
  const catalog = loadCatalog();
  const entry = catalog.entries.find((item) => item.id === id);
  if (!entry) throw new StudioError("TEMPLATE_NOT_FOUND", `No template ${id}`);
  const root = libraryRoot();
  const motion = readFileSync(join(root, entry.files.motion), "utf8");
  const template = readFileSync(join(root, entry.files.template), "utf8");
  return {
    ...brief(entry),
    licenseNote: catalog.source?.license_note ?? null,
    guide: {
      motion: motion.slice(0, 60_000),
      template: template.slice(0, 20_000)
    }
  };
}
