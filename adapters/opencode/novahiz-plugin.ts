import type { Cleanup, Context, Plugin } from "@opencode/plugin/promise/plugin";
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Inlined from src/prompt-rewriter.ts — the installed plugin lives in
// ~/.config/opencode/plugins/ and cannot resolve ../../src/*.
type RewriteResult = { original: string; rewritten: string; sourceLanguage: string; wasRewritten: boolean };

function fold(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function rx(words: string, flags: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, flags);
}

function marker(words: string): RegExp {
  return rx(words, "iu");
}

function word(words: string): RegExp {
  return rx(words, "giu");
}

const DETECT_MIN_SCORE = 3;
const LANG_ORDER = ["fr", "es", "de", "pt"];

const LANG_PATTERNS: Record<string, Array<[RegExp, number]>> = {
  fr: [
    [marker("corriger|corrige"), 3], [marker("ajouter|ajoute|ajoutez"), 3],
    [marker("supprimer|supprime|supprimez"), 3], [marker("creer|creez|creation"), 3],
    [marker("developper|developpe"), 3], [marker("implementer|implemente"), 3],
    [marker("refactoriser|refactorise"), 3], [marker("configurer"), 3],
    [marker("installer"), 3], [marker("ameliorer|amelioration"), 3],
    [marker("optimiser"), 3], [marker("verifier|verifie"), 3],
    [marker("expliquer|explique"), 3], [marker("pourquoi"), 3],
    [marker("comment faire"), 3],
    [marker("dans"), 2], [marker("avec"), 2], [marker("pour"), 2], [marker("vous"), 2],
    [marker("nous"), 2], [marker("votre|notre"), 2], [marker("fonction|fonctions"), 2],
    [marker("classe|classes"), 2], [marker("fichier|fichiers"), 2],
    [marker("probleme|problemes"), 2], [marker("erreur|erreurs"), 2],
    [marker("serveur"), 2], [marker("donnees"), 2], [marker("utilisateur|utilisateurs"), 2],
    [marker("ecran"), 2], [marker("bouton"), 2], [marker("formulaire"), 2],
    [marker("securite"), 2], [marker("reseau"), 2], [marker("requete"), 2],
    [marker("besoin"), 2], [marker("faites|fait"), 2],
    [marker("le"), 1], [marker("la"), 1], [marker("les"), 1], [marker("des"), 1],
    [marker("du"), 1], [marker("de"), 1], [marker("un"), 1], [marker("une"), 1],
    [marker("est"), 1], [marker("ne"), 1], [marker("pas"), 1],
  ],
  es: [
    [marker("hacer"), 3], [marker("crear|cree"), 3], [marker("anadir"), 3],
    [marker("borrar"), 3], [marker("arreglar"), 3], [marker("corregir"), 3],
    [marker("explicar"), 3], [marker("necesito"), 3], [marker("quiero"), 3],
    [marker("tengo"), 3], [marker("base de datos"), 3], [marker("inicio de sesion"), 3],
    [marker("para"), 2], [marker("con"), 2], [marker("pero"), 2], [marker("muy"), 2],
    [marker("tambien"), 2], [marker("pagina|paginas"), 2], [marker("servidor"), 2],
    [marker("usuario|usuarios"), 2], [marker("archivo|archivos"), 2], [marker("codigo"), 2],
    [marker("pantalla"), 2], [marker("mensaje"), 2], [marker("conexion"), 2],
    [marker("datos"), 2], [marker("diseno"), 2], [marker("aplicacion"), 2],
    [marker("de"), 1], [marker("la"), 1], [marker("el"), 1], [marker("los"), 1],
    [marker("las"), 1], [marker("un"), 1], [marker("una"), 1], [marker("es"), 1],
    [marker("en"), 1], [marker("por"), 1], [marker("que"), 1], [marker("se"), 1],
    [marker("al"), 1], [marker("lo"), 1],
  ],
  de: [
    [marker("bitte"), 3], [marker("machen"), 3], [marker("erstellen|erstelle"), 3],
    [marker("hinzufugen"), 3], [marker("loschen"), 3], [marker("beheben|behebt"), 3],
    [marker("debuggen"), 3], [marker("testen"), 3], [marker("erklaren|erklare"), 3],
    [marker("warum"), 3], [marker("nicht"), 3], [marker("muss"), 3], [marker("soll"), 3],
    [marker("funktion|funktionen"), 2], [marker("klasse"), 2], [marker("datei|dateien"), 2],
    [marker("fehler"), 2], [marker("seite|seiten"), 2], [marker("datenbank"), 2],
    [marker("anwendung|anwendungen"), 2], [marker("benutzer"), 2], [marker("anmelden"), 2],
    [marker("einloggen"), 2], [marker("variablen"), 2], [marker("speichern"), 2],
    [marker("anzeigen"), 2], [marker("verbessern"), 2], [marker("optimieren"), 2],
    [marker("implementieren"), 2], [marker("schreiben"), 2], [marker("suchen"), 2],
    [marker("starten"), 2],
    [marker("der"), 1], [marker("die"), 1], [marker("das"), 1], [marker("den"), 1],
    [marker("dem"), 1], [marker("ein"), 1], [marker("eine"), 1], [marker("ist"), 1],
    [marker("mit"), 1], [marker("fur"), 1], [marker("und"), 1], [marker("auf"), 1],
    [marker("zu"), 1],
  ],
  pt: [
    [marker("criar|crie"), 3], [marker("fazer"), 3], [marker("adicionar"), 3],
    [marker("corrigir"), 3], [marker("preciso"), 3], [marker("quero"), 3],
    [marker("banco de dados"), 3],
    [marker("pagina|paginas"), 2], [marker("usuario|usuarios"), 2],
    [marker("arquivo|arquivos"), 2], [marker("codigo"), 2], [marker("mensagem"), 2],
    [marker("tela"), 2], [marker("configurar"), 2], [marker("instalar"), 2],
    [marker("melhorar"), 2], [marker("conectar"), 2], [marker("senha"), 2],
    [marker("rede"), 2], [marker("funcao"), 2], [marker("nao"), 2], [marker("tambem"), 2],
    [marker("uma"), 1], [marker("um"), 1], [marker("para"), 1], [marker("com"), 1],
    [marker("que"), 1], [marker("na"), 1], [marker("os"), 1], [marker("as"), 1],
    [marker("ao"), 1], [marker("mais"), 1],
  ],
};

function detectLanguage(prompt: string): string {
  if (/[\u0600-\u06FF]/.test(prompt)) return "ar";
  const folded = fold(prompt);
  let bestLang = "en";
  let bestScore = 0;
  let bestStrong = false;
  for (const lang of LANG_ORDER) {
    let score = 0;
    let strong = false;
    for (const [pattern, weight] of LANG_PATTERNS[lang]) {
      if (pattern.test(folded)) {
        score += weight;
        if (weight >= 3) strong = true;
      }
    }
    if (score < DETECT_MIN_SCORE) continue;
    const wins =
      bestScore === 0 ? true : strong !== bestStrong ? strong : score > bestScore;
    if (wins) {
      bestLang = lang;
      bestScore = score;
      bestStrong = strong;
    }
  }
  return bestLang;
}

const AR_EN: Array<[RegExp, string]> = [
  [/اصلاح|اصلح/g, "fix"], [/انشاء|اصنع/g, "create"], [/اضافة|اضف/g, "add"],
  [/حذف|احذف/g, "remove"], [/تعديل|عدّل/g, "modify"], [/هاكود|اكتشف/g, "debug"],
  [/اختبار|اختبر/g, "test"], [/ترحيل|هجر/g, "migrate"], [/اضبط|ضبط/g, "configure"],
  [/تحسين|حسّن/g, "optimize"], [/تبسيط|بسّط/g, "simplify"], [/تنظيف|نظّف/g, "clean up"],
  [/تنفيذ|طبّق/g, "implement"], [/استخدام|استخدم/g, "use"], [/استبدال|بدّل/g, "replace"],
  [/كتابة|اكتب/g, "write"], [/قراءة|اقرأ/g, "read"], [/حفظ|احفظ/g, "save"],
  [/عرض|اعرض/g, "display"], [/اخفاء|اخفي/g, "hide"], [/تفعيل|فعّل/g, "enable"],
  [/تعطيل|عطّل/g, "disable"], [/دالة/g, "function"], [/فئة/g, "class"],
  [/طريقة/g, "method"], [/متغير/g, "variable"], [/ملف/g, "file"], [/شفرة/g, "code"],
  [/مشكلة/g, "issue"], [/حل/g, "solution"], [/كيف/g, "how to"], [/لماذا/g, "why"],
  [/أي/g, "which"], [/افعل/g, "do"], [/في/g, "in"], [/من/g, "from"], [/على/g, "on"],
  [/صفحة/g, "page"], [/هبوط/g, "landing"], [/متجاوبة/g, "responsive"],
  [/تصميم/g, "design"], [/واجهة/g, "interface"], [/زر/g, "button"], [/قائمة/g, "menu"],
  [/شريط/g, "bar"], [/نافذة/g, "window"], [/شكل/g, "form"],
  [/الخادم|السيرفر/g, "server"], [/قاعدة البيانات/g, "database"],
  [/صفحة الهبوط/g, "landing page"], [/المصادقة/g, "auth"],
  [/تسجيل الدخول/g, "login"], [/خطأ/g, "bug"], [/اداء/g, "performance"], [/امان/g, "security"],
];

const FR_EN: Array<[RegExp, string]> = [
  [word("base de donnees|base de données"), "database"],
  [word("page d'accueil|page daccueil|page d accueil"), "homepage"],
  [word("mot de passe"), "password"],
  [word("site web"), "website"],
  [word("mise a jour|mise à jour"), "update"],
  [word("tableau de bord"), "dashboard"],
  [word("code source"), "source code"],
  [word("en temps reel|en temps réel"), "realtime"],
  [word("formulaire de contact"), "contact form"],
  [word("point d'entree|point d entree|point d'entrée"), "entry point"],
  [word("se deconnecter|se déconnecter"), "logout"],
  [word("se connecter"), "login"],
  [word("corriger|corrige"), "fix"], [word("ajouter|ajoute|ajoutez"), "add"],
  [word("supprimer|supprime|supprimez|effacer|enlever"), "remove"],
  [word("creer|créer|creez|créez"), "create"], [word("developper|développer"), "develop"],
  [word("implementer|implémenter"), "implement"], [word("refactoriser|refactorer"), "refactor"],
  [word("configurer"), "configure"], [word("installer"), "install"], [word("migrer"), "migrate"],
  [word("ameliorer|améliorer"), "improve"], [word("amelioration|amélioration"), "improvement"],
  [word("optimiser"), "optimize"], [word("verifier|vérifier|verifie"), "verify"],
  [word("expliquer|explique"), "explain"], [word("afficher|affiche|montrer|montre"), "display"],
  [word("masquer|cacher"), "hide"], [word("activer"), "enable"],
  [word("desactiver|désactiver"), "disable"], [word("ecrire|écrire"), "write"],
  [word("sauvegarder|enregistrer"), "save"], [word("utiliser|utilise"), "use"],
  [word("remplacer"), "replace"], [word("simplifier"), "simplify"],
  [word("nettoyer"), "clean up"], [word("tester|teste|testez"), "test"],
  [word("deboguer|déboguer"), "debug"], [word("compiler"), "compile"],
  [word("deployer|déployer"), "deploy"], [word("rechercher|chercher"), "search"],
  [word("telecharger|télécharger"), "download"], [word("envoyer"), "send"],
  [word("ouvrir"), "open"], [word("fermer"), "close"],
  [word("fonction|fonctions"), "function"], [word("classe|classes"), "class"],
  [word("methode|méthode"), "method"], [word("fichier|fichiers"), "file"],
  [word("probleme|problème|problemes"), "issue"], [word("erreur|erreurs"), "error"],
  [word("serveur|serveurs"), "server"], [word("donnees|données"), "data"],
  [word("ecran|écran"), "screen"], [word("bouton|boutons"), "button"],
  [word("formulaire|formulaires"), "form"], [word("champ|champs"), "field"],
  [word("lien|liens"), "link"], [word("modele|modèle"), "model"],
  [word("schema|schéma"), "schema"], [word("reseau|réseau"), "network"],
  [word("securite|sécurité"), "security"], [word("utilisateur|utilisateurs"), "user"],
  [word("requete|requête"), "request"], [word("reponse|réponse"), "response"],
  [word("performances"), "performance"], [word("tableau"), "table"],
  [word("liste"), "list"], [word("boucle"), "loop"], [word("authentification"), "auth"],
  [word("inscription"), "register"], [word("connexion"), "login"],
  [word("dans"), "in"], [word("avec"), "with"], [word("pour"), "for"], [word("sur"), "on"],
  [word("sans"), "without"], [word("aussi"), "also"], [word("mais"), "but"],
  [word("pas"), "not"], [word("plus"), "more"], [word("tres|très"), "very"],
  [word("comment"), "how to"], [word("pourquoi"), "why"], [word("besoin"), "need"],
];

function translateTerms(prompt: string, lang: string): string {
  const map = lang === "ar" ? AR_EN : lang === "fr" ? FR_EN : null;
  if (!map) return prompt;
  let result = prompt;
  for (const [pattern, replacement] of map) result = result.replace(pattern, replacement);
  return result;
}

function optimizeEnglish(prompt: string): string {
  return prompt.trim()
    .replace(/^I\s+want\s+to\s+/i, "").replace(/^I\s+need\s+to\s+/i, "")
    .replace(/^Can\s+you\s+/i, "").replace(/^Could\s+you\s+/i, "").replace(/^Please\s+/i, "")
    .replace(/^I\s+would\s+like\s+to\s+/i, "").replace(/^It\s+would\s+be\s+great\s+if\s+you\s+could\s+/i, "")
    .replace(/[.!?]+$/, "").trim();
}

function rewritePrompt(prompt: string): RewriteResult {
  const sourceLanguage = detectLanguage(prompt);
  const rewritten = optimizeEnglish(translateTerms(prompt, sourceLanguage));
  return { original: prompt, rewritten, sourceLanguage, wasRewritten: rewritten !== prompt };
}

// Inlined from src/autodocs.ts — same reason as prompt-rewriter: relative
// imports to ../../src break once the plugin is copied into opencode's plugins/.
const NOVAHIZ_DIR = ".novahiz";
const STATE_NAME = "state.json";
const CONFIG_NAME = "config.json";

type AutoDocsState = {
  dirty: boolean;
  pending: string[];
  lastSync: string | null;
  sessions: number;
};

const EMPTY_STATE: AutoDocsState = { dirty: false, pending: [], lastSync: null, sessions: 0 };
const MAJOR_DIRS = /^(src|lib|app|routes|pages|api|server|internal|pkg|cmd)\//;
const MAJOR_FILES = new Set([
  "package.json",
  "pyproject.toml",
  "Cargo.toml",
  "go.mod",
  "composer.json",
  "Gemfile"
]);
const MAJOR_EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".rs",
  ".go",
  ".php",
  ".rb",
  ".java",
  ".kt",
  ".swift",
  ".dart",
  ".sql"
]);
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "project-memory",
  "novahiz-docs",
  ".novahiz",
  "dist",
  "build",
  "coverage",
  ".next"
]);

function projectDir(cwd: string): string {
  return join(cwd, NOVAHIZ_DIR);
}

function configPath(cwd: string): string {
  return join(projectDir(cwd), CONFIG_NAME);
}

function statePath(cwd: string): string {
  return join(projectDir(cwd), STATE_NAME);
}

function ensureNovahizDir(path: string): void {
  if (!existsSync(path)) mkdirSync(path, { recursive: true });
}

function autoDocsEnabled(cwd: string): boolean {
  const escape = (process.env.NOVAHIZ_AUTODOCS ?? "").toLowerCase();
  if (["off", "0", "false", "no", "disabled"].includes(escape)) return false;
  try {
    const parsed = JSON.parse(readFileSync(configPath(cwd), "utf8")) as { autoDocs?: unknown };
    return parsed !== null && typeof parsed === "object" && parsed.autoDocs === true;
  } catch {
    return false;
  }
}

