// Collecte des raccourcis assumés, écrits sous la forme :
//   shortcut: <limite>, <quand migrer>
// Un marqueur sans déclencheur de migration n'est pas une dette suivie : il est
// ignoré. La sortie est déterministe, triée par chemin puis par ligne.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

export interface Shortcut {
  file: string;
  line: number;
  limit: string;
  when: string;
  raw: string;
}

const SKIPPED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".novahiz",
  "vendor",
  "tmp",
  "coverage",
  "journal-archive",
]);

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mjs",
  ".js",
  ".jsx",
  ".py",
  ".php",
  ".go",
  ".rs",
  ".dart",
  ".md",
  ".jsonc",
  ".yaml",
  ".yml",
  ".java",
  ".kt",
  ".rb",
]);

export interface ShortcutOptions {
  includeTests?: boolean;
}

const FIXTURE_DIRS = new Set(["tests", "test", "fixtures", "__fixtures__"]);

export function collectShortcuts(
  root: string,
  options: ShortcutOptions = {},
): { entries: Shortcut[]; skipped: number } {
  const entries: Shortcut[] = [];
  let skipped = 0;
  const base = resolve(root);
  const excluded = options.includeTests ? SKIPPED_DIRS : new Set([...SKIPPED_DIRS, ...FIXTURE_DIRS]);

  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (excluded.has(entry.name)) continue;
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (!TEXT_EXTENSIONS.has(extname(entry.name))) continue;
      let text: string;
      try {
        text = readFileSync(path, "utf8");
      } catch {
        skipped += 1;
        continue;
      }
      for (const [index, line] of text.split(/\r?\n/).entries()) {
        const marker = line.indexOf("shortcut:");
        if (marker < 0) continue;
        // Un marqueur est un commentaire de code, pas une phrase de doc.
        // Exiger un préfixe de commentaire évite de comptabiliser les
        // explications du genre « a `shortcut:` marker ».
        const prefix = line.slice(0, marker);
        if (!/(?:\/\/|#|<!--|\/\*|\*)/.test(prefix)) continue;
        const body = line.slice(marker + "shortcut:".length).trim();
        const parts = body.split(",");
        const limit = (parts[0] ?? "").trim();
        const when = parts.slice(1).join(",").trim();
        // Les exemples de documentation ne sont pas des dettes réelles.
        if (!limit || !when || /^[<`]/.test(limit) || /^[<`]/.test(when)) continue;
        entries.push({
          file: relative(base, path).replace(/\\/g, "/"),
          line: index + 1,
          limit,
          when,
          raw: line.trim(),
        });
      }
    }
  };

  walk(base);
  entries.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return { entries, skipped };
}

/**
 * Ecrit le ledger daté dans `.novahiz/shortcuts.json`. Appelé automatiquement
 * a la cloture d'un todo : la dette assumée ne dépend plus d'un geste manuel.
 * L'ecriture est fail-soft : un ledger indisponible ne bloque jamais la tâche.
 */
export function recordShortcutLedger(
  root: string,
  options: ShortcutOptions = {},
): { path?: string; count: number; skipped: number; error?: string } {
  try {
    const { entries, skipped } = collectShortcuts(root, options);
    const directory = join(resolve(root), ".novahiz");
    mkdirSync(directory, { recursive: true });
    const path = join(directory, "shortcuts.json");
    writeFileSync(
      path,
      `${JSON.stringify(
        {
          captured_at: new Date().toISOString(),
          root: resolve(root),
          count: entries.length,
          skipped,
          entries,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    return { path, count: entries.length, skipped };
  } catch (error) {
    return { count: 0, skipped: 0, error: error instanceof Error ? error.message : String(error) };
  }
}

export function renderShortcuts(entries: readonly Shortcut[], skipped = 0): string {
  const lines = ["# Shortcut ledger", "", `${entries.length} raccourci(s) suivi(s), ${skipped} fichier(s) illisible(s).`, ""];
  if (entries.length === 0) {
    lines.push("Aucun raccourci marqué.");
    return lines.join("\n") + "\n";
  }
  lines.push("| Fichier | Ligne | Limite | Quand migrer |");
  lines.push("| --- | ---: | --- | --- |");
  for (const entry of entries) {
    const cells = [entry.file, String(entry.line), entry.limit, entry.when].map((cell) => cell.replace(/\|/g, "\\|"));
    lines.push(`| ${cells.join(" | ")} |`);
  }
  return lines.join("\n") + "\n";
}
