// Declarations pour install/lib.mjs (module JS pur, consomme aussi par les
// tests TypeScript). Garde le contrat en phase avec lib.mjs — toute change de
// signature se reflete ici (typecheck = preuve que les deux coincident).
import type { SpawnSyncOptions, SpawnSyncReturns } from "node:child_process";

export interface BackupEntry {
  path: string;
  backup: string;
}

export interface CopyFileResult {
  created: string | null;
  backup: BackupEntry | null;
}

export interface CopyIntoResult {
  created: string[];
  backups: BackupEntry[];
  total: number;
}

export interface NovahizManifest {
  version?: string;
  installedAt?: string;
  harness?: string;
  harnesses?: string[];
  configDir?: string;
  home?: string;
  coreCopied?: boolean;
  configCreated?: boolean;
  created?: string[];
  backups?: BackupEntry[];
  /** Horodatage du dernier nettoyage (install.mjs --clean). */
  cleanedAt?: string;
  /**
   * Vrai quand seul le core a tourne : les extras (providers, MCP globaux,
   * vault Obsidian, rafraichissement npm) sont rejoues au premier lancement
   * du CLI, puis le drapeau retombe a false.
   */
  extrasPending?: boolean;
}

export interface NovahizConfig {
  dbPath: string;
  skillRoots: string[];
  gate: { enabled: boolean; mode: string; envEscape: string; tools: string[] };
  classify: { minScore: number; maxCategories: number; fallbackCategory: string };
  providers: { autoRegister: boolean; autoInstall: boolean; disabled: string[] };
}