function readState(cwd: string): AutoDocsState {
  try {
    const parsed = JSON.parse(readFileSync(statePath(cwd), "utf8")) as Partial<AutoDocsState>;
    if (!parsed || typeof parsed !== "object") return { ...EMPTY_STATE };
    return {
      dirty: parsed.dirty === true,
      pending: Array.isArray(parsed.pending)
        ? parsed.pending.filter((entry): entry is string => typeof entry === "string").slice(0, 64)
        : [],
      lastSync: typeof parsed.lastSync === "string" ? parsed.lastSync : null,
      sessions: typeof parsed.sessions === "number" && Number.isFinite(parsed.sessions) ? parsed.sessions : 0
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

function writeState(cwd: string, state: AutoDocsState): void {
  ensureNovahizDir(projectDir(cwd));
  // Audit 2026-09-25 (TOCTOU): temp file + rename — a crash mid-write can no
  // longer truncate the state another reader is consuming.
  const target = statePath(cwd);
  const tmp = `${target}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  renameSync(tmp, target);
}

function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

function isMajorPath(filePath: string): boolean {
  const path = normalizePath(filePath);
  const parts = path.split("/");
  if (parts.some((part) => SKIP_DIRS.has(part))) return false;
  const base = parts[parts.length - 1] ?? "";
  if (MAJOR_FILES.has(base)) return true;
  const dot = base.lastIndexOf(".");
  const ext = dot >= 0 ? base.slice(dot).toLowerCase() : "";
  if (MAJOR_EXT.has(ext)) return true;
  return MAJOR_DIRS.test(path);
}

function markDirty(cwd: string, filePath: string): AutoDocsState {
  const path = normalizePath(filePath);
  const state = readState(cwd);
  const pending = state.pending.includes(path) ? state.pending : [...state.pending, path].slice(-64);
  const next: AutoDocsState = {
    ...state,
    dirty: true,
    pending,
    sessions: state.sessions + 1
  };
  writeState(cwd, next);
  return next;
}

function ensureProjectMemory(cwd: string): boolean {
  try {
    const root = join(cwd, "project-memory");
    const slots = join(root, "slots");
    const index = join(root, "index.json");
    if (!existsSync(root)) mkdirSync(root, { recursive: true });
    if (!existsSync(slots)) mkdirSync(slots, { recursive: true });
    if (!existsSync(index)) {
      const empty = { version: 1, updated: new Date().toISOString(), slots: [] };
      writeFileSync(index, `${JSON.stringify(empty, null, 2)}\n`, "utf8");
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const HOME =
  process.env.NOVAHIZ_HOME && process.env.NOVAHIZ_HOME.length > 0
    ? process.env.NOVAHIZ_HOME
    : join(homedir(), ".config", "novahiz");
// Les points d'entree compiles sont les seuls portables : ils tournent sur
// tous les builds Node, y compris ceux sans support TypeScript (meme raison
// que bin/novahiz.mjs, qui prefere dist/cli.js). La source TS reste le repli
// d'un checkout jamais compile.
export function portableEntry(dist: string, source: string): string {
  return existsSync(dist) ? dist : source;
}

const CLI = portableEntry(join(HOME, "dist", "cli.js"), join(HOME, "src", "cli.ts"));
const MCP = join(HOME, "mcp", "novahiz-tools", "index.mjs");
const NODE =
  process.env.NOVAHIZ_NODE && process.env.NOVAHIZ_NODE.length > 0 ? process.env.NOVAHIZ_NODE : "node";
// MCP demand (2026-12-22): the config that carries `mcp.<server>.enabled` is the
// harness config (global ~/.config/opencode/opencode.json(c)). The plugin
// toggles servers there through the tools server, so the same lock and hold
// ledger guard every session of every project.
const HARNESS_CONFIG_DIR =
  process.env.XDG_CONFIG_HOME && process.env.XDG_CONFIG_HOME.length > 0
    ? join(process.env.XDG_CONFIG_HOME, "opencode")
    : join(homedir(), ".config", "opencode");

// Auto-compaction: the pure core lives in src/compaction.ts and ships compiled
// in dist/. The installed plugin cannot resolve ../../src, so it loads the home
// copy at setup; when an older home lacks it, compaction stays off and nothing
// else changes.
type CompactionModule = typeof import("../../src/compaction.ts");

async function loadCompaction(): Promise<CompactionModule | null> {
  // Same rule as the MCP main modules: the TypeScript source is the truth when
  // the runtime can read it, and the compiled copy is the fallback for a Node
  // build without type stripping. Preferring dist unconditionally served a
  // stale compiled core after a source-only update.
  const candidates =
    process.features.typescript !== false
      ? [join(HOME, "src", "compaction.ts"), join(HOME, "dist", "compaction.js")]
      : [join(HOME, "dist", "compaction.js"), join(HOME, "src", "compaction.ts")];
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      return (await import(pathToFileURL(candidate).href)) as CompactionModule;
    } catch {
      // A Node build without TypeScript support refuses the .ts source: try
      // the compiled entry next (the same rule as portableEntry).
    }
  }
  return null;
}

type UsageTokens = {
  input?: number;
  output?: number;
  reasoning?: number;
  cache?: { read?: number; write?: number };
};

// Per-session compaction state: last usage seen, resolved context limit,
// whether the next threshold crossing may trigger, and the in-flight guard.
const usageBySession = new Map<string, UsageTokens>();
const contextLimitBySession = new Map<string, number | null>();
const compactionArmedBySession = new Map<string, boolean>();
const compactionInFlight = new Set<string>();
// Auto-resume after auto-compaction: the trigger marks the session, the
// compaction hook consumes it and queues one resume prompt, and a real user
// prompt resets the per-task budget.
const autoResumePending = new Set<string>();
const resumeAttemptsBySession = new Map<string, number>();
// Boundary-aware timing: whether the step that just ended stopped on a
// boundary (`finish` anything but a pending tool call). A compaction between
// `at` and `mustAt` waits for that boundary; at `mustAt` the ceiling wins.
const boundaryBySession = new Map<string, boolean>();
// The reason of the last trigger requested by the plugin, so the handover
// records the real cause (threshold, ceiling) instead of a fixed sentence.
const compactReasonBySession = new Map<string, string>();
// The resume block currently appended to the enforcement block. It must be
// seen by exactly one model request: replaced before a new compaction appends
// another, and dropped when the next step ends.
const resumeBlockBySession = new Map<string, string>();
// Kept in sync with RESUME_MARKER in src/compaction.ts.
const RESUME_MARKER = "[Novahiz resume]";

/**
 * Update notice, read from the local cache only.
 *
 * A session start must never wait on a network round trip, so the injection
 * reads a file the CLI already wrote. Refreshing that file is a detached child
 * process, at most once per half day, and a failure stays silent: an offline
 * machine must behave exactly like an up-to-date one.
 */
const UPDATE_CACHE = join(homedir(), ".novahiz", "update-check.json");
const UPDATE_TTL_MS = 12 * 60 * 60 * 1000;
const UPDATE_STALE_MS = 30 * 24 * 60 * 60 * 1000;
let updateRefreshStarted = false;

function versionIsNewer(candidate: string, reference: string): boolean {
  const parse = (value: string) => value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const left = parse(candidate);
  const right = parse(reference);
  for (let index = 0; index < 3; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

function readUpdateNotice(): string | null {
  try {
    const raw = JSON.parse(readFileSync(UPDATE_CACHE, "utf8")) as {
      checkedAt?: number;
      installed?: string;
      latest?: string | null;
    };
    if (typeof raw.checkedAt !== "number" || typeof raw.installed !== "string" || !raw.latest) return null;
    if (Date.now() - raw.checkedAt > UPDATE_STALE_MS) return null;
    if (!versionIsNewer(raw.latest, raw.installed)) return null;
    return `[Novahiz update] Novahiz ${raw.installed} -> ${raw.latest} disponible. Commande de mise a jour: \`novahiz upgrade --apply\`. Propose-la a l'utilisateur, ne la lance pas sans son accord.`;
  } catch {
    return null;
  }
}

function maybeRefreshUpdateCache(): void {
  if (updateRefreshStarted) return;
  updateRefreshStarted = true;
  try {
    const raw = JSON.parse(readFileSync(UPDATE_CACHE, "utf8")) as { checkedAt?: number };
    if (typeof raw.checkedAt === "number" && Date.now() - raw.checkedAt < UPDATE_TTL_MS) return;
  } catch {
    /* no cache yet: create it */
  }
  try {
    const child = spawn(NODE, [CLI, "update-check", "--json"], {
      stdio: "ignore",
      windowsHide: true,
      detached: true,
    });
    child.unref();
  } catch {
    /* a missed refresh is not a failure */
  }
}

/**
 * Which event types this harness really emits.
 *
 * A hook that never fires leaves a question with two answers: wrong event name,
 * or wrong payload. Writing one line per distinct type turns that into a fact
 * the next session can read, instead of a guess that costs another restart.
 */
const seenEventTypes = new Set<string>();

/**
 * Where the end-of-session trace belongs.
 *
 * Measured 2026-10-29: the trace was spawned with `process.cwd()`, which for
 * the plugin is where opencode was started — the user home — so a line landed
 * in `<home>\.novahiz\session-end.jsonl` instead of the project. The
 * research on the V2 schema (packages/schema/src/session-event.ts) says
 * `session.execution.succeeded` carries only `sessionID` in `data`; the
 * directory appears on `session.created` as `data.location.directory`, and some
 * envelopes carry `location.directory` beside `data`.
 *
 * So: envelope location, then the directory remembered from this session's
 * `session.created`, then the context directory. Never a guess: with none of
 * them the trace is skipped rather than written into a directory that is not a
 * project.
 */
const sessionDirs = new Map<string, string>();

function traceDirectory(input: {
  eventDirectory?: unknown;
  remembered?: string;
  contextDirectory?: unknown;
}): string | null {
  for (const candidate of [input.eventDirectory, input.remembered, input.contextDirectory]) {
    if (typeof candidate === "string" && candidate.length > 0) return candidate;
  }
  return null;
}


function recordEventType(event: { type?: unknown; [key: string]: unknown }): void {
  const type = typeof event?.type === "string" ? event.type : "(sans type)";
  if (seenEventTypes.has(type)) return;
  seenEventTypes.add(type);
  try {
    const dir = join(HOME, "logs");
    mkdirSync(dir, { recursive: true });
    appendFileSync(
      join(dir, "plugin-events.log"),
      `${new Date().toISOString()} ${type} keys=${Object.keys(event ?? {}).join(",")}\n`,
      "utf8"
    );
  } catch {
    // fail-open: instrumentation must never break the plugin
  }
}

type GateConfig = { enabled?: boolean; mode?: string; envEscape?: string; tools?: string[] };

// S-AUTO: forme brute du bloc memory.auto lue dans novahiz.config.json.
type MemoryAutoWriteConfig = {
  todoDone: boolean;
  review: boolean;
  taskEnd: boolean;
  compaction: boolean;
  spec: boolean;
};
type MemoryAutoReadConfig = {
  k: number;
  minScore: number;
  antiRepetition: boolean;
  postCompaction: boolean;
  // P3: plafond d'injection par session en tokens (~4 chars/token), heritage
  // sessions precedentes + resumes de pertinence compris. Defaut 1500.
  budgetTokens: number;
};
// V-AUTO: consultation automatique du vault second-memory (vault Obsidian
// officiel du systeme, cree a l'installation). every = cadence en occurrences
// de prompt (1 = chaque prompt, defaut 3 = "de temps en temps"), budgetTokens
// = plafond d'injection du bloc vault (~4 chars/token). Miroir de
// MemoryAutoVaultConfig dans src/spec.ts.
type MemoryAutoVaultConfig = {
  enabled: boolean;
  k: number;
  minScore: number;
  every: number;
  budgetTokens: number;
};
type MemoryAutoConfig = {
  enabled: boolean;
  write: MemoryAutoWriteConfig;
  read: MemoryAutoReadConfig;
  vault: MemoryAutoVaultConfig;
};
type NovahizConfig = { gate?: GateConfig; memory?: unknown };

/**
 * S-AUTO: resout le bloc memory.auto avec kill-switch d'environnement
 * NOVAHIZ_MEM_AUTO. Exporte tel quel pour les tests (pure function).
 *
 * - env NOVAHIZ_MEM_AUTO dans le vocabulaire off/0/false/no/disabled → null
 *   (meme vocabulaire que NOVAHIZ_GATE; la config ne peut pas le requalifier).
 * - memory.auto.enabled === false → null (desactivation explicite).
 * - sinon defauts full-on: T1-T5 tous actifs, lecture k=3 minScore=0.25
 *   anti-repetition + re-injection post-compaction + budget 1500 tokens —
 *   miroir de DEFAULT_CONFIG.memory.auto (src/spec.ts); le plugin installe
 *   ne peut pas resoudre ../../src/*, donc les defauts sont enonces ici aussi.
 * - toute valeur absente ou hors bornes retombe sur le defaut: une config
 *   corrompue ne desactive ni ne rend bruyant l'auto par accident.
 */
export function resolveMemoryAuto(raw: unknown, envValue: string | undefined): MemoryAutoConfig | null {
  if (["off", "0", "false", "no", "disabled"].includes(String(envValue ?? "").trim().toLowerCase())) return null;
  const memory = raw && typeof raw === "object" ? (raw as { auto?: unknown }).auto : undefined;
  const auto = memory && typeof memory === "object" ? (memory as Record<string, unknown>) : {};
  if (auto.enabled === false) return null;
  const writeRaw = auto.write && typeof auto.write === "object" ? (auto.write as Record<string, unknown>) : {};
  const readRaw = auto.read && typeof auto.read === "object" ? (auto.read as Record<string, unknown>) : {};
  const bool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
  const write: MemoryAutoWriteConfig = {
    todoDone: bool(writeRaw.todoDone, true),
    review: bool(writeRaw.review, true),
    taskEnd: bool(writeRaw.taskEnd, true),
    compaction: bool(writeRaw.compaction, true),
    spec: bool(writeRaw.spec, true)
  };
  const inRange = (value: unknown, min: number, max: number): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  const read: MemoryAutoReadConfig = {
    k: inRange(readRaw.k, 1, 20) ? Math.trunc(readRaw.k) : 3,
    minScore: inRange(readRaw.minScore, 0, 1) ? readRaw.minScore : 0.25,
    antiRepetition: bool(readRaw.antiRepetition, true),
    postCompaction: bool(readRaw.postCompaction, true),
    budgetTokens: inRange(readRaw.budgetTokens, 100, 4000) ? Math.trunc(readRaw.budgetTokens) : 1500
  };
  // V-AUTO: vault second-memory — defauts full-on aussi (actif partout par
  // defaut, comme write/read), kill-switch partage NOVAHIZ_MEM_AUTO + reset
  // local memory.auto.vault.enabled=false. Miroir de src/spec.ts.
  const vaultRaw = auto.vault && typeof auto.vault === "object" ? (auto.vault as Record<string, unknown>) : {};
  const vault: MemoryAutoVaultConfig = {
    enabled: bool(vaultRaw.enabled, true),
    k: inRange(vaultRaw.k, 1, 10) ? Math.trunc(vaultRaw.k) : 3,
    minScore: inRange(vaultRaw.minScore, 0, 1) ? vaultRaw.minScore : 0.25,
    every: inRange(vaultRaw.every, 1, 100) ? Math.trunc(vaultRaw.every) : 3,
    budgetTokens: inRange(vaultRaw.budgetTokens, 100, 2000) ? Math.trunc(vaultRaw.budgetTokens) : 600
  };
  return { enabled: true, write, read, vault };
}

function readConfig(): NovahizConfig {
  for (const name of ["novahiz.config.json", "novahiz.config.example.json"]) {
    try {
      return JSON.parse(readFileSync(join(HOME, name), "utf8")) as NovahizConfig;
    } catch {
      continue;
    }
  }
  return {};
}

const CONFIG = readConfig();
const GATE = CONFIG.gate ?? {};
// H1: envEscape is NOT configurable — a writable config must not be able to
// redirect the kill-switch to an unrelated variable (e.g. CI=false).
// Single escape hatch name after brand rename.
const ESCAPE = (process.env.NOVAHIZ_GATE ?? "").toLowerCase();
// P0-B: gate.enabled=false is no longer honored — a writable config must not
// silently disable enforcement (same rule as the CLI and the MCP tool).
// Only the env escape turns the gate off; gate.mode stays owned by the CLI.
const DISABLED = ["off", "0", "false", "no", "disabled"].includes(ESCAPE);
const GATE_TOOLS = new Set(
  (Array.isArray(GATE.tools) && GATE.tools.length > 0
    ? GATE.tools
    // MINEUR#8 + 0.3.6 hardening: every clepsydre tool that carries, creates,
    // or executes shell commands is gated — clepsydre_add_shell_task was a
    // bash-gate bypass, and clepsydre_add_task / clepsydre_add_http_task each
    // accept a `command` field. clepsydre_remove_task mutates persisted state
    // and clepsydre_run_task_now executes immediately.
    // Audit 2026-09-25 (P1): snap_restore rolls back arbitrary files and
    // clepsydre_enable_task re-arms a disabled task — both gated too.
    // Keep in sync with DEFAULT_CONFIG.gate.tools (src/spec.ts), install/lib.mjs,
    // novahiz.config.example.json, the live novahiz.config.json, and
    // docs/CONFIGURATION.md.
    : ["edit", "write", "patch", "apply_patch", "bash", "shell", "snap_restore", "clepsydre_add_task", "clepsydre_add_shell_task", "clepsydre_add_http_task", "clepsydre_add_prompt_task", "clepsydre_update_task", "clepsydre_remove_task", "clepsydre_run_task_now", "clepsydre_enable_task"]
  ).map((tool) => tool.toLowerCase())
);

// S-AUTO: memoire automatique lue une fois a l'import, comme le gate.
// null = auto coupee (kill-switch NOVAHIZ_MEM_AUTO ou memory.auto.enabled=false).
const MEMORY_AUTO = resolveMemoryAuto(CONFIG.memory, process.env.NOVAHIZ_MEM_AUTO);

type RunResult = { status: number; stdout: string; stderr: string; spawnError?: string };

// C1: timeout bounds a hung CLI without freezing OpenCode. Raised 10 s -> 30 s
// (audit 2026-09-25, MEDIUM): gate/CLI runs legitimately exceeded 10 s on
// 23-24/09 and the cap turned them into spurious fail-closed refusals.
// Audit 2026-09-25 (finding 5): the runner is now async — spawnSync held the
// whole event loop for up to RUN_TIMEOUT_MS (frozen UI, serialized hooks).
// C2: maxBuffer caps output; oversized output is treated as a gate failure,
// never as truncated-then-allowed.
const RUN_TIMEOUT_MS = 30_000;
const RUN_MAX_BUFFER = 1_048_576;
// Audit 2026-09-25 (P2): catalog MCP servers were registered without a timeout
// — cold starts (argus, clepsydre) then died at the harness default mid-connect.
// The plugin API takes the structured form, not a plain number (opencode config).
const MCP_TIMEOUT = { startup: 120_000, catalog: 120_000, execution: 120_000 } as const;

function spawnNode(argv: string[], input?: string): Promise<RunResult> {
  return new Promise((resolveRun) => {
    // C1: On Windows, SIGTERM is emulated via process.kill() which sends
    // TerminateProcess + exit code 1, causing the CLI to report status 1 instead
    // of being properly terminated. Use SIGKILL on Windows (unavoidable but at
    // least doesn't pretend graceful shutdown is possible).
    const isWin = process.platform === "win32";
    let settled = false;
    const finish = (value: RunResult): void => {
      if (settled) return;
      settled = true;
      resolveRun(value);
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(NODE, argv, {
        stdio: ["pipe", "pipe", "pipe"],
        // FIX fenetres console: sans ce cache, chaque lecture/ecriture/prompt
        // creait une console Windows visible puis la fermait (le service
        // OpenCode n'a pas de console a laquelle l'enfant pourrait s'attacher).
        windowsHide: true
      });
    } catch (error) {
      finish({ status: 1, stdout: "", stderr: "", spawnError: String(error) });
      return;
    }
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let overflow = false;
    const kill = (): void => {
      try {
        child.kill(isWin ? "SIGKILL" : "SIGTERM");
      } catch {
        // process already gone
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, RUN_TIMEOUT_MS);
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > RUN_MAX_BUFFER) {
        overflow = true;
        kill();
      }
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
      if (stderr.length > RUN_MAX_BUFFER) {
        overflow = true;
        kill();
      }
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      finish({ status: 1, stdout: "", stderr: "", spawnError: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (overflow) {
        finish({ status: 1, stdout, stderr, spawnError: "output exceeded the buffer cap" });
        return;
      }
      // Deterministic timeout flag replaces the old status/signal heuristic
      // (audit finding 11): the timer owns the decision, not the exit shape.
      if (timedOut) {
        finish({ status: 1, stdout: "", stderr: "Novahiz timed out" });
        return;
      }
      finish({ status: code ?? 1, stdout, stderr });
    });
    if (child.stdin) {
      child.stdin.on("error", () => {
        // reader gone before EOF — close() still fires
      });
      child.stdin.end(input ?? "");
    }
  });
}

async function run(args: string[], input?: string): Promise<RunResult> {
  return spawnNode([CLI, ...args], input);
}

// GATE-DAEMON client -----------------------------------------------------------------
// Measured 2026-10-14: one `run(["gate", ...])` cost 299.1 ms, of which only
// 0.74 ms is gate computation (loadSpec + evaluateGate) — ~99.6% was process
// startup, paid on every gated tool call. The daemon keeps one warm process and
// answers over newline-delimited JSON, cutting that to a pipe write.
//
// Fail-closed contract: every failure below is returned as `spawnError`, the
// exact shape spawnNode uses, so the caller's existing handling (deny with
// "gate unavailable") applies untouched. There is no path here that returns
// allow, and the daemon itself caches nothing — it re-runs commandGate, which
// re-reads rules.json/categories.json/the skill index from disk on each request.
const DAEMON = portableEntry(join(HOME, "dist", "gate-daemon.js"), join(HOME, "src", "gate-daemon.ts"));
// Mesure 2026-12-18 : un appel de gate normal répond en ~1,8 s (2220/1606/
// 1858 ms sur trois appels MCP). 10 s laisse plus de cinq fois la marge et
// divise par deux l'attente quand le démon est bloqué, avant le repli CLI.
const GATE_TIMEOUT_MS = 10_000;
// A daemon that emits garbage without a newline must not grow this buffer
// forever: past the cap, pending requests fail closed and the child is killed.
const GATE_MAX_BUFFER = 8 * 1024 * 1024;

type DaemonChild = ReturnType<typeof spawn>;
let gateChild: DaemonChild | null = null;
let gateBuffer = "";
let gateNextId = 1;
// Circuit breaker: a daemon that keeps failing is not respawned forever. After
// this many failures the one-shot CLI serves the rest of the session (the
// caller falls back on a spawnError), and one clean answer closes the circuit.
const DAEMON_MAX_FAILURES = 3;
let daemonFailures = 0;
const gatePending = new Map<number, { resolve: (result: RunResult) => void; timer: ReturnType<typeof setTimeout> }>();

function gateFail(reason: string): RunResult {
  return { status: 1, stdout: "", stderr: reason, spawnError: reason };
}

function releaseGatePending(reason: string): void {
  // Requests that die with the daemon are failures of the daemon, not of the
  // call: they feed the circuit breaker.
  if (gatePending.size > 0) daemonFailures += 1;
  for (const pending of gatePending.values()) {
    clearTimeout(pending.timer);
    pending.resolve(gateFail(reason));
  }
  gatePending.clear();
}

function ensureGateChild(): DaemonChild | null {
  if (daemonFailures >= DAEMON_MAX_FAILURES) return null;
  if (gateChild && gateChild.exitCode === null && gateChild.stdin) return gateChild;
  // A dead child must not leave requests hanging: fail them, then respawn.
  releaseGatePending("gate daemon exited before answering");
  gateBuffer = "";
  let child: DaemonChild;
  try {
    // Le flag n'existe que pour la source TS : le passer a un point d'entree
    // compile echouerait sur les builds Node que dist sert justement a couvrir.
    const daemonArgs = DAEMON.endsWith(".ts") ? ["--experimental-strip-types", DAEMON] : [DAEMON];
    child = spawn(NODE, daemonArgs, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  } catch (error) {
    gateChild = null;
    return null;
  }
  child.on("error", (error) => {
    releaseGatePending(`gate daemon error: ${String(error).slice(0, 200)}`);
  });
  child.on("exit", () => {
    if (gateChild === child) gateChild = null;
    releaseGatePending("gate daemon exited before answering");
  });
  if (child.stdin) {
    // A broken pipe is surfaced through the pending request, not as a crash.
    child.stdin.on("error", () => {});
  }
  if (child.stdout) {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      gateBuffer += chunk;
      let newline = gateBuffer.indexOf("\n");
      while (newline >= 0) {
        const line = gateBuffer.slice(0, newline);
        gateBuffer = gateBuffer.slice(newline + 1);
        if (line.trim().length > 0) {
          try {
            const message = JSON.parse(line) as { id?: unknown; status?: unknown; stdout?: unknown; stderr?: unknown };
            const id = typeof message.id === "number" ? message.id : -1;
            const pending = gatePending.get(id);
            if (pending) {
              gatePending.delete(id);
              clearTimeout(pending.timer);
              // A valid answer proves the daemon is healthy again.
              daemonFailures = 0;
              pending.resolve({
                status: typeof message.status === "number" ? message.status : 1,
                stdout: typeof message.stdout === "string" ? message.stdout : "",
                stderr: typeof message.stderr === "string" ? message.stderr : ""
              });
            }
          } catch {
            // Non-protocol line: ignore. A request that never gets a valid
            // answer times out below and is denied.
          }
        }
        newline = gateBuffer.indexOf("\n");
      }
      if (gateBuffer.length > GATE_MAX_BUFFER) {
        gateBuffer = "";
        releaseGatePending("gate daemon output exceeded the buffer cap");
        try {
          child.kill();
        } catch {
          /* already gone */
        }
        if (gateChild === child) gateChild = null;
      }
    });
  }
  gateChild = child;
  return child;
}

async function runGate(args: string[], input?: string): Promise<RunResult> {
  const child = ensureGateChild();
  if (!child || !child.stdin) return gateFail("gate daemon could not start");
  const id = gateNextId++;
  return new Promise<RunResult>((resolve) => {
    const timer = setTimeout(() => {
      gatePending.delete(id);
      daemonFailures += 1;
      // A wedged daemon must not answer a later request out of order.
      try {
        child.kill();
      } catch {
        /* already gone */
      }
      if (gateChild === child) gateChild = null;
      resolve(gateFail("gate daemon timed out"));
    }, GATE_TIMEOUT_MS);
    gatePending.set(id, { resolve, timer });
    try {
      child.stdin?.write(`${JSON.stringify({ id, argv: args, input: input ?? "" })}\n`);
    } catch (error) {
      gatePending.delete(id);
      clearTimeout(timer);
      resolve(gateFail(`gate daemon write failed: ${String(error).slice(0, 200)}`));
    }
  });
}

type McpCall = { ok: boolean; data: Record<string, unknown> | null; error: string | null };

// S-AUTO: tour unique vers le serveur MCP (mode --call). Le plugin installe
// ne peut pas importer src/*, donc memory_write / memory_search / novahiz_task
// passent par le meme handle() que le transport stdio: une seule source de
// verite pour la validation, la dedup, le routage et le lock.
async function callMcp(tool: string, args: Record<string, unknown>): Promise<McpCall> {
  let payload: string;
  try {
    payload = JSON.stringify(args);
  } catch (error) {
    return { ok: false, data: null, error: `serialize failed: ${String(error)}` };
  }
  const result = await spawnNode([MCP, "--call", tool], payload);
  if (result.spawnError) return { ok: false, data: null, error: result.spawnError };
  const stdout = result.stdout.trim();
  if (stdout.length === 0) return { ok: false, data: null, error: `empty response (exit ${result.status})` };
  // --call n'imprime qu'une ligne JSON; la derniere ligne non vide couvre
  // quand meme d'eventuelles traces d'en-tete d'un sous-processus.
  const line = stdout.split(/\r?\n/).filter((entry) => entry.trim().length > 0).pop() ?? "";
  let envelope: unknown;
  try {
    envelope = JSON.parse(line);
  } catch {
    return { ok: false, data: null, error: `invalid JSON response: ${line.slice(0, 160)}` };
  }
  const record = envelope as { result?: { content?: unknown; isError?: boolean }; error?: { message?: unknown } };
  if (record.error) return { ok: false, data: null, error: String(record.error.message ?? "mcp error") };
  const content = record.result?.content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .map((part) =>
              part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
                ? (part as { text: string }).text
                : ""
            )
            .join("\n")
        : "";
  if (record.result?.isError === true) return { ok: false, data: null, error: text.slice(0, 300) || "tool error" };
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ok: true, data: parsed as Record<string, unknown>, error: null };
    }
    return { ok: true, data: { value: parsed }, error: null };
  } catch {
    // Les resultats texte simples ("no active task") ne sont pas du JSON:
    // on les rend tels quels pour l'appelant.
    return { ok: true, data: { text }, error: null };
  }
}

