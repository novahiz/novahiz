import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Memoire globale du harnais : un dossier unique, hors de tout projet, que
// chaque session OpenCode peut lire et enrichir. Elle ne remplace pas la memoire
// de projet (project-memory/, racinee au workspace et refusee hors workspace par
// la regle E_ROOT) : elle decrit l'utilisateur lui-meme — qui il est, ce qu'il
// demande, comment il travaille — la ou la memoire de projet decrit le code.
//
// Deux mecanismes distincts, deux racines distinctes :
//   - project-memory/  : racine = cwd du projet, portee par memory_* (MCP).
//   - memory/          : racine = config OpenCode, portee par `novahiz memory global`.
//
// Le fichier index.md est l'entree injectee dans le tableau `instructions` de
// opencode.jsonc. Il est regenere a chaque ecriture : c'est le sommaire qui
// voyage, pas les fichiers complets, pour que le cout en tokens reste borne
// dans tous les projets.

/** Fichiers de la memoire globale, dans l'ordre de lecture de l'index. */
export const GLOBAL_MEMORY_FILES = ["profile.md", "preferences.md", "projects.md", "journal.md"] as const;

/** Fichier genere, jamais edite a la main. */
export const GLOBAL_MEMORY_INDEX = "index.md";

/** Nombre de lignes maximum conservees dans journal.md avant rotation. */
export const JOURNAL_CAP = 200;

/** Lignes de corps extraites de chaque fichier pour l'index. */
const INDEX_BODY_LINES = 8;

/** Dernieres entrees de journal reprises dans l'index. */
const INDEX_JOURNAL_ENTRIES = 5;

/** Plafond dur de l'index : au-dela, le sommaire coute plus cher qu'il n'apporte. */
export const INDEX_MAX_LINES = 60;

const SEEDS: Record<string, string> = {
  "profile.md": [
    "# Profile",
    "",
    "> Who I am and how I work. Read fully before assuming a working style.",
    "",
    "## Working style",
    "",
    "- (to be filled as it is observed)",
    "",
    "## Communication",
    "",
    "- (language, level of detail, directness)",
    "",
    "## Recurring habits",
    "",
    "- (verification, commit, review habits)",
    "",
  ].join("\n"),
  "preferences.md": [
    "# Preferences",
    "",
    "> Durable preferences. Each entry states the rule and the evidence for it.",
    "",
    "## Rules",
    "",
    "- (one preference per line, with the reason when known)",
    "",
  ].join("\n"),
  "projects.md": [
    "# Projects",
    "",
    "> What I am working on, in flight or paused. Update when a project moves.",
    "",
    "| Project | State | Next step |",
    "| --- | --- | --- |",
    "",
  ].join("\n"),
  "journal.md": [
    "# Journal",
    "",
    `> Chronological log. Newest entry last. Rotated at ${JOURNAL_CAP} lines into journal-archive/.`,
    "",
  ].join("\n"),
};

/**
 * Racine de la memoire globale, dans l'ordre : NOVAHIZ_GLOBAL_MEMORY,
 * OPENCODE_CONFIG_DIR/memory, XDG_CONFIG_HOME/opencode/memory, ~/.config/opencode/memory.
 * Meme precedence que `opencodeConfigDir()` (install/lib.mjs) pour que
 * l'installateur et la CLI ne creent jamais deux dossiers differents.
 */
export function globalMemoryRoot(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.NOVAHIZ_GLOBAL_MEMORY?.trim();
  if (override && override.length > 0) return override;
  const openCode = env.OPENCODE_CONFIG_DIR?.trim();
  if (openCode && openCode.length > 0) return join(openCode, "memory");
  const xdg = env.XDG_CONFIG_HOME?.trim();
  const base = xdg && xdg.length > 0 ? join(xdg, "opencode") : join(homedir(), ".config", "opencode");
  return join(base, "memory");
}

export interface GlobalMemoryFile {
  name: string;
  lines: number;
  bytes: number;
}

export interface GlobalMemoryStatus {
  root: string;
  exists: boolean;
  files: GlobalMemoryFile[];
  indexLines: number;
  journalLines: number;
  journalNeedsRotation: boolean;
  archiveFiles: number;
}

function readLines(path: string): string[] {
  return readFileSync(path, "utf8").split(/\r?\n/);
}

function nonEmpty(lines: string[]): string[] {
  return lines.filter((line) => line.trim().length > 0);
}

/**
 * Cree le dossier et les fichiers graines. Idempotent : un fichier existant
 * n'est jamais ecrase, une memoire deja nourrie est preservee telle quelle.
 */