export interface DeferredWaitOptions {
  /** Cadence de sonde entre deux verifications de vie (defaut 2000 ms). */
  pollMs?: number;
  /** Plafond inclusif par pid (defaut 10 min) : la fonction rend toujours la main. */
  timeoutMs?: number;
  /** Patience fixe quand npm n'a pas pu etre identifie (defaut 30000 ms). */
  graceMs?: number;
  /** Sonde de vie injectable pour les tests (defaut pidAlive). */
  isAlive?: (pid: number) => boolean;
  log?: (message: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

export declare function parseArgs(argv: string[]): Record<string, string | boolean>;
export declare function expandHome(value: string): string;
export declare function repoRoot(metaUrl: string): string;
export declare function opencodeConfigDir(env?: NodeJS.ProcessEnv): string;
export declare const HARNESS_IDS: readonly string[];
export declare const HARNESS_LABELS: Record<string, string>;
export declare function antigravityConfigDir(env?: NodeJS.ProcessEnv): string;
export declare function claudeCodeMcpConfigPath(env?: NodeJS.ProcessEnv): string;
export declare function reconcileClaudeCodeGateHook(
  settingsPath: string,
  hookCommand: string,
): { state: string; changes: string[]; created?: boolean };
export declare function reconcileClaudeCodePermissions(
  settingsPath: string,
  serverNames: string[],
): { state: string; changes: string[] };
export declare function harnessConfigDir(name: string, env?: NodeJS.ProcessEnv): string;
export declare function harnessCliCommand(name: string): string;
export interface AntigravityMcpServer {
  command: string;
  args: string[];
  env?: Record<string, string | undefined>;
  timeoutSeconds?: number;
}
export declare function antigravityMcpServers(options: {
  home: string;
  nodeBin: string;
  env?: Record<string, string | undefined>;
  skillspectorBin?: string | null;
  agentDesktop?: boolean;
}): Record<string, AntigravityMcpServer>;
export declare function reconcileAntigravityMcp(
  configPath: string,
  servers: Record<string, AntigravityMcpServer>,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes: string[]; created?: boolean };
export declare function reconcileSkillRoots(configPath: string, harness: string): { state: string; changes?: string[] };
export declare function antigravityAgentMarkdown(sourceText: string, name: string, primary?: boolean): string | null;
export declare function claudeCodeConfigDir(env?: NodeJS.ProcessEnv): string;
export interface ClaudeCodeMcpServer {
  command: string;
  args: string[];
  env?: Record<string, string | undefined>;
}
export declare function claudeCodeMcpServers(options: {
  home: string;
  nodeBin: string;
  env?: Record<string, string | undefined>;
  skillspectorBin?: string | null;
  agentDesktop?: boolean;
}): Record<string, ClaudeCodeMcpServer>;
export declare function reconcileClaudeCodeMcp(
  configPath: string,
  servers: Record<string, ClaudeCodeMcpServer>,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes: string[]; created?: boolean };
export declare function claudeCodeAgentMarkdown(sourceText: string, name: string, primary?: boolean): string | null;
export declare function NovahizHome(flags?: Record<string, unknown>, env?: NodeJS.ProcessEnv): string;
export declare function listFiles(root: string): string[];
export declare function skillNamesIn(roots: string[]): Set<string>;
export declare function copyFileWithBackup(srcPath: string, destPath: string, useBackup?: boolean): CopyFileResult;
export declare function copyInto(srcDir: string, destDir: string, useBackup?: boolean): CopyIntoResult;
export declare function readJson(path: string): unknown;
export declare function readJson<T>(path: string, fallback: T): T;
export declare function writeJson(path: string, value: unknown): void;
export declare function playwrightBrowserFlag(platform?: string): string;
export declare function playwrightProfileDir(env?: Record<string, string | undefined>): string;
export declare function playwrightProfileFlag(env?: Record<string, string | undefined>): string;
/** Lanceur a bail de profils : attribue un profil libre par session. */
export declare function playwrightLauncherPath(home: string): string;
export declare function reconcilePlaywrightCommand(
  configPath: string,
  platform?: string,
  env?: Record<string, string | undefined>,
  home?: string,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes?: string[] };
export declare function agentDesktopHeadedFlag(): string;
export declare function reconcileAgentDesktopCommand(
  configPath: string,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes?: string[] };

/** Regle de permissions/politique livree avec le profil d'autonomie. */
export interface AutonomyRule {
  action: string;
  resource: string;
  effect: "allow" | "ask" | "deny";
}

export declare const AUTONOMY_PERMISSIONS: readonly AutonomyRule[];
export declare const AUTONOMY_POLICIES: readonly AutonomyRule[];
export declare function reconcileAutonomyPolicy(
  configPath: string,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes?: string[] };

/**
 * Branche `memory/index.md` (la memoire globale du harnais) sur le tableau
 * `instructions` d'une config OpenCode existante, sans ecraser le reste.
 */
export declare function reconcileGlobalMemory(
  configPath: string,
  indexPath: string,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes?: string[] };

/** Resout le binaire skillspector (surcharge explicite puis shims uv). */
export declare function skillspectorCommand(
  env?: Record<string, string | undefined>,
  platform?: NodeJS.Platform,
): string | null;

/** Ajoute `mcp.skillspector` a une config installee, sans toucher au reste. */
export declare function reconcileSkillspectorMcp(
  configPath: string,
  command: string | null,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes?: string[] };

/**
 * Bloc `compaction` de la config OpenCode : le plugin Novahiz est le seul
 * proprietaire du declencheur (`auto: false`, `background: false`, plancher
 * verbatim `keep.tokens`).
 */
export declare const COMPACTION_CONFIG: {
  auto: boolean;
  background: boolean;
  keep: { tokens: number };
};

/**
 * Remplace le bloc `compaction` absent ou en ancienne forme
 * (`auto/prune/reserved`) ; un bloc deja en forme V2 n'est jamais touche.
 */
export declare function reconcileCompactionConfig(
  configPath: string,
): { state: "absent" | "illisible" | "inchange" | "corrige"; changes?: string[] };

export declare function defaultConfig(harness?: string): NovahizConfig;
export declare function loadManifest(home: string): NovahizManifest;
export declare function unsafeHostToken(tokens: string[]): string | null;
export declare function spawnHost(cmd: string, args: string[], opts?: SpawnSyncOptions): SpawnSyncReturns<string>;
export declare function saveManifest(home: string, manifest: NovahizManifest): void;
export declare function mergeCreated(previous?: string[], next?: string[]): string[];
export declare function mergeBackups(previous?: BackupEntry[], next?: BackupEntry[]): BackupEntry[];
export declare function pruneEmptyDirs(paths: string[], stops?: string[]): void;

// --- Nettoyage de l'installation precedente -------------------------------
export interface OwnedRoot {
  /** Racine de destination : la ou novahiz pose ses fichiers. */
  dest: string;
  /** Racine source equivalente, dans le package. */
  src: string;
}

export interface CleanupResult {
  /** Valeur attendue par ui.finishStep : "done" ou "skip". */
  status: "done" | "skip";
  /** Phrase expliquant l'issue, affichee telle quelle par l'installateur. */
  detail: string;
  /** Chemins reels supprimes ; toujours vide en mode a blanc. */
  removed: string[];
  /** Present uniquement en mode a blanc : ce qui partirait. */
  stale?: string[];
  /** Fichiers retires mais retouches depuis : jamais supprimes, seulement dits. */
  kept: string[];
}

export declare function withinDir(value: string, dir: string): boolean;
export declare function staleOwnedPaths(
  created: string[] | undefined,
  roots: OwnedRoot[],
  exists?: (path: string) => boolean,
): string[];

// --- Fichiers retires du paquet -------------------------------------------
export interface RetiredFile {
  /** Chemin relatif au home, tel que l'ancienne version l'installait. */
  path: string;
  /** Version qui a cesse de le livrer. */
  version: string;
  /** sha256 du contenu publie, fins de ligne normalisees en LF. */
  sha256: string;
}

export interface RetiredSkill {
  /** Dossier de skill sous son ancien nom. */
  name: string;
  /** Version du paquet qui le livrait encore. */
  version: string;
  /** sha256 du SKILL.md publie, fins de ligne normalisees en LF. */
  sha256: string;
}

export interface RetiredInventory {
  files: RetiredFile[];
  skills?: RetiredSkill[];
}

/** Empreinte d'un contenu, `\r\n` ramene a `\n` avant hachage. */
export declare function normalisedSha256(content: string | Buffer | Uint8Array): string;
export declare function retiredOwnedPaths(
  retired: RetiredInventory | null | undefined,
  home: string,
  readFile?: (path: string) => Buffer,
  exists?: (path: string) => boolean,
): { removed: string[]; kept: string[] };
export declare function retiredSkillDirs(
  retired: RetiredInventory | null | undefined,
  skillsDir: string,
  readFile?: (path: string) => Buffer,
  exists?: (path: string) => boolean,
): { removed: string[]; kept: string[] };
export declare function cleanupPreviousInstall(options: {
  home: string;
  configDir: string;
  roots: OwnedRoot[];
  clean: boolean;
  dryRun?: boolean;
  stepFailure?: string | null;
  retired?: RetiredInventory | null;
}): CleanupResult;
export declare function detectedHarnesses(dirs: Record<string, string>, whichFn?: (cmd: string) => boolean): string[];
/** Binaire du CLI installe dans le home par un installateur officiel. */
export declare function harnessCliPaths(
  name: string,
  env?: NodeJS.ProcessEnv,
  platform?: string,
): string[];
export declare function harnessCliPresent(
  name: string,
  whichFn?: (cmd: string, env?: NodeJS.ProcessEnv, platform?: string) => boolean,
  env?: NodeJS.ProcessEnv,
  platform?: string,
): boolean;
/**
 * Scan de PATH, sans `which`/`where` externe (absents de Debian minimal et
 * Alpine). `PATHEXT` est respecte sous Windows.
 */
export declare function which(cmd: string, env?: NodeJS.ProcessEnv, platform?: string): boolean;
/**
 * Shell declare dans opencode : `$SHELL` sur macOS/Linux (zsh par defaut sur
 * macOS), pwsh si present sous Windows, sinon powershell.exe.
 */
export declare function shellSetting(
  env?: NodeJS.ProcessEnv,
  platform?: string,
  whichFn?: (cmd: string, env?: NodeJS.ProcessEnv) => boolean,
): string;
/**
 * Ce Node sait-il lire TypeScript (`--experimental-strip-types`) ?
 * `process.features.typescript` vaut false sur un build sans support (Kali,
 * Debian) ; avant Node 22.10, la version decide (le drapeau existe des 22.6).
 */
export declare function canStripTypes(
  version?: string,
  features?: { typescript?: false | "strip" | "transform" },
): boolean;
/**
 * Quelle entree CLI lancer : "source" (TS lisible et plus recente), "dist"
 * (JS compile, meme plus ancien), ou null quand rien n'est lancable.
 */
export declare function cliEntryChoice(input: {
  hasJs: boolean;
  hasTs: boolean;
  sourceNewer: boolean;
  strippable: boolean;
}): "source" | "dist" | null;
/**
 * `--core` (local, sans reseau ni sudo), `--extras` (reseau/systeme), ou les
 * deux sans drapeau (comportement historique de `novahiz-install`).
 */
export declare function installMode(flags?: Record<string, unknown>): {
  core: boolean;
  extras: boolean;
  mode: "all" | "core" | "extras";
};
export declare function nodeVersionOk(minimum?: [number, number, number]): boolean;

// --- Phase opencode differee (postinstall npm) ------------------------------
export declare function deferOpencodePhase(flags?: Record<string, unknown>, env?: NodeJS.ProcessEnv): boolean;
export declare function parsePid(value: unknown): number | null;
export declare function pidAlive(pid: number): boolean;
export declare function findNpmAncestorPid(startPid?: number): number | null;
export declare function waitForPids(
  pids: ReadonlyArray<number | null | undefined>,
  opts?: DeferredWaitOptions,
): Promise<void>;
export declare function waitForDeferredPhase(env?: NodeJS.ProcessEnv, opts?: DeferredWaitOptions): Promise<void>;