// MCP demand (2026-12-22): a server costs its whole tool surface on every
// request, so the occasion-only ones (playwright, novahiz-studio, ...) stay
// disabled in the harness config until a prompt needs them. The plugin asks
// the deterministic demand (src/mcp-demand.ts, via the tools server) and
// enables what this task requires under the session's hold; the run ending
// releases the hold, and the server goes off again when no other session
// holds it. Refused or unreadable config never blocks the prompt.
const autoMcpBySession = new Map<string, Set<string>>();
const AUTO_MCP_TTL_MIN = 30;

async function autoMcpDemand(sessionID: string, promptText: string): Promise<string[]> {
  if (process.env.NOVAHIZ_MCP_AUTO === "off") return [];
  const lines: string[] = [];
  try {
    // usedServers is empty on purpose: the demand depends on the current
    // prompt only, so a server the new task no longer asks for is released.
    const demand = await callMcp("novahiz_mcp_demand", {
      prompt: promptText,
      projectRoot: HARNESS_CONFIG_DIR,
      usedServers: []
    });
    if (!demand.ok || !demand.data) return lines;
    const plan = (demand.data.plan ?? {}) as {
      enable?: string[];
      required?: { server: string; reasons?: string[] }[];
    };
    const required = Array.isArray(plan.required) ? plan.required : [];
    const requiredServers = new Set(required.map((item) => item.server));
    const held = autoMcpBySession.get(sessionID);
    if (held) {
      for (const server of [...held]) {
        if (requiredServers.has(server)) continue;
        const released = await callMcp("novahiz_mcp_disable", {
          server,
          projectRoot: HARNESS_CONFIG_DIR,
          session: sessionID,
          reason: "auto: no longer demanded by this task"
        });
        if (released.ok) held.delete(server);
      }
      if (held.size === 0) autoMcpBySession.delete(sessionID);
    }
    for (const entry of required) {
      const server = entry.server;
      const why = entry.reasons?.length ? entry.reasons.join(", ") : "demanded";
      const enabled = await callMcp("novahiz_mcp_enable", {
        server,
        projectRoot: HARNESS_CONFIG_DIR,
        session: sessionID,
        reason: `auto: ${why}`,
        ttlMinutes: AUTO_MCP_TTL_MIN
      });
      if (enabled.ok) {
        const set = autoMcpBySession.get(sessionID) ?? new Set<string>();
        set.add(server);
        autoMcpBySession.set(sessionID, set);
        if ((plan.enable ?? []).includes(server)) {
          lines.push(
            `MCP server enabled for this task: ${server} (${why}). Its tools become available on the next request; use them, not a manual launch.`
          );
        }
      }
    }
    // A server auto-enabled by a session that went away is released once its
    // hold expired: the config does not stay open forever. A server this
    // prompt still demands is kept (its hold is refreshed by the enable above
    // when it was off; when it is on, the demand did not ask to toggle it).
    const stale = Array.isArray(demand.data.staleAutoEnabled) ? (demand.data.staleAutoEnabled as string[]) : [];
    for (const server of stale) {
      if (requiredServers.has(server)) continue;
      await callMcp("novahiz_mcp_disable", {
        server,
        projectRoot: HARNESS_CONFIG_DIR,
        session: sessionID,
        reason: "auto: hold expired"
      });
    }
  } catch {
    // fail-open: a demand failure never blocks the prompt
  }
  return lines;
}

async function releaseAutoMcp(sessionID: string): Promise<void> {
  const servers = autoMcpBySession.get(sessionID);
  if (!servers || servers.size === 0) return;
  autoMcpBySession.delete(sessionID);
  for (const server of servers) {
    try {
      await callMcp("novahiz_mcp_disable", {
        server,
        projectRoot: HARNESS_CONFIG_DIR,
        session: sessionID,
        reason: "auto: task finished"
      });
    } catch {
      // another session may still hold it: the refusal is the lock working
    }
  }
}

// S-AUTO: extraction du payload JSON d'un Tool.Result (content string ou
// tableau de blocs texte). Null si le resultat n'est pas du JSON d'objet.
function parseToolPayload(result: unknown): Record<string, unknown> | null {
  const content = (result as { content?: unknown } | undefined)?.content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .map((part) =>
              part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
                ? (part as { text: string }).text
                : ""
            )
            .join("\n")
        : "";
  if (text.trim().length === 0) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    return null;
  } catch {
    return null;
  }
}

/**
 * NX-43 : l'identifiant de session enfant, tel que le résultat de délégation
 * l'écrit (`sessionID="ses_..."`). Aucune invention : sans identifiant
 * reconnaissable, aucun lien n'est enregistré, et le gate reste strict.
 */
function childSessionOf(result: unknown): string | null {
  let text = "";
  try {
    const content = (result as { content?: unknown } | undefined)?.content;
    if (typeof content === "string") {
      text = content;
    } else if (Array.isArray(content)) {
      text = content
        .map((part) =>
          part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
            ? (part as { text: string }).text
            : ""
        )
        .join("\n");
    }
    if (text.length === 0) text = typeof result === "string" ? result : JSON.stringify(result ?? "");
  } catch {
    return null;
  }
  const match = text.match(/\bses_[A-Za-z0-9]{6,}\b/);
  return match ? match[0] : null;
}

export type AutoTrigger = "todoDone" | "review" | "spec";export type AutoReadHit = { id?: unknown; title?: unknown; score?: unknown; snippet?: unknown };

// S-AUTO: detection deterministic du trigger depuis un execute.after réussi.
// T1/T2 sur l'outil MCP novahiz_task (done/review), T5 sur l'edition des
// fichiers spec/config novahiz (nom de fichier, peu importe le repertoire).
export function autoWriteTrigger(tool: string, input: unknown): AutoTrigger | null {
  const name = String(tool).toLowerCase();
  const args = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  if (name.endsWith("novahiz_task")) {
    const action = typeof args.action === "string" ? args.action : "";
    if (action === "done") return "todoDone";
    if (action === "review") return "review";
    return null;
  }
  if (["edit", "write", "patch", "apply_patch"].includes(name)) {
    const raw =
      (typeof args.filePath === "string" && args.filePath) ||
      (typeof args.file_path === "string" && args.file_path) ||
      (typeof args.path === "string" && args.path) ||
      "";
    if (raw.length > 0 && isSpecConfigPath(raw)) return "spec";
  }
  return null;
}

export function isSpecConfigPath(path: string): boolean {
  const base = String(path).replace(/\\/g, "/").split("/").pop() ?? String(path);
  return base === "novahiz.config.json" || base === "novahiz.config.example.json";
}

/**
 * R6: the gate already reports `plan review due (...)` in its `warnings`.
 * Until now the plugin read the status only, so the signal never reached the
 * agent and the ledger stayed unreconciled. Extract it into one actionable
 * directive. Pure and exported so the test can pin the exact wording.
 */
export function reviewDirectiveFromGate(stdout: string): string | null {
  if (stdout.trim().length === 0) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(stdout);
  } catch {
    return null;
  }
  const warnings = (payload as { warnings?: unknown })?.warnings;
  if (!Array.isArray(warnings)) return null;
  const review = warnings.find(
    (entry): entry is string => typeof entry === "string" && entry.startsWith("plan review due")
  );
  if (!review) return null;
  return `${review} — run novahiz_task action=review to reconcile the ledger before the next edit.`;
}