export function initGlobalMemory(root = globalMemoryRoot()): { created: string[]; existing: string[] } {
  const created: string[] = [];
  const existing: string[] = [];
  mkdirSync(root, { recursive: true });
  for (const [name, seed] of Object.entries(SEEDS)) {
    const path = join(root, name);
    if (existsSync(path)) {
      existing.push(name);
      continue;
    }
    writeFileSync(path, seed, "utf8");
    created.push(name);
  }
  const indexPath = join(root, GLOBAL_MEMORY_INDEX);
  if (!existsSync(indexPath)) {
    writeFileSync(indexPath, buildIndex(root), "utf8");
    created.push(GLOBAL_MEMORY_INDEX);
  } else {
    existing.push(GLOBAL_MEMORY_INDEX);
  }
  return { created, existing };
}

/** Corps d'un fichier sans son frontmatter H1 ni ses lignes de commentaire. */
function bodyLines(path: string, limit: number): string[] {
  if (!existsSync(path)) return [];
  const lines = readLines(path);
  const picked: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#") || trimmed.startsWith(">") || trimmed.startsWith("---")) continue;
    if (trimmed.length === 0) continue;
    picked.push(trimmed);
    if (picked.length >= limit) break;
  }
  return picked;
}

function journalEntries(path: string, limit: number): string[] {
  if (!existsSync(path)) return [];
  const entries = nonEmpty(readLines(path)).filter((line) => !line.startsWith("#") && !line.startsWith(">"));
  return entries.slice(-limit);
}

/**
 * Construit le sommaire injecte. Deterministe : meme contenu en entree, meme
 * index en sortie. Plafonne a INDEX_MAX_LINES pour garder le cout en tokens
 * constant quelle que soit la taille reelle des fichiers.
 */
export function buildIndex(root = globalMemoryRoot()): string {
  const out: string[] = [];
  out.push("# Global memory index");
  out.push("");
  out.push("<!-- Generated by `novahiz memory global index`. Do not edit by hand. -->");
  out.push(`Root: ${root}`);
  out.push("");
  out.push("This is a summary. Read the named file for the full text before relying on it.");
  out.push("");

  for (const name of GLOBAL_MEMORY_FILES) {
    const path = join(root, name);
    if (!existsSync(path)) continue;
    const title = name.replace(/\.md$/, "");
    const lines = name === "journal.md" ? journalEntries(path, INDEX_JOURNAL_ENTRIES) : bodyLines(path, INDEX_BODY_LINES);
    if (lines.length === 0) continue;
    out.push(`## ${title}`);
    out.push("");
    for (const line of lines) {
      // Une entree de journal ou une puce existante porte deja son marqueur :
      // ajouter un tiret en double rend la lecture plus difficile, pas plus claire.
      const bullet = line.startsWith("- ") || line.startsWith("|") ? "" : "- ";
      out.push(`${bullet}${line}`);
    }
    out.push("");
  }

  if (out.length <= 4) {
    out.push("_Empty. Run `novahiz memory global init` to seed it._");
    out.push("");
  }

  while (out.length > INDEX_MAX_LINES) {
    // On retire du milieu : l'en-tete et le dernier bloc restent lisibles.
    out.splice(Math.floor(out.length / 2), 1);
  }
  return `${out.join("\n").replace(/\s+$/, "")}\n`;
}

/** Reecrit index.md apres une modification. Retourne le nombre de lignes. */
export function rebuildIndex(root = globalMemoryRoot()): number {
  const content = buildIndex(root);
  writeFileSync(join(root, GLOBAL_MEMORY_INDEX), content, "utf8");
  return content.split(/\r?\n/).length;
}

export type MemorySection = "profile" | "preferences" | "projects" | "journal";

/**
 * Ajoute une entree horodatee dans une section, puis regenere l'index.
 * L'ecriture est append-only : rien n'est reecrit, rien n'est perdu.
 *
 * Le journal est plat par contrat : `rotateJournal` repere les entrees par leur
 * tiret de tete, donc une entree sur deux lignes serait decomptee comme une
 * entree plus une ligne orpheline. Les sauts de ligne y sont aplatis en
 * espaces ; les autres sections acceptent le multi-ligne.
 */