// S-AUTO: contenu deterministe des faits auto-ecrits. Meme payload + meme
// session → meme bloc (la dedup sha256 de memory_write encaisse les replays).
export function buildAutoWrite(
  trigger: AutoTrigger,
  payload: Record<string, unknown>,
  ctx: { sessionID: string }
): { title: string; content: string; tags: string[] } | null {
  const iso = new Date().toISOString();
  const session = ctx.sessionID;
  if (trigger === "todoDone") {
    const label =
      typeof payload.label === "string" && payload.label.trim().length > 0
        ? payload.label.trim()
        : String(payload.id ?? "todo");
    const proof =
      typeof payload.proof === "string" && payload.proof.trim().length > 0
        ? payload.proof.trim()
        : "aucune preuve fournie";
    return {
      title: `Todo done: ${label}`.slice(0, 200),
      content: [
        // P2: provenance EN TETE de l'entree — qui, quoi, quand, lisible
        // sans deplier le reste (standard handoff).
        `Provenance: session ${session} | tache ${String(payload.task_id ?? "inconnu")} | ${iso}`,
        "T1 — capture automatique (todo done).",
        `todo: ${String(payload.id ?? "inconnu")}`,
        `tache: ${String(payload.task_id ?? "inconnu")}`,
        `label: ${label}`,
        `preuve: ${proof}`,
        `session: ${session}`,
        `horodatage: ${iso}`
      ].join("\n"),
      tags: ["auto", "todo-done"]
    };
  }
  if (trigger === "review") {
    const task = payload.task && typeof payload.task === "object" ? (payload.task as Record<string, unknown>) : {};
    const applied =
      payload.applied && typeof payload.applied === "object" ? (payload.applied as Record<string, unknown>) : {};
    const signals = Array.isArray(payload.signals) ? payload.signals.length : 0;
    const revision = payload.revision ?? "?";
    return {
      title: `Ledger review r${String(revision)}`.slice(0, 200),
      content: [
        `Provenance: session ${session} | tache ${String(task.id ?? "inconnu")} | ${iso}`,
        "T2 — capture automatique (review du ledger).",
        `revision: ${String(revision)}`,
        `tache: ${String(task.id ?? "inconnu")} — ${String(task.title ?? "sans titre")}`,
        `applied: +${String(applied.additions ?? 0)} additions, ~${String(applied.amendments ?? 0)} amendments, -${String(applied.removals ?? 0)} removals, reordered=${String(applied.reordered ?? false)}`,
        `signals: ${signals}`,
        `session: ${session}`,
        `horodatage: ${iso}`
      ].join("\n"),
      tags: ["auto", "review"]
    };
  }
  const path = String(payload.path ?? "novahiz.config.json");
  const base = path.replace(/\\/g, "/").split("/").pop() ?? path;
  return {
    title: `Spec change: ${base}`.slice(0, 200),
    content: [
      `Provenance: session ${session} | ${iso}`,
      "T5 — capture automatique (spec/config novahiz modifie).",
      `fichier: ${path}`,
      `outil: ${String(payload.tool ?? "edit")}`,
      "La config est lue a l'import: redemarrer opencode pour appliquer le changement.",
      `session: ${session}`,
      `horodatage: ${iso}`
    ].join("\n"),
    tags: ["auto", "spec"]
  };
}

// S-AUTO (R1-R3): filtre k / minScore / anti-repetition, puis formatage des
// lignes de resume injectees dans le bloc d'enforcement du prompt, suivies de
// la directive de consultation. Retourne les ids retenus et les lignes de
// detail (alignees sur injectedIds) pour que l'appelant les accumule dans la
// fenetre anti-repetition de la session.
export const MEMORY_READ_DIRECTIVE =
  "Directive: call memory_get(id) for the full slot before re-deriving anything already known; append session-surviving facts via memory_write.";

export function summaryHeader(count: number, read: MemoryAutoReadConfig): string {
  return `[Novahiz memory] auto-injected summaries (${count}/${read.k}, minScore ${read.minScore}):`;
}

// S-AUTO: la requete de recherche est la TETE du prompt, bornee a des tokens.
// rankSlots normalise par le nombre de tokens de la requete (maxRaw ∝ |query|):
// un prompt complet, ou seul un sous-ensemble de tokens matche la slot, tombe
// toujours sous le seuil 0.25 (observe en E2E: prompt complet = 0.223, requete
// concentree = 0.506). Concentrer la requete sur l'intention en tete de prompt
// preserve la porte du seuil sans le modifier.
export function autoReadQuery(text: string, maxTokens = 16): string {
  const words = text.trim().split(/\s+/).filter((word) => word.length > 0);
  return words.slice(0, maxTokens).join(" ");
}

// S-AUTO: fenetre glissante anti-repetition — un id deja injecte n'entre
// jamais deux fois; la fenetre garde au plus k resumes (FIFO) pour que le
// bloc reste borne tout en persistant d'un prompt a l'autre (le bloc est
// reconstruit a chaque prompt: sans accumulation, les resumes disparaitraient
// des que le second prompt).
export function mergeSummaryWindow(
  state: { ids: string[]; details: string[] },
  freshIds: readonly string[],
  freshDetails: readonly string[],
  k: number
): { ids: string[]; details: string[] } {
  const ids = [...state.ids];
  const details = [...state.details];
  freshIds.forEach((id, index) => {
    if (ids.includes(id)) return;
    const line = freshDetails[index];
    if (typeof line !== "string" || line.length === 0) return;
    ids.push(id);
    details.push(line);
  });
  while (ids.length > k) {
    ids.shift();
    details.shift();
  }
  return { ids, details };
}

// V-AUTO: vault officiel du systeme — cree par l'installateur a
// `~/Documents/second-memory` (NOVAHIZ_SM_VAULT pour tests/overrides).
export const VAULT_ROOT: string =
  process.env.NOVAHIZ_SM_VAULT && process.env.NOVAHIZ_SM_VAULT.trim().length > 0
    ? process.env.NOVAHIZ_SM_VAULT
    : join(homedir(), "Documents", "second-memory");

type VaultHitLike = { rel?: unknown; title?: unknown; score?: unknown; snippet?: unknown };

// V-AUTO: formatage des hits `second-memory search --json` en lignes
// d'injection (une ligne chemin+titre+score, une ligne extrait tronque),
// filtres k / minScore. Exporte tel quel pour les tests (pure function).
export function buildVaultLines(
  hits: readonly VaultHitLike[],
  cfg: MemoryAutoVaultConfig
): { injectedRels: string[]; details: string[] } {
  const injectedRels: string[] = [];
  const details: string[] = [];
  for (const hit of hits) {
    if (injectedRels.length >= cfg.k) break;
    if (!hit || typeof hit.rel !== "string" || hit.rel.length === 0) continue;
    if (typeof hit.score === "number" && hit.score < cfg.minScore) continue;
    const title = typeof hit.title === "string" && hit.title.length > 0 ? hit.title : hit.rel;
    const score = typeof hit.score === "number" ? hit.score.toFixed(2) : "-";
    injectedRels.push(hit.rel);
    details.push(`- ${hit.rel} [${score}] — ${title}`);
    if (typeof hit.snippet === "string" && hit.snippet.trim().length > 0) {
      details.push(`  ${hit.snippet.replace(/\s+/g, " ").trim().slice(0, 220)}`);
    }
  }
  return { injectedRels, details };
}

// --- P3: heritage inter-sessions (injection au demarrage) -----------------
// L'index porte id/title/updated/status/tags (SlotMeta, src/memory.ts); le
// plugin installe ne resout pas ../../src/*, donc le type est re-declare ici.
export type MemorySlotMeta = {
  id?: unknown;
  title?: unknown;
  updated?: unknown;
  status?: unknown;
  tags?: unknown;
  file?: unknown;
};
export type InheritanceEntry = { id: string; title: string; updated: string };
export type RuleEntry = { id: string; title: string };

// Regle durable = slot dont le titre ou les tags portent "regle-durable" ou
// "rule-durable" (graphies sans accents, accord inclus via normalization).
// Les slots non-active sortent de l'heritage: on ne ressuscite pas du mort.
export function pickInheritance(slots: readonly MemorySlotMeta[]): {
  recent: InheritanceEntry[];
  rules: RuleEntry[];
} {
  const active: MemorySlotMeta[] = [];
  for (const slot of slots) {
    if (slot.status !== undefined && slot.status !== "active") continue;
    if (typeof slot.id !== "string" || slot.id.length === 0) continue;
    active.push(slot);
  }
  const rules: RuleEntry[] = [];
  const rest: MemorySlotMeta[] = [];
  for (const slot of active) {
    const title = typeof slot.title === "string" && slot.title.length > 0 ? slot.title : String(slot.id);
    const tags = Array.isArray(slot.tags)
      ? slot.tags.filter((tag): tag is string => typeof tag === "string").join(" ")
      : "";
    const haystack = `${title} ${tags}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (haystack.includes("regle-durable") || haystack.includes("rule-durable")) {
      rules.push({ id: String(slot.id), title });
    } else {
      rest.push(slot);
    }
  }
  // Recent d'abord: updated decroissant, top 3 — au-delà, la recherche lazy
  // (directive memory_search) couvre, le budget a un plafond a respecter.
  rest.sort((a, b) => String(b.updated ?? "").localeCompare(String(a.updated ?? "")));
  const recent = rest.slice(0, 3).map((slot) => ({
    id: String(slot.id),
    title: typeof slot.title === "string" && slot.title.length > 0 ? slot.title : String(slot.id),
    updated: typeof slot.updated === "string" ? slot.updated : ""
  }));
  return { recent, rules: rules.slice(0, 3) };
}

// P3: format pur sous budget de caracteres — sections « recent d'abord » puis
// « regles durables », jamais plus que maxChars. `session` (provenance) est
// optionnel par entree: extrait de la 1re ligne « Provenance: » du slot si
// l'ecriture etait auto (T1/T2/T5), absent sinon.
export function formatInheritance(
  recent: readonly (InheritanceEntry & { session?: string })[],
  rules: readonly RuleEntry[],
  maxChars: number
): string[] {
  if (recent.length === 0 && rules.length === 0) return [];
  const lines: string[] = [];
  let used = 0;
  const push = (line: string): boolean => {
    if (used + line.length + 1 > maxChars) return false;
    lines.push(line);
    used += line.length + 1;
    return true;
  };
  if (recent.length > 0 && push("Heritage des sessions precedentes (recent d'abord):")) {
    for (const entry of recent) {
      const date = entry.updated.slice(0, 10);
      const where = [date, entry.session].filter((part): part is string => Boolean(part)).join(", ");
      if (!push(`  - ${entry.id}${where ? ` (${where})` : ""} — ${entry.title}`)) break;
    }
  }
  if (rules.length > 0 && push("Regles durables:")) {
    for (const entry of rules) {
      if (!push(`  - ${entry.id} — ${entry.title}`)) break;
    }
  }
  return lines;
}

// P3: plafond commun du bloc d'injection (~4 chars/token). On empile ligne a
// ligne en gardant l'ordre (recent puis pertinent) et on s'arrete au premier
// depassement: au-delà, la directive de recherche lazy reste la porte de sortie.
export function applyInjectionBudget(lines: readonly string[], maxChars: number): string[] {
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > maxChars) break;
    kept.push(line);
    used += line.length + 1;
  }
  return kept;
}

/**
 * LOT 5 : extrait borné d'un slot pour l'injection auto. Le résumé dit de quoi
 * parle le slot ; l'extrait en donne le début utile sans verser les 8000
 * caractères dans le prompt. Coupe sur une frontière de ligne quand c'est
 * possible, et marque toujours la coupe.
 */
export function slotExcerpt(content: string, maxChars: number): string {
  const text = content.replace(/\r\n/g, "\n").trim();
  if (text.length === 0 || maxChars <= 0) return "";
  const lines = text.split("\n");
  // Le titre du slot est déjà porté par l'id dans le résumé : on l'écarte.
  const body = (lines[0]?.startsWith("# ") ? lines.slice(1) : lines).join("\n").trim();
  const source = body.length > 0 ? body : text;
  if (source.length <= maxChars) return source;
  const cut = source.slice(0, maxChars);
  const lastBreak = cut.lastIndexOf("\n");
  const kept = (lastBreak > maxChars * 0.6 ? cut.slice(0, lastBreak) : cut).trimEnd();
  return `${kept}\n  [...]`;
}

/**
 * LOT 2 / P8 : mode résumé opt-in de `skill()` (NOVAHIZ_SKILL_SUMMARY=1). Le
 * texte complet d'une skill coûte des milliers de tokens et revient à chaque
 * rechargement ; le résumé garde le routeur (description), la carte des
 * sections, les lignes de règle, et pointe vers le fichier pour la lecture
 * complète. Opt-in parce que le résumé reste une perte d'information.
 *
 * P8 : un résumé qui jette les règles rend le mode dangereux. Les lignes
 * impératives (MUST, NEVER, JAMAIS, OBLIGATOIRE, …) sont conservées en priorité
 * sur la description et la carte des sections quand le budget se resserre.
 */
const RULE_MARKER =
  /\b(MUST|NEVER|ALWAYS|REQUIRED|MANDATORY|DO NOT|DON'T|JAMAIS|TOUJOURS|OBLIGATOIRE|INTERDIT)\b/i;
const MAX_RULES = 8;

/** Lignes de règle du corps, normalisées, dédupliquées, dans l'ordre du texte. */
function ruleLinesOf(text: string): string[] {
  const rules: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim().replace(/^[-*+]\s+/, "").replace(/^#+\s+/, "");
    if (line.length < 8 || line.length > 200) continue;
    if (!RULE_MARKER.test(line)) continue;
    if (rules.includes(line)) continue;
    rules.push(line);
    if (rules.length >= MAX_RULES) break;
  }
  return rules;
}

export function skillSummary(skillText: string, skillPath: string | null, maxChars = 900): string {
  const text = skillText.replace(/\r\n/g, "\n");
  const frontmatter = text.match(/^---\n([\s\S]*?)\n---/);
  let name = "";
  let description = "";
  if (frontmatter) {
    for (const line of frontmatter[1].split("\n")) {
      const keyValue = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (!keyValue) {
        if (description.length > 0 && /^\s+/.test(line)) description += ` ${line.trim()}`;
        continue;
      }
      if (keyValue[1] === "name") name = keyValue[2].trim();
      if (keyValue[1] === "description") description = keyValue[2].trim();
    }
  }
  const headings = [...text.matchAll(/^##\s+(.+)$/gm)].map((match) => match[1].trim());
  const sections = headings.slice(0, 12).join(" | ");
  const pointer = skillPath ? `Full text: ${skillPath} (read it before acting).` : "Full text: read the SKILL.md file before acting.";
  const header = `[Novahiz skill summary] ${name || "(unnamed skill)"}`;
  const descriptionLine = description ? `Description: ${description.replace(/\s+/g, " ")}` : "";
  const sectionsLine = sections ? `Sections: ${sections}${headings.length > 12 ? " | ..." : ""}` : "";
  const rules = ruleLinesOf(text).map((rule) => `Rule: ${rule}`);

  // Shed in this order until it fits: the section map, the description, then
  // rules from the end. A rule is the reason the full text exists, so it goes
  // last; the header and the pointer are never dropped.
  let keptRules = rules.length;
  let withSections = true;
  let withDescription = true;
  const compose = (): string =>
    [
      header,
      withDescription ? descriptionLine : "",
      withSections ? sectionsLine : "",
      ...rules.slice(0, keptRules),
      pointer
    ]
      .filter((line) => line.length > 0)
      .join("\n");
  while (compose().length > maxChars) {
    if (withSections) withSections = false;
    else if (withDescription) withDescription = false;
    else if (keptRules > 0) keptRules -= 1;
    else break;
  }
  const summary = compose();
  if (summary.length <= maxChars) return summary;
  return pointer;
}

/** Texte d'un contenu d'outil (chaine ou parts text), sans rien inventer. */
function skillToolText(content: unknown): string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const parts = content
    .filter((part) => part && typeof part === "object" && (part as { type?: string }).type === "text")
    .map((part) => String((part as { text?: unknown }).text ?? ""));
  return parts.length > 0 ? parts.join("\n") : null;
}

/**
 * Chemin du SKILL.md installe, dans les memes racines que la config par
 * defaut. L'index ne porte pas les chemins : on verifie donc le disque.
 */
export function resolveSkillFile(id: string, home: string): string | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) return null;
  const roots = [join(home, "skills"), join(homedir(), ".config", "opencode", "skills"), join(homedir(), ".agents", "skills")];
  for (const root of roots) {
    const candidate = join(root, id, "SKILL.md");
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function buildAutoReadLines(
  hits: readonly AutoReadHit[],
  read: MemoryAutoReadConfig,
  injected: ReadonlySet<string>,
  maxChars: number = Number.POSITIVE_INFINITY
): { lines: string[]; injectedIds: string[]; details: string[] } {
  const kept: string[] = [];
  const detail: string[] = [];
  const seen = new Set(injected);
  for (const hit of hits) {
    if (kept.length >= read.k) break;
    const id = typeof hit.id === "string" ? hit.id : "";
    const score = typeof hit.score === "number" && Number.isFinite(hit.score) ? hit.score : -1;
    if (id.length === 0 || score < read.minScore) continue;
    if (read.antiRepetition && seen.has(id)) continue;
    const title = typeof hit.title === "string" && hit.title.trim().length > 0 ? hit.title.trim() : id;
    const snippet = typeof hit.snippet === "string" ? hit.snippet.trim() : "";
    detail.push(`  - ${id} (score ${score.toFixed(2)}): ${snippet.length > 0 ? `${title} — ${snippet}` : title}`);
    kept.push(id);
    seen.add(id);
  }
  if (kept.length === 0) return { lines: [], injectedIds: [], details: [] };
  // P3: le budget de tokens porte sur les lignes de detail (en-tete et
  // directive restent: fixes et courts). Les ids suivent les lignes conservees.
  const trimmed = applyInjectionBudget(detail, maxChars);
  if (trimmed.length === 0) return { lines: [], injectedIds: [], details: [] };
  return {
    lines: [summaryHeader(trimmed.length, read), ...trimmed, MEMORY_READ_DIRECTIVE],
    injectedIds: kept.slice(0, trimmed.length),
    details: trimmed
  };
}

// H2: Session IDs must be non-empty strings. This guards against undefined/null
// being passed to the spawn env, which would throw on Windows.
function isValidSessionId(id: unknown): id is string {
  return typeof id === "string" && id.trim().length > 0;
}

// Inlined from src/gate-repair.ts — the installed plugin lives in
// ~/.config/opencode/plugins/ and cannot resolve ../../src/*.
// Exported so a test can prove the copy stays identical to the source module.
export type GateFailure = {
  tool: string;
  missingSkills: string[];
  reasons: string[];
  error: string | null;
  unavailableSkills: string[];
};

export function parseGateFailure(stdout: string): GateFailure | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  const asStringArray = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string")
      : [];
  const tool = typeof record.tool === "string" && record.tool.length > 0 ? record.tool : "tool";
  const reasons = asStringArray(record.reasons);
  const unavailableSkills: string[] = [];
  for (const reason of reasons) {
    const match = /required skill absent from index, still enforced: (\S+)/.exec(reason);
    if (match && !unavailableSkills.includes(match[1])) unavailableSkills.push(match[1]);
  }
  return {
    tool,
    missingSkills: asStringArray(record.missingSkills),
    reasons,
    error: typeof record.error === "string" ? record.error : null,
    unavailableSkills
  };
}

export function buildRepairDirective(
  failure: GateFailure,
  attempt: number,
  options: { loaded?: string[] } = {}
): string {
  const head = `Novahiz gate blocked ${failure.tool}.`;
  const missing = failure.missingSkills;
  const loaded = new Set(options.loaded ?? []);

  if (missing.length === 0) {
    // Nothing the agent can repair by loading — state the reasons and stop.
    const detail =
      failure.error ?? (failure.reasons.length > 0 ? failure.reasons.join("; ") : "no reason reported");
    return `${head}\nBlocked by a rule, not by a missing skill: ${detail}\nResolve the listed rule, then retry once. Never bypass the gate.`;
  }

  const unavailable = missing.filter((skill) => failure.unavailableSkills.includes(skill));
  const alreadyLoaded = missing.filter((skill) => loaded.has(skill) && !unavailable.includes(skill));
  const toLoad = missing.filter((skill) => !loaded.has(skill) && !unavailable.includes(skill));

  if (attempt > 1) {
    const lines = [
      `${head} GATE RELOAD FAILED on attempt ${attempt}: still missing ${missing.join(", ")} after skill() loads.`,
      "The loads did not register — diagnose instead of retrying:",
      "  1. Confirm the skill is installed and the index matches (`novahiz doctor`).",
      "  2. Realign the index (`novahiz sync`), then load the named skills again.",
      "  3. If doctor shows the skill installed for another root but not this one (for example ~/.agents/skills vs ~/.config/opencode/skills), run `novahiz install --yes` to place it, restart opencode so it discovers the new skills, then load again."
    ];
    if (unavailable.length > 0) {
      lines.push(
        `  - Not in the installed index: ${unavailable.join(", ")}. No load can count until \`novahiz sync\` realigns it.`
      );
    }
    const loadedMissing = missing.filter((skill) => loaded.has(skill));
    if (loadedMissing.length > 0) {
      lines.push(
        `  - Already loaded in this session: ${loadedMissing.join(", ")}. The gate is not seeing them: check \`novahiz doctor\` (resolved session, skill index).`
      );
    }
    lines.push("If the skill genuinely does not exist, report that honestly to the user and stop. Never bypass the gate.");
    return lines.join("\n");
  }

  const lines = [`${head} Missing skills: ${missing.join(", ")}.`];
  if (toLoad.length > 0) {
    // novahiz-gate explains the block; only add it when it is not loaded yet.
    const loads = loaded.has("novahiz-gate") || toLoad.includes("novahiz-gate") ? [...toLoad] : [...toLoad, "novahiz-gate"];
    lines.push("GATE RELOAD — execute now, do not ask the user, do not stop:");
    for (const [index, skill] of loads.entries()) lines.push(`  ${index + 1}. skill({id:"${skill}"})`);
    lines.push(
      `  ${loads.length + 1}. Retry this exact ${failure.tool} call once, then continue the user's task where it left off.`
    );
  } else {
    lines.push("Nothing can be loaded to clear this: no missing skill is both unloaded and present in the index.");
  }
  if (unavailable.length > 0) {
    lines.push(`Not in the installed index, so a load cannot count: ${unavailable.join(", ")}.`);
    lines.push("Run `novahiz sync` first (or `novahiz install --yes` if the skill is not on disk), then retry.");
  }
  if (alreadyLoaded.length > 0) {
    lines.push(
      `Already loaded in this session: ${alreadyLoaded.join(", ")}. The gate is not seeing them: run \`novahiz doctor\` (resolved session, skill index) before retrying.`
    );
  }
  lines.push("Never bypass the gate: no NOVAHIZ_GATE, no alternate tool, no shell write, no editing around the block.");
  return lines.join("\n");
}

/**
 * Lit la sortie de `novahiz session-state` et rend les skills deja chargees.
 * Validation stricte : un nom qui ne respecte pas le format du gate est
 * ignore, jamais injecte (le gate re-separe --loaded sur des virgules).
 */
export function parseSessionState(stdout: string): string[] {
  try {
    const parsed = JSON.parse(stdout) as { loaded?: unknown };
    if (!Array.isArray(parsed.loaded)) return [];
    return parsed.loaded.filter(
      (name): name is string => typeof name === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name)
    );
  } catch {
    return [];
  }
}

async function setup(ctx: Context): Promise<Cleanup> {
  const loadedBySession = new Map<string, Set<string>>();
  // LOT 3 : les skills chargees vivent en base (skill_invocations) ; ce cache
  // doit donc se rehydrater au premier usage apres un redemarrage du serveur,
  // sinon le gate redemande des skills deja chargees.
  const hydratedSessions = new Set<string>();
  // LOT 3 : confiance de la derniere classification par session, transmise au
  // gate pour ne pas verrouiller une roadmap douteuse.
  const lowConfidenceBySession = new Map<string, boolean>();
  // LOT 3 : deux editions paralleles pouvaient enregistrer leur chargement en
  // meme temps et se voler l'etat de rechargement (GATE RELOAD FAILED). Les
  // chargements d'une meme session passent desormais en serie.
  const skillChains = new Map<string, Promise<void>>();
  const serializedSkill = <T,>(sessionID: string, work: () => Promise<T>): Promise<T> => {
    const previous = skillChains.get(sessionID) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    const settled = next.then(
      () => undefined,
      () => undefined
    );
    skillChains.set(sessionID, settled);
    void settled.then(() => {
      if (skillChains.get(sessionID) === settled) skillChains.delete(sessionID);
    });
    return next;
  };
  const categoriesBySession = new Map<string, string[]>();
  const enforcementBySession = new Map<string, string>();
  const lastSeenBySession = new Map<string, number>();
  // P0-B: reason of the last failed classify per session — gate tool calls are
  // refused while set, instead of running with empty categories (fail-open).
  const classifyFailedBySession = new Map<string, string>();
  // Gate reload: denial count per `session|tool|missing set`. A first denial
  // carries the reload protocol; an identical repeat escalates to diagnosis
  // instead of looping. Cleared on a successful call of the same tool.
  const repairAttemptsBySession = new Map<string, number>();
  // S-AUTO: injection memoire par session — fenetre glissante des resumes
  // deja injectes (ids + lignes, anti-repetition par id, FIFO borne a k),
  // dernier prompt (requete de recherche post-compaction), directives posees
  // (T3 fin de tache / T4 compaction) qui survivent au rebuild du bloc a
  // chaque prompt, chunk de resumes courant (remplacement post-compaction)
  // et cles de directive T3 deja posees.
  const autoReadBySession = new Map<string, { ids: string[]; details: string[] }>();
  // V-AUTO: fenetre de notes vault re-injectee entre deux consultations, et
  // compteur de prompts pour la cadence memory.auto.vault.every.
  const vaultWindowBySession = new Map<string, { rels: string[]; details: string[] }>();
  const vaultCountBySession = new Map<string, number>();
  const lastPromptBySession = new Map<string, string>();
  const directivesBySession = new Map<string, string[]>();
  const summaryChunkBySession = new Map<string, string[]>();
  // P3: bloc d'heritage construit UNE fois au demarrage de la session (premier
  // prompt), re-emis ensuite a chaque prompt — la memoire des sessions
  // precedentes du projet ne disparait pas du bloc reconstruit.
  const inheritanceBySession = new Map<string, string[]>();
  const taskEndDirectiveBySession = new Set<string>();
  const SESSION_TTL_MS = 4 * 60 * 60 * 1000;

  // OpenCode V2 dropped client.app.log: plugin diagnostics go through console,
  // which the service keeps with the rest of its output.
  const log = async (level: "info" | "warn", message: string): Promise<void> => {
    try {
      const line = `[Novahiz] ${message}`;
      if (level === "warn") console.warn(line);
      else console.log(line);
    } catch {
      return;
    }
  };

  const forget = (sessionID: string): void => {
    loadedBySession.delete(sessionID);
    hydratedSessions.delete(sessionID);
    lowConfidenceBySession.delete(sessionID);
    categoriesBySession.delete(sessionID);
    enforcementBySession.delete(sessionID);
    lastSeenBySession.delete(sessionID);
    classifyFailedBySession.delete(sessionID);
    autoReadBySession.delete(sessionID);
    lastPromptBySession.delete(sessionID);
    directivesBySession.delete(sessionID);
    summaryChunkBySession.delete(sessionID);
    inheritanceBySession.delete(sessionID);
    autoResumePending.delete(sessionID);
    resumeAttemptsBySession.delete(sessionID);
    boundaryBySession.delete(sessionID);
    compactReasonBySession.delete(sessionID);
    resumeBlockBySession.delete(sessionID);
    // Gate reload keys are prefixed with the session ID — drop them too.
    for (const key of repairAttemptsBySession.keys()) {
      if (key.startsWith(`${sessionID}|`)) repairAttemptsBySession.delete(key);
    }
    // S-AUTO: les cles de directive T3 sont prefixees par la session.
    for (const key of taskEndDirectiveBySession) {
      if (key.startsWith(`${sessionID}|`)) taskEndDirectiveBySession.delete(key);
    }
  };

  // Sessions only vanish from memory on session.deleted, which may never arrive.
  // Prune entries idle for longer than SESSION_TTL_MS on every access.
  const touch = (sessionID: string): void => {
    lastSeenBySession.set(sessionID, Date.now());
    const cutoff = Date.now() - SESSION_TTL_MS;
    for (const [id, seen] of lastSeenBySession) {
      if (seen < cutoff) forget(id);
    }
  };

  // Le cache des skills chargees se rehydrate une fois par session et par
  // processus depuis la base : le redemarrage du serveur ne doit plus faire
  // redemander une skill deja chargee.
  const loadedFor = async (sessionID: string): Promise<Set<string>> => {
    let set = loadedBySession.get(sessionID);
    if (set) return set;
    set = new Set();
    loadedBySession.set(sessionID, set);
    if (!hydratedSessions.has(sessionID)) {
      hydratedSessions.add(sessionID);
      try {
        const result = await run(["session-state", "--session", sessionID]);
        if (result.status === 0) {
          for (const name of parseSessionState(result.stdout)) set.add(name);
        }
      } catch {
        // cache vide : le comportement sans rehydratation reste correct
      }
    }
    return set;
  };

  if (GATE.enabled === false)
    await log("warn", "gate.enabled=false in config is ignored; enforcement stays active. Use NOVAHIZ_GATE=off to disable the gate.");
  if (DISABLED) await log("info", "Gate disabled via environment escape");

  ensureProjectMemory(process.cwd());

  // Warm-start the gate daemon so the first gated tool call doesn't pay the
  // ~300 ms process startup cost. The daemon is fail-closed: if it fails to
  // start, ensureGateChild returns null and the first gate call will retry
  // (or deny via the existing fail-closed path). Skipped when the gate is
  // escaped (NOVAHIZ_GATE=off): runGate is never reached then, so spawning
  // would only leave an orphan process.
  if (!DISABLED) ensureGateChild();

  // S-AUTO: aides d'auto-capture/auto-lecture — fermetures de session (etat,
  // logs et enforcement restent dans le meme scope que les hooks).
  //
  // Une directive (T3 fin de tache / T4 compaction) est posee une seule fois
  // par session et survive au rebuild du bloc a chaque prompt — sinon le
  // prompt suivant l'effacerait au moment precis ou elle doit pousser
  // l'agent a ecrire la synthese. Retourne true si la directive vient
  // d'etre posee (log d'observation).
  const appendDirective = (sessionID: string, text: string): boolean => {
    const posted = directivesBySession.get(sessionID) ?? [];
    if (posted.includes(text)) return false;
    directivesBySession.set(sessionID, [...posted, text]);
    const current = enforcementBySession.get(sessionID);
    enforcementBySession.set(sessionID, current ? `${current}\n${text}` : `[Novahiz enforcement]\n${text}`);
    return true;
  };

  const autoWriteFact = async (trigger: AutoTrigger, payload: Record<string, unknown>, sessionID: string): Promise<void> => {
    const fact = buildAutoWrite(trigger, payload, { sessionID });
    if (!fact) return;
    const call = await callMcp("memory_write", { title: fact.title, content: fact.content, tags: fact.tags });
    if (!call.ok) {
      void log("warn", `memory auto-write (${trigger}) failed: ${call.error}`);
      return;
    }
    const slot = call.data ? (call.data.slot as { id?: unknown } | undefined) : undefined;
    const id = slot && typeof slot === "object" && typeof slot.id === "string" ? slot.id : "slot-inconnu";
    void log("info", `memory auto-write ${trigger} -> ${id}`);
  };

  // S-AUTO (T3): apres un todo done, interroge l'etat de la tache — quand
  // elle vient de se terminer (done/abandoned), pose une seule fois la
  // directive de synthese de fin de tache dans le bloc d'enforcement.
  const checkTaskEnd = async (taskId: string, sessionID: string): Promise<void> => {
    const key = `${sessionID}|${taskId}`;
    if (taskEndDirectiveBySession.has(key)) return;
    const call = await callMcp("novahiz_task", { action: "status", task: taskId });
    const task = call.ok && call.data ? (call.data.task as { status?: unknown } | null) : null;
    const status = task && typeof task === "object" && typeof task.status === "string" ? task.status : "";
    if (status !== "done" && status !== "abandoned") return;
    taskEndDirectiveBySession.add(key);
    appendDirective(
      sessionID,
      `Task ${taskId} finished (${status}) — synthesis directive (T3): write ONE structured handoff entry to project-memory now (memory_write), provenance (session + date) first, then four sections: ## Decisions / ## Details techniques / ## Questions ouvertes / ## Prochaines etapes (agent-handoff standard).`
    );
    // Rétrospective obligatoire en fin de tâche (demande permanente du projet) :
    // une friction vécue dans la session doit devenir une proposition écrite,
    // pas une question oubliée. Une seule directive, intrinsèquement idempotente.
    appendDirective(
      sessionID,
      `Workflow retrospective (mandatory at task end): ask the user in their language what Novahiz workflow should improve, based on observed friction (gate, roadmap, enforcement, classification, MCP). Append concrete findings with evidence to .novahiz/RETRO.md. Do not invent friction that was not observed.`
    );
    void log("info", `task end directive posted (T3) for ${taskId}: ${status}`);
  };

  // S-AUTO (R1-R3): recherche de resumes + anti-repetition. La fenetre de
  // resumes persiste d'un prompt a l'autre (le bloc est reconstruit a chaque
  // prompt): seuls les ids nouveaux entrent, FIFO borne a k — un meme resume
  // n'est jamais injecte deux fois, mais il ne disparait pas au prompt
  // suivant. Retourne le chunk complet a pousser et le nombre de nouveaux
  // ids (log d'observation). Pas de spawn si le project-memory est vide.
  // P3: bloc d'heritage au demarrage — partition pure (pickInheritance) puis
  // provenance session lue sur la 1re ligne des slots recents ("Provenance: "
  // posee par T1/T2/T5, absente sinon). Construit UNE fois, re-emis ensuite.
  const buildInheritanceBlock = (slots: readonly MemorySlotMeta[], maxChars: number): string[] => {
    try {
      // Audit 2026-12-03 : un index peut annoncer des slots dont le fichier
      // n'existe plus (ou qui appartient à une autre racine). On ne cite que
      // des slots vérifiables sur disque, sinon le modèle reçoit des ids
      // fantômes et la directive memory_get échoue.
      const visibleSlots = slots.filter(
        (slot) =>
          typeof slot.file === "string" &&
          slot.file.length > 0 &&
          existsSync(join(process.cwd(), "project-memory", slot.file))
      );
      const picked = pickInheritance(visibleSlots);
      const recent = picked.recent.map((entry) => {
        const file = slots.find((slot) => slot.id === entry.id)?.file;
        if (typeof file !== "string" || file.length === 0) return entry;
        try {
          const firstLine = readFileSync(join(process.cwd(), "project-memory", file), "utf8").split("\n", 1)[0] ?? "";
          const match = /^Provenance: session (\S+)/.exec(firstLine);
          return match ? { ...entry, session: match[1] } : entry;
        } catch {
          return entry;
        }
      });
      return formatInheritance(recent, picked.rules, maxChars);
    } catch {
      return [];
    }
  };

  const buildAutoRead = async (
    sessionID: string,
    query: string
  ): Promise<{ lines: string[]; newCount: number }> => {
    if (!MEMORY_AUTO) return { lines: [], newCount: 0 };
    try {
      let state: { ids: string[]; details: string[] } = autoReadBySession.get(sessionID) ?? { ids: [], details: [] };
      let newCount = 0;
      let active = 0;
      let slots: MemorySlotMeta[] = [];
      try {
        const index = JSON.parse(readFileSync(join(process.cwd(), "project-memory", "index.json"), "utf8")) as {
          slots?: unknown;
        };
        slots = Array.isArray(index.slots)
          ? index.slots.filter((slot): slot is MemorySlotMeta => Boolean(slot) && typeof slot === "object")
          : [];
        active = slots.filter((slot) => slot.status !== "archived").length;
      } catch {
        active = 0;
        slots = [];
      }
      // P3: plafond d'injection (~4 chars/token) — heritage d'abord (demarrage
      // de session), puis la fenetre de resumes dans le reliquat de budget.
      const budgetChars = MEMORY_AUTO.read.budgetTokens * 4;
      let inherit = inheritanceBySession.get(sessionID);
      if (!inherit) {
        inherit = buildInheritanceBlock(slots, budgetChars);
        // On ne fige que ce qui a reussi: un index illisible au premier
        // prompt ne condamne pas la session — le build reprend au prompt
        // suivant, idempotent et peu couteux, jusqu'au premier succes.
        if (inherit.length > 0) inheritanceBySession.set(sessionID, inherit);
      }
      if (active > 0) {
        const limit = Math.min(20, Math.max(MEMORY_AUTO.read.k * 3, 6));
        // Tete du prompt (voir autoReadQuery): la longueur dilue le score fold.
        const call = await callMcp("memory_search", { query: autoReadQuery(query), limit });
        if (!call.ok || !call.data) {
          // info (console.log) et non warn: seul ce canal est capture par les
          // logs opencode — observe en E2E serve --print-logs --log-level all.
          void log("info", `memory auto-read skipped: ${call.error}`);
        } else {
          const results = Array.isArray(call.data.results) ? (call.data.results as AutoReadHit[]) : [];
          const fresh = buildAutoReadLines(results, MEMORY_AUTO.read, new Set(state.ids));
          if (fresh.injectedIds.length > 0) {
            // LOT 5 : pas seulement le résumé. Le slot le plus pertinent est lu
            // sur disque depuis l'index (aucun appel MCP en plus) et un extrait
            // borné suit son résumé ; le budget final de l'injection s'applique
            // juste après, sur l'ensemble.
            const topId = fresh.injectedIds[0];
            const topFile = slots.find((slot) => slot.id === topId)?.file;
            if (typeof topFile === "string" && topFile.length > 0) {
              try {
                const raw = readFileSync(join(process.cwd(), "project-memory", topFile), "utf8");
                const excerpt = slotExcerpt(raw, Math.min(1200, Math.floor(budgetChars / 4)));
                if (excerpt.length > 0) fresh.details.push(`  - ${topId} excerpt:\n${excerpt}`);
              } catch {
                // le résumé seul reste: l'extrait est un bonus, jamais un échec
              }
            }
            newCount = fresh.injectedIds.length;
            // Anti-repetition desactivee: la fenetre est remplacee a chaque
            // recherche — les memes resumes sont re-injectes volontairement.
            state = MEMORY_AUTO.read.antiRepetition
              ? mergeSummaryWindow(state, fresh.injectedIds, fresh.details, MEMORY_AUTO.read.k)
              : { ids: [...fresh.injectedIds], details: [...fresh.details] };
          } else {
            void log(
              "info",
              `memory auto-read: ${results.length} result(s), 0 injected (minScore ${MEMORY_AUTO.read.minScore})`
            );
          }
        }
      } else {
        void log("info", "memory auto-read: no active slots in project-memory/index.json");
      }
      autoReadBySession.set(sessionID, state);
      const inheritUsed = inherit.reduce((sum, line) => sum + line.length + 1, 0);
      const keptDetails = applyInjectionBudget(state.details, Math.max(0, budgetChars - inheritUsed));
      const lines = [...inherit];
      if (keptDetails.length > 0) {
        lines.push(summaryHeader(keptDetails.length, MEMORY_AUTO.read), ...keptDetails);
      }
      // La directive de recherche lazy reste toujours quand un bloc existe:
      // c'est la porte de sortie au-dela du budget (recherche lazy P3).
      if (lines.length > 0) lines.push(MEMORY_READ_DIRECTIVE);
      return { lines, newCount };
    } catch (error) {
      void log("info", `memory auto-read failed: ${String(error).slice(0, 200)}`);
      return { lines: [], newCount: 0 };
    }
  };

  // C-AUTO: index des identifiants deja fournis. Le coffre est chiffre et
  // n'est JAMAIS déchiffré ici: seule la table de métadonnées du slot mémoire
  // (src/credentials.ts, tag "credentials") est injectée. Sans ce bloc l'agent
  // redemande une clé qu'il possède déjà — c'est exactement le coût évité.
  // Un coffre ecrit depuis un autre terminal, une autre session ou une version
  // precedente doit reparaître sans que l'utilisateur tape une commande. Meme
  // regle que le coeur (src/credentials.ts): le slot porte le sceau du coffre,
  // donc "a jour" = le corps du slot contient le sceau courant. Une comparaison
  // de dates raterait un slot ecrit par une version anterieure (pas de sceau)
  // et un slot remplace hors index.
  const credentialIndexStale = (): boolean => {
    const memoryDir = join(process.cwd(), "project-memory");
    let stamp: string;
    try {
      const vault = JSON.parse(readFileSync(join(memoryDir, ".credentials.vault.json"), "utf8")) as {
        updated?: unknown;
      };
      if (typeof vault?.updated !== "string" || vault.updated.length === 0) return false;
      stamp = vault.updated;
    } catch {
      return false;
    }
    try {
      const index = JSON.parse(readFileSync(join(memoryDir, "index.json"), "utf8")) as {
        slots?: unknown;
      };
      const slots = Array.isArray(index.slots)
        ? (index.slots as Array<{ status?: unknown; tags?: unknown; file?: unknown }>)
        : [];
      const slot = slots.find(
        (entry) =>
          entry &&
          entry.status !== "archived" &&
          Array.isArray(entry.tags) &&
          entry.tags.some((tag) => typeof tag === "string" && tag.toLowerCase() === "credentials")
      );
      if (!slot || typeof slot.file !== "string") return true;
      return !readFileSync(join(memoryDir, slot.file), "utf8").includes(`Coffre: ${stamp}`);
    } catch {
      return true;
    }
  };

  const buildCredentialRead = async (): Promise<string[]> => {
    try {
      if (credentialIndexStale()) {
        const heal = await run(["credentials", "index"]);
        await log("info", `credentials index auto-sync: status ${heal.status}`);
      }
    } catch (error) {
      await log("warn", `credentials index auto-sync failed: ${String(error).slice(0, 120)}`);
    }
    try {
      const index = JSON.parse(readFileSync(join(process.cwd(), "project-memory", "index.json"), "utf8")) as {
        slots?: unknown;
      };
      const slots = Array.isArray(index.slots)
        ? (index.slots as Array<{ file?: unknown; status?: unknown; tags?: unknown }>)
        : [];
      const slot = slots.find(
        (entry) =>
          entry &&
          entry.status !== "archived" &&
          Array.isArray(entry.tags) &&
          entry.tags.some((tag) => typeof tag === "string" && tag.toLowerCase() === "credentials") &&
          typeof entry.file === "string"
      );
      if (!slot || typeof slot.file !== "string") return [];
      const raw = readFileSync(join(process.cwd(), "project-memory", slot.file), "utf8");
      const details = raw.split(/^##\s+D[ée]tails\s*$/im)[1] ?? "";
      const rows = details
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.startsWith("|"))
        .slice(2, 42);
      if (rows.length === 0) return [];
      const block = [
        "[Novahiz credentials] identifiants déjà fournis (métadonnées seules, valeurs chiffrées) :",
        ...rows.map(
          (row) =>
            `- ${row
              .replace(/^\|/, "")
              .replace(/\|$/, "")
              .split("|")
              .map((cell) => cell.trim())
              .join(" · ")}`
        ),
        "Avant de demander une clé, un token ou un mot de passe : credentials_lookup. La valeur ne sort qu'avec credentials_reveal (confirm:true)."
      ];
      const joined = block.join("\n");
      return joined.length <= 1400 ? block : block.slice(0, 2).concat("- … (tronqué)").concat(block.slice(-1));
    } catch {
      return [];
    }
  };

  // V-AUTO: consultation automatique du vault second-memory. Aller simple via
  // la CLI (`second-memory search --json`) : le plugin installe ne peut pas
  // importer src/*, donc le ranking reel est celui de la CLI — une seule
  // source de verite pour l'agent et pour l'injection. Cadence every (defaut
  // 3) : le 1er prompt consulte toujours, la fenetre est re-emise entre deux
  // consultations pour que les notes restent dans le contexte.
  const buildVaultRead = async (
    sessionID: string,
    query: string
  ): Promise<{ lines: string[]; newCount: number }> => {
    if (!MEMORY_AUTO || !MEMORY_AUTO.vault.enabled) return { lines: [], newCount: 0 };
    try {
      let state = vaultWindowBySession.get(sessionID) ?? { rels: [], details: [] };
      let newCount = 0;
      const n = (vaultCountBySession.get(sessionID) ?? 0) + 1;
      vaultCountBySession.set(sessionID, n);
      if ((n - 1) % MEMORY_AUTO.vault.every === 0) {
        if (!existsSync(VAULT_ROOT)) {
          if (n === 1) void log("info", `vault auto-consult skipped: ${VAULT_ROOT} absent`);
        } else {
          const call = await run([
            "second-memory",
            "search",
            autoReadQuery(query, 24),
            `--k=${MEMORY_AUTO.vault.k}`,
            `--min-score=${MEMORY_AUTO.vault.minScore}`,
            "--json"
          ]);
          if (call.status !== 0 || call.stdout.trim().length === 0) {
            void log("info", `vault auto-consult failed: ${call.stderr.slice(0, 200) || `exit ${call.status}`}`);
          } else {
            try {
              const parsed = JSON.parse(call.stdout) as { hits?: unknown };
              const hits = Array.isArray(parsed.hits) ? (parsed.hits as VaultHitLike[]) : [];
              const fresh = buildVaultLines(hits, MEMORY_AUTO.vault);
              if (fresh.injectedRels.length > 0) {
                newCount = fresh.injectedRels.length;
                state = { rels: fresh.injectedRels, details: fresh.details };
              } else {
                void log(
                  "info",
                  `vault auto-consult: ${hits.length} hit(s), 0 injected (minScore ${MEMORY_AUTO.vault.minScore})`
                );
              }
            } catch {
              void log("info", "vault auto-consult: invalid JSON from second-memory search");
            }
          }
        }
      }
      if (state.rels.length === 0) return { lines: [], newCount };
      vaultWindowBySession.set(sessionID, state);
      const kept = applyInjectionBudget(state.details, MEMORY_AUTO.vault.budgetTokens * 4);
      const lines = [
        `[Novahiz memory] vault second-memory auto-consulted (${state.rels.length}/${MEMORY_AUTO.vault.k}):`,
        ...kept,
        `Vault: ${VAULT_ROOT} — read a full note with the read tool on <vault>/<rel>; re-search: novahiz second-memory search "<terms>".`
      ];
      return { lines, newCount };
    } catch (error) {
      void log("info", `vault auto-consult failed: ${String(error).slice(0, 200)}`);
      return { lines: [], newCount: 0 };
    }
  };

  // V1 `config` hook → MCP transform. Audit 2026-10-08 : le transform partait
  // APRES l'attente du spawn `providers --mcp-json` (~0,5-1s) et arrivait trop
  // tard — aucun serveur lié, aucun avertissement au log. Le trio runtime part
  // donc en premier, avant toute await ; le catalogue compose en second
  // transform (les transforms se cumulent dans leur domaine). Les callbacks
  // restent synchrones et sans effet de bord un seul. En pratique la config
  // statique de l'installateur porte deja les entrees : editor.get(id) les
  // saute, sans doublon.
  if (!DISABLED) {
    try {
      await ctx.mcp.transform((editor) => {
        // A server configured by the user wins over the catalog registration.
        // Audit 2026-09-25 (P2): novahiz-scan joined the hard-coded trio — when
        // `providers --mcp-json` fails, argus must not vanish from the harness.
        if (!editor.get("novahiz-core")) {
          editor.set("novahiz-core", { type: "local", command: [NODE, join(HOME, "mcp", "novahiz-tools", "index.mjs")], timeout: MCP_TIMEOUT });
        }
        // The gate is its own server since the extraction: same fallback rule.
        if (!editor.get("novahiz-gate")) {
          editor.set("novahiz-gate", { type: "local", command: [NODE, join(HOME, "mcp", "novahiz-gate", "index.mjs")], timeout: MCP_TIMEOUT });
        }
        if (!editor.get("novahiz-scan")) {
          editor.set("novahiz-scan", { type: "local", command: [NODE, join(HOME, "mcp", "argus", "src", "cli.mjs")], timeout: MCP_TIMEOUT });
        }
        // Studio video (2026-12-19): written statically by the installer and
        // also carried by providers --mcp-json; this fallback keeps it
        // reachable when that catalog command fails.
        if (!editor.get("novahiz-studio")) {
          editor.set("novahiz-studio", { type: "local", command: [NODE, join(HOME, "mcp", "novahiz-studio", "index.mjs")], timeout: MCP_TIMEOUT });
        }
      });
      const providers = await run(["providers", "--mcp-json"]);
      const entries: Record<string, unknown> = {};
      if (providers.status === 0 && providers.stdout.trim().length > 0) {
        try {
          Object.assign(entries, JSON.parse(providers.stdout) as Record<string, unknown>);
        } catch {
          await log("warn", "Providers returned invalid JSON, MCP auto-register skipped");
        }
      } else if (providers.status !== 0) {
        await log("warn", `Providers command failed (exit ${providers.status}), MCP auto-register skipped`);
      }
      if (Object.keys(entries).length > 0) {
        await ctx.mcp.transform((editor) => {
          for (const [id, raw] of Object.entries(entries)) {
            if (editor.get(id)) continue;
            const entry = raw as { type?: unknown; command?: unknown; url?: unknown; enabled?: unknown };
            // V2 replaced `enabled` with `disabled`: an explicit `enabled: false`
            // is carried across instead of silently flipping the server on.
            const disabled = entry.enabled === false ? { disabled: true as const } : {};
            if (entry.type === "remote" && typeof entry.url === "string") {
              editor.set(id, { type: "remote", url: entry.url, timeout: MCP_TIMEOUT, ...disabled });
            } else if (
              entry.type === "local" &&
              Array.isArray(entry.command) &&
              entry.command.every((part) => typeof part === "string")
            ) {
              editor.set(id, { type: "local", command: entry.command as string[], timeout: MCP_TIMEOUT, ...disabled });
            }
          }
        });
      }
    } catch (error) {
      await log("warn", `MCP registration failed: ${String(error).slice(0, 200)}`);
    }
  }

  // V1 `event` hook → subscription on the public event stream, aborted from the
  // cleanup function returned by setup.
  const events = new AbortController();
  void (async () => {
    try {
      for await (const event of ctx.event.subscribe({ signal: events.signal })) {
        if (event.type === "session.execution.succeeded") {
          // Measured 2026-10-29: this harness emits `session.execution.succeeded`
          // at the end of a run and never emits `session.idle` — the original
          // trigger was a name that simply does not exist, which is why the
          // trace never appeared. `session.idle` is kept as a secondary trigger
          // for harnesses that do emit it; the CLI throttles per session, so a
          // double trigger costs one process at most every ten minutes.
          // Fail-open: never block idle; skip when disabled or nothing pending.
          try {
            const rawData = (event.data ?? {}) as Record<string, unknown>;
            const nested = (rawData.session ?? {}) as { id?: unknown };
            const sessionID =
              (typeof rawData.sessionID === "string" ? rawData.sessionID : undefined) ??
              (typeof nested.id === "string" ? nested.id : undefined) ??
              (event as { properties?: { sessionID?: string } }).properties?.sessionID;
            const envelope = event as { location?: { directory?: string } };
            const traceCwd = traceDirectory({
              eventDirectory: envelope.location?.directory,
              remembered: sessionID ? sessionDirs.get(sessionID) : undefined,
              contextDirectory: (ctx as { directory?: string }).directory
            });
            if (!traceCwd) {
              // No project to attach the trace to: skip it. Writing into the
              // plugin's own cwd is how the line ended up in the user home.
              recordEventType(event);
            } else {
              if (autoDocsEnabled(traceCwd)) {
                const state = readState(traceCwd);
                if (state.dirty || state.pending.length > 0) {
                  const child = spawn(NODE, [CLI, "autodocs", "--flush"], {
                    cwd: traceCwd,
                    stdio: "ignore",
                    timeout: RUN_TIMEOUT_MS,
                    windowsHide: true
                  });
                  child.on("error", () => undefined);
                  child.unref();
                }
              }
              // End-of-session trace: one throttled line about what moved in this
              // session, so the next one does not have to reconstruct it. The CLI
              // owns the throttle and the format; nothing is written to the vault.
              // A missing id still writes a trace, attributed to no session
              // instead of to none at all.
              const traceArgs = ["second-memory", "suggest", "--record"];
              if (typeof sessionID === "string" && sessionID.length > 0) traceArgs.push("--session", sessionID);
              const trace = spawn(NODE, [CLI, ...traceArgs], {
                cwd: traceCwd,
                stdio: "ignore",
                timeout: RUN_TIMEOUT_MS,
                windowsHide: true
              });
              trace.on("error", () => undefined);
              trace.unref();
            }
          } catch {
            // fail-open
          }
        } else if (event.type === "session.created") {
          // The only event that carries the project directory in `data`.
          try {
            const data = (event.data ?? {}) as { sessionID?: unknown; location?: { directory?: unknown } };
            const id = typeof data.sessionID === "string" ? data.sessionID : "";
            const directory = data.location?.directory;
            if (id.length > 0 && typeof directory === "string" && directory.length > 0) {
              sessionDirs.set(id, directory);
            }
          } catch {
            // fail-open
          }
        } else if (event.type === "session.deleted") {
          const sessionID = event.data?.sessionID;
          if (sessionID) {
            void releaseAutoMcp(sessionID);
            forget(sessionID);
          }
        } else if (event.type === "session.model.selected") {
          // A new model means a new context window: the cached limit belongs
          // to the previous one, and keeping it would size the compaction
          // threshold on the wrong window. Re-resolve, then re-decide with the
          // usage already known for this session.
          const sessionID = (event.data as { sessionID?: unknown } | undefined)?.sessionID;
          if (isValidSessionId(sessionID)) {
            contextLimitBySession.delete(sessionID);
            void maybeCompact(sessionID);
          }
        } else if (event.type === "session.step.ended") {
          // Auto-compaction trigger: the per-step usage is the only honest
          // measure of how full the window is. `session.usage.updated` carries
          // the session's CUMULATIVE consumption (it only climbs, cache
          // included), so feeding it here triggered on total spend and never
          // re-armed after a compaction. The decision stays pure
          // (src/compaction.ts); the adapter only keeps the state.
          const data = (event.data ?? {}) as { sessionID?: unknown; tokens?: unknown; finish?: unknown };
          if (isValidSessionId(data.sessionID) && data.tokens && typeof data.tokens === "object") {
            const sessionID = data.sessionID;
            // The resume block injected after the previous compaction was in
            // this step's request: drop it before deciding anything else.
            dropResumeBlock(sessionID);
            // A step that ended waiting for tool results (`finish:
            // "tool-calls"`) is not a boundary: compacting there would cut
            // the call's own result. Any other finish, or none on an older
            // harness, counts as a boundary.
            boundaryBySession.set(sessionID, data.finish !== "tool-calls");
            usageBySession.set(sessionID, data.tokens as UsageTokens);
            void maybeCompact(sessionID);
          }
        } else {
          recordEventType(event);
        }
      }
    } catch {
      // stream closed while the plugin unloads
    }
  })();

  // V1 `chat.message` → prompt admission hook.
  await ctx.session.hook("prompt", async (event) => {
    ensureProjectMemory(process.cwd());
    if (DISABLED) return;
    const sessionID = event.sessionID;
    try {
      if (!isValidSessionId(sessionID)) return;
      touch(sessionID);
      const text = (event.prompt?.text ?? "").trim();
      if (text.length === 0) return;

      // A resume prompt the adapter sent itself after a compaction: keep the
      // previous classification and enforcement block. Re-classifying this
      // text would replace the task's categories with those of a synthetic
      // sentence and relax the gate mid-task.
      if (text.startsWith(RESUME_MARKER)) {
        await log("info", "auto-resume prompt admitted; previous classification kept");
        return;
      }
      // A real user prompt takes the session back: cancel a pending resume and
      // give the next auto-compaction a fresh budget.
      autoResumePending.delete(sessionID);
      resumeAttemptsBySession.delete(sessionID);

      // Prompt rewriter: translate non-English prompts to optimized English
      // before classification. Responses always match the user's language.
      const rewrite = rewritePrompt(text);
      const classifyText = rewrite.rewritten;
      if (rewrite.wasRewritten) {
        // Audit 2026-09-25 (privacy): log the language and size, never the
        // prompt content — opencode logs land on disk in cleartext.
        await log("info", `Prompt rewritten: ${rewrite.sourceLanguage} → English (${classifyText.length} chars)`);
      }

      // P0-B: the prompt travels on stdin. On argv it allowed option
      // injection (--home), broke past the Windows 32k limit, and was
      // readable in the process list.
      const result = await run(["classify", "--stdin", "--session", sessionID], classifyText);
      if (result.status !== 0) {
        classifyFailedBySession.set(sessionID, `classify exit ${result.status}`);
        await log("warn", `Classify failed (exit ${result.status}), gate tool calls refused for this session: ${result.stderr.trim().slice(0, 200)}`);
        return;
      }
      let parsed: {
        categories?: { id: string }[];
        primary?: string | null;
        requiredSkills?: string[];
        enforcedSkills?: string[];
        providers?: string[];
        continuedFrom?: string;
        inheritedFrom?: string;
        lowConfidence?: boolean;
        supersededCategories?: string[];
        roadmaps?: { id: string; steps: { label: string; kind: string; requireSkills?: string[] }[] }[];
      };
      try {
        parsed = JSON.parse(result.stdout) as typeof parsed;
      } catch {
        classifyFailedBySession.set(sessionID, "classify returned invalid JSON");
        await log("warn", "Classify returned invalid JSON, gate tool calls refused for this session");
        return;
      }
      // M5: the `as` cast is compile-time only — validate the shape at runtime
      // so a malformed classify response cannot silently disable enforcement.
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.categories)) {
        classifyFailedBySession.set(sessionID, "classify returned an unexpected structure");
        await log("warn", "Classify returned unexpected structure, gate tool calls refused for this session");
        return;
      }
      classifyFailedBySession.delete(sessionID);
      const categories = (parsed.categories ?? []).map((entry) => entry.id);
      categoriesBySession.set(sessionID, categories);
      // P1-4: the gate takes the last prompt as its tier seed via --prompt even
      // when memory auto is off — set unconditionally, not inside MEMORY_AUTO.
      // A trivial follow-up ("continue") inherits the previous task's prompt:
      // using the literal "continue" here would retier the session as trivial
      // and skip the roadmap the classify call just restored.
      const effectivePrompt = parsed.continuedFrom ?? text;
      // Audit 2026-12-04 : le gate hache ce prompt pour retrouver le commit de
      // sélection. Le tronquer à 300 caractères rendait l'empreinte incomparable
      // avec celle de novahiz_skills_status et rendait la sélection advisory
      // inopérante. On garde la limite de la spec (200k), pas 300.
      lastPromptBySession.set(sessionID, effectivePrompt.slice(0, 200_000));
      // Spawns independants lances ensemble : chaque appel CLI coute ~300 ms a
      // froid (mesure du plugin), en sequence ils s'additionnaient au prompt.
      // En parallele, c'est le plus lent qui decide. Les valeurs sont
      // consommees plus bas dans le meme ordre qu'avant.
      // `handled` pose un gestionnaire des la creation : une promesse lancee tot
      // et attendue plus tard ne doit pas remonter en rejet non gere entre-temps
      // (le rejet d'origine reste propage a l'await).
      const handled = <T,>(promise: Promise<T>): Promise<T> => {
        promise.catch(() => undefined);
        return promise;
      };
      const ledgerPromise = handled(run(["task", "current", "--session", sessionID]));
      const autoReadPromise = handled(MEMORY_AUTO ? buildAutoRead(sessionID, text) : Promise.resolve({ lines: [] as string[], newCount: 0 }));
      const vaultReadPromise = handled(MEMORY_AUTO ? buildVaultRead(sessionID, text) : Promise.resolve({ lines: [] as string[], newCount: 0 }));
      const credentialsPromise = handled(process.env.NOVAHIZ_CRED_AUTO !== "off" ? buildCredentialRead() : Promise.resolve([] as string[]));
      const mcpDemandPromise = handled(autoMcpDemand(sessionID, text));
      const primary = parsed.primary ?? categories[0] ?? null;
      const enforced = parsed.enforcedSkills ?? [];
      const required = parsed.requiredSkills ?? [];
      const suggested = required.filter((skill) => !enforced.includes(skill));
      const roadmap = (parsed.roadmaps ?? [])[0];
      const providers = parsed.providers ?? [];
      const lines = [
        "[Novahiz enforcement]",
        `Categories detected: ${categories.join(", ") || "none"}${primary ? ` (primary: ${primary})` : ""}`
      ];
      if (parsed.continuedFrom) {
        lines.push(`Continuing the previous task: ${parsed.continuedFrom.slice(0, 160)}`);
      }
      if (parsed.inheritedFrom) {
        lines.push(`Follow-up with its own domain; previous context kept as secondary: ${parsed.inheritedFrom.slice(0, 160)}`);
      }
      if (parsed.lowConfidence) {
        lines.push("Low classification confidence — ask the user before locking the plan on this verdict.");
      }
      lowConfidenceBySession.set(sessionID, parsed.lowConfidence === true);
      if (parsed.supersededCategories?.length) {
        lines.push(`Roadmap precedence: ${parsed.supersededCategories.join(", ")} superseded by ${primary ?? "the domain category"} (no skills imposed).`);
      }
      if (rewrite.sourceLanguage !== "en") {
        lines.push(`User language: ${rewrite.sourceLanguage} — respond in this language, not English.`);
      }
      if (roadmap) {
        lines.push(`Roadmap ${roadmap.id}:`);
        roadmap.steps.forEach((step, index) => {
          const skills = step.requireSkills?.length ? ` (${step.requireSkills.join(", ")})` : "";
          lines.push(`  ${index + 1}. [${step.kind}] ${step.label}${skills}`);
        });
      }
      if (enforced.length > 0) lines.push(`Required skills (roadmap): ${enforced.join(", ")}`);
      // Le paragraphe de commit ne sert que s'il y a des skills droppables :
      // sans skill suggérée, tout ce qui est requis est obligatoire et le
      // texte est du bruit fixe repete a chaque requete.
      if (suggested.length > 0) {
        lines.push(
          `Advisory roadmap skills may be skipped only by calling novahiz_skills_commit({ selected, dropped: [{ skill, reason }], fingerprint, session: "${sessionID}" }) with values from novahiz_skills_status({ prompt: <rewritten prompt>, category, session: "${sessionID}" }). Every omitted advisory skill needs a reason. Skills required by a gate rule are mandatory and cannot be dropped. Without a valid commit the gate keeps every requirement.`
        );
      }
      if (suggested.length > 0) lines.push(`Suggested skills: ${suggested.join(", ")}`);
      if (providers.length > 0) lines.push(`Tools for this task: ${providers.join(", ")}`);
      const updateNotice = readUpdateNotice();
      if (updateNotice) lines.push(updateNotice);
      maybeRefreshUpdateCache();
      const ledger = await ledgerPromise;
      if (ledger.status === 0 && ledger.stdout.trim().length > 0) {
        try {
          const state = JSON.parse(ledger.stdout) as { task?: unknown; summary?: string[] };
          if (state.task && Array.isArray(state.summary) && state.summary.length > 0) lines.push(...state.summary);
        } catch {
          await log("warn", "Ledger state is invalid JSON, enforcement injected without the task summary");
        }
      }
      lines.push("The gate blocks edit/write/patch/apply_patch/bash/shell until the required skills are loaded via skill({id:\"...\"}). A shell command is exempt only when it is provably read-only: one command (status/log/diff/ls/Get-Content/...) and no pipe, ';', '&', '>', backtick, newline or $(...) - split a chained command into separate calls instead of joining it.");
      lines.push("The gate is content-aware: novahiz-humanizer, ui-slop-remover and ui-craft-rules are required only on frontend design tasks (R13), and impeccable on the same design selectors (R14).");
      lines.push("Config edited = opencode restart required (config read at import).");
      lines.push("Memory lives in project-memory/ under the project root (cwd): index.json + fixed-size slots (8000 chars / 200 lines) with compact → archive → new-slot rotation. Use the MCP memory_* tools: memory_search to find relevant slots first, then memory_get to read, memory_write to append, memory_update to correct, memory_archive to retire.");
      // S-AUTO (R1-R3): a chaque prompt, injection du chunk de resumes
      // (fenetre anti-repetition persistante — le bloc est reconstruit a
      // chaque prompt, donc le chunk entier est re-emis: un resume deja
      // vu ne repart pas de zero, il reste dans le contexte) puis des
      // directives posees (T3/T4) qui survivent au rebuild. buildAutoRead
      // est sans effet si memory auto est coupee.
      if (MEMORY_AUTO) {
        const auto = await autoReadPromise;
        // Ligne de synthese inconditionnelle: elle prouve en E2E que le
        // chemin lecture a tourne, y compris quand il ressort vide.
        await log("info", `memory auto-read prompt: ${auto.lines.length} line(s), ${auto.newCount} new`);
        lines.push(...auto.lines);
        // V-AUTO: bloc vault second-memory — meme contrat que les resumes :
        // reconstruit a chaque prompt, fenetre persistante entre deux
        // consultations, log inconditionnel pour prouver la consultation.
        const vault = await vaultReadPromise;
        await log("info", `vault auto-consult prompt: ${vault.lines.length} line(s), ${vault.newCount} new`);
        lines.push(...vault.lines);
        summaryChunkBySession.set(sessionID, [...auto.lines, ...vault.lines]);
        const directives = directivesBySession.get(sessionID) ?? [];
        lines.push(...directives);
      }
      // C-AUTO: independant du kill-switch de la memoire automatique (un projet
      // sans slot memory.auto garde ses identifiants consultables). Le bloc est
      // vide quand aucun slot "credentials" n'existe: aucun coût supplémentaire.
      if (process.env.NOVAHIZ_CRED_AUTO !== "off") {
        const credentials = await credentialsPromise;
        if (credentials.length > 0) {
          await log("info", `credentials index injected: ${credentials.length - 2} row(s)`);
          lines.push(...credentials);
        }
      }
      // MCP demand (2026-12-22): servers enabled for this prompt become
      // available on the next request; the line tells the model to use them.
      const mcpLines = await mcpDemandPromise;
      if (mcpLines.length > 0) {
        await log("info", `mcp demand: ${mcpLines.length} server(s) enabled`);
        lines.push(...mcpLines);
      }
      enforcementBySession.set(sessionID, lines.join("\n"));
    } catch (error) {
      classifyFailedBySession.set(sessionID, "prompt hook error");
      await log("warn", `prompt hook failed, gate tool calls refused for this session: ${String(error).slice(0, 200)}`);
      return;
    }
  });

  // V1 `experimental.chat.system.transform` → model-context hook.
  await ctx.session.hook("context", async (event) => {
    if (DISABLED) return;
    try {
      const block = enforcementBySession.get(event.sessionID);
      if (!block) return;
      // The system array can still hold the block from a previous request:
      // pushing again duplicated "[Novahiz enforcement]" once per request.
      // Drop every stale copy, then inject exactly one fresh block.
      for (let i = event.system.length - 1; i >= 0; i--) {
        const entry = event.system[i];
        if (entry && entry.type === "text" && typeof entry.text === "string" && entry.text.startsWith("[Novahiz enforcement]")) {
          event.system.splice(i, 1);
        }
      }
      event.system.push({ type: "text", text: block });
    } catch (error) {
      await log("warn", `system.transform hook failed: ${String(error).slice(0, 200)}`);
    }
  });

  // Auto-compaction (when) + handover (what): the trigger reads real usage,
  // the handover is written whenever the harness compacts. Pure logic in
  // src/compaction.ts; this block only holds state and calls the harness.
  const compaction =
    ["off", "0", "false", "no", "disabled"].includes((process.env.NOVAHIZ_COMPACTION ?? "").toLowerCase())
      ? null
      : await loadCompaction();
  const compactionOptions: { at?: number; rearm?: number; minTokens?: number; mustAt?: number } = {};
  const atOption = Number.parseFloat(process.env.NOVAHIZ_COMPACTION_AT ?? "");
  const rearmOption = Number.parseFloat(process.env.NOVAHIZ_COMPACTION_REARM ?? "");
  const minOption = Number.parseInt(process.env.NOVAHIZ_COMPACTION_MIN_TOKENS ?? "", 10);
  const mustAtOption = Number.parseFloat(process.env.NOVAHIZ_COMPACTION_MUST_AT ?? "");
  if (Number.isFinite(atOption)) compactionOptions.at = atOption;
  if (Number.isFinite(rearmOption)) compactionOptions.rearm = rearmOption;
  if (Number.isFinite(minOption)) compactionOptions.minTokens = minOption;
  if (Number.isFinite(mustAtOption)) compactionOptions.mustAt = mustAtOption;
  // After a compaction the session must continue the task, not stop and wait
  // for the user to relaunch it. On by default; the budget bounds a loop.
  const resumeEnabled = !["off", "0", "false", "no", "disabled"].includes(
    (process.env.NOVAHIZ_COMPACTION_RESUME ?? "").toLowerCase()
  );
  const resumeMaxOption = Number.parseInt(process.env.NOVAHIZ_COMPACTION_RESUME_MAX ?? "", 10);
  const resumeMax = Number.isFinite(resumeMaxOption) && resumeMaxOption >= 0 ? resumeMaxOption : 2;

  async function resolveContextLimit(sessionID: string): Promise<number | null> {
    try {
      const session = await ctx.session.get({ sessionID });
      const ref = (session as { model?: { providerID?: string; id?: string } }).model;
      if (!ref?.providerID || !ref.id) return null;
      const models = await ctx.model.list();
      const found = models.data.find(
        (model) => model.providerID === ref.providerID && (model.id === ref.id || model.modelID === ref.id)
      );
      return found?.limit?.context ?? null;
    } catch {
      return null;
    }
  }

  async function maybeCompact(sessionID: string): Promise<void> {
    if (DISABLED || !compaction || compactionInFlight.has(sessionID)) return;
    let limit = contextLimitBySession.get(sessionID);
    if (limit === undefined) {
      limit = await resolveContextLimit(sessionID);
      contextLimitBySession.set(sessionID, limit);
    }
    const decision = compaction.compactionDecision({
      limitContext: limit,
      tokens: usageBySession.get(sessionID),
      armed: compactionArmedBySession.get(sessionID) ?? true,
      boundary: boundaryBySession.get(sessionID) ?? true,
      options: compactionOptions
    });
    if (decision.action === "rearm") {
      compactionArmedBySession.set(sessionID, true);
      return;
    }
    if (decision.action !== "compact") return;
    // Disarm before asking: one compaction per crossing, even if the request
    // is slow or fails (a failure re-arms below so the next update retries).
    compactionArmedBySession.set(sessionID, false);
    compactionInFlight.add(sessionID);
    if (resumeEnabled) autoResumePending.add(sessionID);
    compactReasonBySession.set(sessionID, decision.reason);
    try {
      await ctx.session.compact({ sessionID });
      await log("info", `auto-compaction requested: ${decision.reason}`);
    } catch (error) {
      autoResumePending.delete(sessionID);
      compactReasonBySession.delete(sessionID);
      compactionArmedBySession.set(sessionID, true);
      await log("warn", `auto-compaction failed: ${String(error).slice(0, 200)}`);
    } finally {
      compactionInFlight.delete(sessionID);
    }
  }

  /**
   * Drop the resume block from the enforcement block once a step has ended:
   * the block is meant for one model request only and would otherwise stack
   * copy after copy on every compaction of a long session.
   */
  function dropResumeBlock(sessionID: string): void {
    const resume = resumeBlockBySession.get(sessionID);
    if (!resume) return;
    resumeBlockBySession.delete(sessionID);
    const current = enforcementBySession.get(sessionID);
    if (!current) return;
    const marker = `\n${resume}`;
    if (current.includes(marker)) enforcementBySession.set(sessionID, current.replace(marker, ""));
  }

  /** Replace any previous resume block with this compaction's block. */
  function attachResumeBlock(sessionID: string, resume: string): void {
    dropResumeBlock(sessionID);
    const block = enforcementBySession.get(sessionID) ?? "[Novahiz enforcement]";
    enforcementBySession.set(sessionID, `${block}\n${resume}`);
    resumeBlockBySession.set(sessionID, resume);
  }

  /** Defensive flattening of the request messages: never throws on a shape. */
  function flattenRequestMessages(messages: unknown): Array<{ role: string; text: string; tools: string[] }> {
    if (!Array.isArray(messages)) return [];
    const out: Array<{ role: string; text: string; tools: string[] }> = [];
    for (const message of messages) {
      if (!message || typeof message !== "object") continue;
      const record = message as { role?: unknown; content?: unknown };
      const role = typeof record.role === "string" ? record.role : "?";
      const parts = Array.isArray(record.content) ? record.content : [record.content];
      let text = "";
      const tools: string[] = [];
      for (const part of parts) {
        if (typeof part === "string") {
          text += `${part}\n`;
          continue;
        }
        if (!part || typeof part !== "object") continue;
        const piece = part as { type?: unknown; text?: unknown; toolName?: unknown; name?: unknown };
        if (typeof piece.text === "string") text += `${piece.text}\n`;
        if (piece.type === "tool-call" || piece.type === "tool_use") {
          tools.push(String(piece.toolName ?? piece.name ?? "tool"));
        }
      }
      out.push({ role, text, tools });
    }
    return out;
  }

  // S-AUTO (T4 + R4): a chaque compaction, on pose la directive de synthese
  // (une fois par session, elle survit au rebuild du prompt suivant) et on
  // recharge le chunk de resumes — le chunk precedent est retire du bloc puis
  // remplace par sa version fraiche (recherche sur le dernier prompt), jamais
  // duplique.
  // P-COMPACT: chaque compaction laisse aussi un handover identifie sur disque
  // et un bloc de reprise court, injecte par le hook context suivant.
  await ctx.session.hook("compaction", async (event) => {
    try {
      const sessionID = (event as unknown as { sessionID?: unknown }).sessionID;
      if (!isValidSessionId(sessionID)) return;
      touch(sessionID);
      if (compaction) {
        const tokens = usageBySession.get(sessionID);
        const before = compaction.contextTokens(tokens);
        const triggerReason = compactReasonBySession.get(sessionID);
        compactReasonBySession.delete(sessionID);
        const handover = compaction.buildHandover({
          session: sessionID,
          reason: triggerReason ?? "compaction manuelle ou externe (aucun seuil du plugin franchi)",
          limitContext: contextLimitBySession.get(sessionID) ?? null,
          tokensBefore: before > 0 ? before : null,
          messages: flattenRequestMessages((event as { messages?: unknown }).messages),
          next: lastPromptBySession.get(sessionID) ?? null
        });
        const written = compaction.writeHandover(compaction.handoverDir(ctx.location.directory), handover);
        const resume = compaction.renderResumeBlock(handover, written.path);
        attachResumeBlock(sessionID, resume);
        await log("info", `compaction handover ${handover.id} written to ${written.path}`);
        // Auto-resume: a compaction triggered by the threshold must continue
        // the task instead of ending the turn. Only an auto-triggered
        // compaction carries the pending flag; a manual /compact never resumes
        // on its own. The prompt is queued after this hook returns, so
        // admission never runs while the compaction holds the session.
        if (autoResumePending.delete(sessionID)) {
          const attempts = resumeAttemptsBySession.get(sessionID) ?? 0;
          const decision = compaction.buildResumePrompt({
            handover,
            path: written.path,
            task: lastPromptBySession.get(sessionID) ?? null,
            attempts,
            max: resumeMax,
            enabled: resumeEnabled
          });
          if (decision.action === "resume") {
            resumeAttemptsBySession.set(sessionID, attempts + 1);
            setTimeout(() => {
              void ctx.session
                // `steer`, pas `queue` : une livraison `queue` attend que le tour
                // soit fini, donc le prompt de reprise restait en attente jusqu'a
                // la fin de la tache au lieu de la continuer. `steer` l'injecte
                // dans le tour en cours a la prochaine etape.
                .prompt({ sessionID, text: decision.text, delivery: "steer" })
                .then(() => log("info", `auto-resume steered: ${decision.reason}`))
                .catch((error) => log("warn", `auto-resume failed: ${String(error).slice(0, 200)}`));
            }, 250);
          } else {
            await log("info", `auto-resume skipped: ${decision.reason}`);
          }
        }
      }
      if (MEMORY_AUTO) {
        if (MEMORY_AUTO.write.compaction) {
          const posted = appendDirective(
            sessionID,
            "Context compacted — synthesis directive (T4): persist to project-memory (memory_write) the facts from the compacted context that must survive (decisions, proofs, next steps), if not already written."
          );
          if (posted) void log("info", "compaction synthesis directive posted (T4)");
        }
        if (MEMORY_AUTO.read.postCompaction) {
          const query = lastPromptBySession.get(sessionID) ?? "session";
          const auto = await buildAutoRead(sessionID, query);
          if (auto.lines.length > 0) {
            const previous = new Set(summaryChunkBySession.get(sessionID) ?? []);
            const block = enforcementBySession.get(sessionID) ?? "[Novahiz enforcement]";
            const kept = block.split("\n").filter((line) => !previous.has(line));
            enforcementBySession.set(sessionID, [...kept, ...auto.lines].join("\n"));
            summaryChunkBySession.set(sessionID, auto.lines);
            void log("info", `memory auto-read re-injected post-compaction: ${auto.lines[0]}`);
          }
        }
      }
    } catch (error) {
      await log("warn", `compaction hook failed: ${String(error).slice(0, 200)}`);
    }
  });

  // V1 `tool.execute.before` → tool hook. Throwing denies the tool call.
  await ctx.tool.hook("execute.before", async (event) => {
    try {
      const tool = event.tool.toLowerCase();
      const gated = !DISABLED && GATE_TOOLS.has(tool);
      // P0-B: an invalid session ID must not bypass the gate. Gate tools and
      // skill loads are refused; tools that need no enforcement still pass.
      if (!isValidSessionId(event.sessionID)) {
        if (gated || (!DISABLED && tool === "skill")) {
          throw new Error(
            `Novahiz gate blocked ${event.tool}: invalid session ID — loaded skills cannot be tracked. Fix the session or set NOVAHIZ_GATE=off to disable.`
          );
        }
        return;
      }
      touch(event.sessionID);
      const loaded = await loadedFor(event.sessionID);

      if (tool === "skill") {
        // V2 regression fix: opencode's skill tool carries the identifier
        // under `id` in execute.before input. Reading only name/skill made
        // every load silently unrecorded — GATE RELOAD could never succeed.
        // name/skill stay as fallbacks for older harness argument shapes.
        const args = event.input as { id?: unknown; name?: unknown; skill?: unknown } | undefined;
        const raw = args?.id ?? args?.name ?? args?.skill;
        if (raw !== undefined && raw !== null && typeof raw !== "string") {
          throw new Error("Novahiz gate blocked the skill load: the skill name must be a string.");
        }
        const name = typeof raw === "string" ? raw.trim() : "";
        // P0-B: no commas or spaces — the gate re-splits --loaded on commas,
        // so a loose name could inject extra "loaded" skills.
        if (name.length > 0 && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name)) {
          throw new Error(`Novahiz gate blocked the skill load: invalid skill name "${name.slice(0, 64)}".`);
        }
        if (name.length > 0) {
          // P0-B: record only after session-load validated the name against
          // the installed index — an unverified name never counts as loaded.
          // H3 stays: failures are surfaced in the log instead of vanishing,
          // with the exit code — a bare empty reason hid real failures.
          // A-RETRY (2026-09-13): a transient failure (observed SQLite
          // contention) once left a genuinely loaded skill unrecorded, so the
          // very next identical edit hit the same block again: retry once
          // before declaring it "not recorded". Recorded state only records
          // what the agent already holds in memory, and the write is
          // idempotent (INSERT ... ON CONFLICT DO NOTHING), so a second
          // attempt cannot loosen anything; when both attempts fail, behaviour
          // is unchanged - the warning is logged and `loaded` is left alone.
          await serializedSkill(event.sessionID, async () => {
            let loadResult = await run(["session-load", "--session", event.sessionID, "--skill", name]);
            if (loadResult.status !== 0) {
              loadResult = await run(["session-load", "--session", event.sessionID, "--skill", name]);
            }
            if (loadResult.status !== 0) {
              await log("warn", `session-load failed for skill ${name} (exit ${loadResult.status}) after retry, not recorded: ${(loadResult.stderr || loadResult.stdout || "").trim().slice(0, 200)}`);
            } else {
              loaded.add(name);
            }
          });
        }
        return;
      }

      if (!gated) return;
      // P0-B: a failed classify would empty the session categories and
      // neutralize the prompt-scoped rules — refuse instead of failing open.
      const classifyFailure = classifyFailedBySession.get(event.sessionID);
      if (classifyFailure) {
        throw new Error(
          `Novahiz gate blocked ${event.tool}: prompt classification failed (${classifyFailure}). Fix the install (run "novahiz sync", check catalog/) and send a new message, or set NOVAHIZ_GATE=off to disable.`
        );
      }

      const categories = categoriesBySession.get(event.sessionID) ?? [];
      // Served by the warm gate daemon; the result shape and every rule below
      // are unchanged, so a daemon failure still lands on the fail-closed path.
      const gateArgs = [
        "gate",
        "--tool",
        event.tool,
        "--args-stdin",
        "--categories",
        categories.join(","),
        "--loaded",
        [...loaded].join(","),
        "--session",
        event.sessionID,
        // P1-1/P1-4: frozen tool list + last prompt as tier seed — the CLI
        // must not re-read a possibly edited gate.tools from the config, and
        // the tier must see the prompt even when categories arrive empty.
        "--tools",
        [...GATE_TOOLS].join(","),
        "--prompt",
        lastPromptBySession.get(event.sessionID) ?? "",
        ...(lowConfidenceBySession.get(event.sessionID) ? ["--low-confidence"] : [])
      ];
      const gateInput = (() => {
        try {
          return JSON.stringify(event.input ?? {});
        } catch (error) {
          throw new Error(`Novahiz gate blocked ${event.tool}: could not serialize tool args (${String(error)}).`);
        }
      })();
      let result = await runGate(gateArgs, gateInput);
      // A broken daemon must not condemn the session: one shot through the CLI,
      // then decide on that answer. Still fail-closed if both fail.
      if (result.spawnError) {
        await log("warn", `Gate daemon unavailable (${result.spawnError}); retrying once through the one-shot CLI`);
        result = await run(gateArgs, gateInput);
      }

      // H2: fail-closed — an unavailable gate denies the tool call instead of
      // silently bypassing enforcement. NOVAHIZ_GATE=off remains the escape hatch.
      if (result.spawnError) {
        await log("warn", `Gate unavailable, denying the tool call: ${result.spawnError}`);
        throw new Error(
          `Novahiz gate blocked ${event.tool}: gate unavailable (${result.spawnError}). Fix the install (run sync, check catalog/) or set NOVAHIZ_GATE=off to disable.`
        );
      }
      if (result.status === 2) {
        // Gate reload: a structured denial becomes an executable directive
        // (load the named skills, retry the same call, resume the task).
        // Counting identical denials turns a failed reload into a diagnosis
        // instead of an infinite retry loop. The denial itself still stands
        // until the gate CLI sees the skills — nothing is granted here.
        const failure = parseGateFailure(result.stdout);
        if (failure) {
          const key = `${event.sessionID}|${failure.tool}|${[...failure.missingSkills].sort().join(",")}`;
          const attempt = (repairAttemptsBySession.get(key) ?? 0) + 1;
          repairAttemptsBySession.set(key, attempt);
          throw new Error(buildRepairDirective(failure, attempt, { loaded: [...loaded] }));
        }
        throw new Error(`Novahiz gate blocked ${event.tool}.\n${result.stdout}`);
      }
      if (result.status !== 0) {
        throw new Error(
          `Novahiz gate unavailable (exit ${result.status}). Fix the install (run sync, check catalog/) or set the escape variable to disable.\n${result.stderr}`
        );
      }
      // R6: surface the ledger review signal as an actionable directive. It is
      // injected once per session into the enforcement block, so the agent can
      // reconcile with novahiz_task action=review instead of ignoring a warning
      // it never saw. Fail-open: a parse issue never blocks the tool call.
      const reviewDirective = reviewDirectiveFromGate(result.stdout);
      if (reviewDirective) appendDirective(event.sessionID, reviewDirective);
      // The call is allowed: the repair converged — drop this session's
      // denial counters so the next task starts a fresh cycle.
      const allowedPrefix = `${event.sessionID}|${event.tool.toLowerCase()}|`;
      for (const key of repairAttemptsBySession.keys()) {
        if (key.startsWith(allowedPrefix)) repairAttemptsBySession.delete(key);
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Novahiz gate")) throw error;
      // H2: fail-closed — unknown gate errors deny, they never bypass.
      await log("warn", `Gate error, denying the tool call as precaution: ${String(error)}`);
      throw new Error(`Novahiz gate blocked ${event.tool}: internal gate error. Set NOVAHIZ_GATE=off to disable.`);
    }
  });

  // V1 `tool.execute.after` → tool hook. Session state only, never fails.
  await ctx.tool.hook("execute.after", async (event) => {
    // Fail-open: mark major paths only; never break the tool result.
    try {
      const tool = event.tool.toLowerCase();

      // LOT 2 : mode résumé opt-in de skill() (NOVAHIZ_SKILL_SUMMARY=1). Le
      // suivi des skills chargées (execute.before) n'est pas touché : seul le
      // texte rendu au modèle est résumé, avec le pointeur vers le fichier.
      // Opt-in parce qu'une règle obligatoire peut vivre dans le corps.
      if (
        tool === "skill" &&
        event.status === "completed" &&
        ["1", "true", "yes", "on"].includes((process.env.NOVAHIZ_SKILL_SUMMARY ?? "").toLowerCase())
      ) {
        const args = (event.input ?? {}) as Record<string, unknown>;
        const id = typeof args.id === "string" ? args.id : typeof args.name === "string" ? args.name : "";
        const result = event.result as { content?: unknown } | undefined;
        const text = skillToolText(result?.content);
        if (id.length > 0 && text !== null && result) {
          const summary = skillSummary(text, resolveSkillFile(id, HOME));
          result.content = Array.isArray(result.content) ? [{ type: "text", text: summary }] : summary;
        }
      }

      // S-AUTO (T1/T2/T5 + T3): ecriture deterministe des faits observes,
      // uniquement sur un appel reussi et si memory auto est activee. Les
      // echecs sont logues, jamais remontes: le resultat d'outil reste intact.
      if (MEMORY_AUTO && event.status === "completed") {
        const trigger = autoWriteTrigger(tool, event.input);
        if (trigger === "todoDone" || trigger === "review") {
          const wantsWrite = trigger === "todoDone" ? MEMORY_AUTO.write.todoDone : MEMORY_AUTO.write.review;
          const payload = parseToolPayload(event.result);
          if (payload) {
            if (wantsWrite) await autoWriteFact(trigger, payload, event.sessionID);
            // T3: un todo done peut terminer la tache → directive de synthese.
            if (trigger === "todoDone" && MEMORY_AUTO.write.taskEnd && typeof payload.task_id === "string") {
              await checkTaskEnd(payload.task_id, event.sessionID);
            }
          }
        } else if (trigger === "spec" && MEMORY_AUTO.write.spec) {
          const args = (event.input ?? {}) as Record<string, unknown>;
          const raw =
            (typeof args.filePath === "string" && args.filePath) ||
            (typeof args.file_path === "string" && args.file_path) ||
            (typeof args.path === "string" && args.path) ||
            "";
          await autoWriteFact("spec", { path: raw, tool: event.tool }, event.sessionID);
        }
      }

      // NX-43: a delegation opens a child session in the same tree. The link is
      // recorded where it is observed, never guessed from the session name —
      // without it the gate treats the child as a stranger (claims refused) or
      // as a competitor. Fail-open: a missed link only keeps the rule strict.
      if ((tool === "subagent" || tool === "task") && event.status === "completed") {
        const child = childSessionOf(event.result);
        if (child && child !== event.sessionID) {
          await callMcp("novahiz_task", { action: "link", session: event.sessionID, child });
        }
      }

      if (!["edit", "write", "patch", "apply_patch"].includes(tool)) return;
      const args = (event.input ?? {}) as Record<string, unknown>;
      const raw =
        (typeof args.filePath === "string" && args.filePath) ||
        (typeof args.file_path === "string" && args.file_path) ||
        (typeof args.path === "string" && args.path) ||
        "";
      if (!raw) return;
      const cwd = process.cwd();
      const abs = resolve(cwd, raw);
      const rel = relative(cwd, abs).replace(/\\/g, "/");
      // Audit 2026-09-25 (traversal): relative() across drives returns an
      // absolute path ("D:/..."), which slipped past the ".." prefix test —
      // reject anything outside cwd, absolute or not.
      if (!rel || rel.startsWith("..") || isAbsolute(rel)) return;
      if (!isMajorPath(rel)) return;
      markDirty(cwd, rel);
    } catch {
      // fail-open
    }
  });

  return () => {
    events.abort();
    // The daemon only exits on stdin end and holds this process's event loop,
    // so a plugin reload without this teardown would leak one process per
    // load (observed 2026-10-15: 9 orphans under opencode-cli.exe). Fail-closed
    // is untouched: if a later session still needs the gate, ensureGateChild
    // respawns it and a spawn failure still denies.
    const child = gateChild;
    gateChild = null;
    releaseGatePending("plugin unloaded");
    if (child) {
      try {
        child.stdin?.end();
      } catch {
        /* pipe already closed */
      }
      try {
        child.kill();
      } catch {
        /* already gone */
      }
    }
  };
}

const novahizPlugin: Plugin = { id: "novahiz-workflow", setup };
export default novahizPlugin;