export function appendEntry(
  section: MemorySection,
  text: string,
  root = globalMemoryRoot(),
  now: Date = new Date(),
): { path: string; indexLines: number } {
  const flat = section === "journal" ? text.replace(/\s*\r?\n\s*/g, " ").trim() : text.trim();
  if (flat.length === 0) throw new Error("empty entry");
  initGlobalMemory(root);
  const name = section === "journal" ? "journal.md" : `${section}.md`;
  const path = join(root, name);
  if (section === "journal") {
    const stamp = now.toISOString();
    appendFileSync(path, `- ${stamp} ${flat}\n`, "utf8");
  } else {
    appendFileSync(path, `\n${text.trim()}\n`, "utf8");
  }
  return { path, indexLines: rebuildIndex(root) };
}

/** Lignes reelles, saut de ligne final non compte (sinon chaque fichier a +1). */
function lineCount(path: string): number {
  if (!existsSync(path)) return 0;
  const lines = readLines(path);
  return lines.at(-1)?.trim() === "" ? lines.length - 1 : lines.length;
}

export function globalMemoryStatus(root = globalMemoryRoot()): GlobalMemoryStatus {
  const files: GlobalMemoryFile[] = [];
  if (existsSync(root)) {
    for (const name of readdirSync(root).sort()) {
      if (!name.endsWith(".md")) continue;
      const path = join(root, name);
      const content = readFileSync(path, "utf8");
      const lines = content.split(/\r?\n/);
      files.push({
        name,
        lines: lines.at(-1)?.trim() === "" ? lines.length - 1 : lines.length,
        bytes: Buffer.byteLength(content, "utf8"),
      });
    }
  }
  const archiveDir = join(root, "journal-archive");
  const archiveFiles = existsSync(archiveDir) ? readdirSync(archiveDir).filter((n) => n.endsWith(".md")).length : 0;
  const journalLines = lineCount(join(root, "journal.md"));
  return {
    root,
    exists: existsSync(root),
    files,
    indexLines: lineCount(join(root, GLOBAL_MEMORY_INDEX)),
    journalLines,
    journalNeedsRotation: journalLines > JOURNAL_CAP,
    archiveFiles,
  };
}

export interface RotationResult {
  movedLines: number;
  remaining: number;
  archivePath: string | null;
  rotated: boolean;
}

/**
 * Depassement du plafond de journal.md vers un fichier horodate d'archive.
 * Sans archive, rien n'est supprime : la rotation est un deplacement, pas une
 * perte. Les entrees restent trouvees par memory_search.
 */
export function rotateJournal(root = globalMemoryRoot(), now: Date = new Date()): RotationResult {
  const path = join(root, "journal.md");
  if (!existsSync(path)) return { movedLines: 0, remaining: 0, archivePath: null, rotated: false };
  const lines = readLines(path);
  // Le saut de ligne final produit un element vide en tete de tableau : le retirer
  // avant la coupe rend le decompte exact (JOURNAL_CAP lignes restantes).
  const all = lines.at(-1)?.trim() === "" ? lines.slice(0, -1) : lines;
  // L'en-tête (titre, bandeau) ne tourne pas : sans lui, le journal reconstruit
  // perd sa legende des la premiere rotation et l'archive devient sa seule copie.
  const firstEntry = all.findIndex((line) => line.startsWith("- "));
  if (firstEntry < 0) return { movedLines: 0, remaining: all.length, archivePath: null, rotated: false };
  const headerLines = all.slice(0, firstEntry);
  const entries = all.slice(firstEntry);
  if (entries.length <= JOURNAL_CAP) {
    return { movedLines: 0, remaining: entries.length, archivePath: null, rotated: false };
  }
  const keep = entries.slice(-JOURNAL_CAP);
  const moved = entries.slice(0, entries.length - JOURNAL_CAP);
  const archiveDir = join(root, "journal-archive");
  mkdirSync(archiveDir, { recursive: true });
  const stamp = now.toISOString().slice(0, 10);
  let archivePath = join(archiveDir, `journal-${stamp}.md`);
  let suffix = 1;
  while (existsSync(archivePath)) {
    archivePath = join(archiveDir, `journal-${stamp}-${suffix}.md`);
    suffix += 1;
  }
  const banner = `# Journal archive ${stamp}\n\n> Moved from journal.md by \`novahiz memory global rotate\`.\n\n`;
  writeFileSync(archivePath, `${banner}${moved.join("\n")}\n`, "utf8");
  // L'en-tête d'origine est remis en tête : le journal reconstruit reste lisible.
  writeFileSync(path, `${[...headerLines, ...keep].join("\n")}\n`, "utf8");
  rebuildIndex(root);
  return { movedLines: moved.length, remaining: keep.length, archivePath, rotated: true };
}
