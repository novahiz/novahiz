// Installateur + memoire globale, de bout en bout.
// Les tests de global-memory.test.ts verrouillent le module et le contrat
// source ; ici on execute reellement install.mjs contre un dossier temporaire,
// parce que l'ordre seeding -> ecriture de config ne se voit que dans un run
// reel : c'est exactement ce qui a rate en developpement (dist/cli.js datant
// d'avant la sous-commande, le seeding echouait et la config ne pointait vers
// rien).

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { after, before, describe, test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const installer = join(root, "install", "install.mjs");

// L'installateur ecrit son manifeste dans NOVAHIZ_HOME, pas dans le dossier de
// config redirige : sans sauvegarde, chaque run de ce test ajouterait des
// centaines de chemins temporaires au manifeste reel et ecraserait `configDir`.
// Constate en conditions reelles pendant le developpement (2230 entrees
// parasitees, configDir pointe sur un dossier de test) — d'ou ce garde-fou.
const manifestPath = join(root, ".novahiz-install.json");
const manifestBackup = existsSync(manifestPath) ? readFileSync(manifestPath) : null;

// opencodeConfigDir() refuse tout chemin hors home : le dossier de test doit
// donc vivre sous homedir(), pas dans le tmp systeme.
const sandbox = mkdtempSync(join(homedir(), ".novahiz-inst-test-"));

function runInstaller(args: string[], options: { configDir?: string; cwd?: string } = {}) {
  // Sous `npm test`, npm_lifecycle_event=test fait deferer la phase opencode a
  // la fin du cycle npm : la config ne serait pas ecrite et le test mesurerait
  // autre chose. On simule un lancement direct, qui est le cas reel vise.
  const env: NodeJS.ProcessEnv = { ...process.env, OPENCODE_CONFIG_DIR: options.configDir ?? sandbox };
  delete env.npm_lifecycle_event;
  // --harness opencode: the manifest on the developer machine keeps the last
  // chosen harness, and these tests describe OpenCode behaviour.
  const result = spawnSync(process.execPath, [installer, ...args, "--harness", "opencode"], {
    encoding: "utf8",
    cwd: options.cwd ?? sandbox,
    env,
    windowsHide: true,
    timeout: 120000
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function readJson(path: string) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function isMemoryIndex(entry: string) {
  // Le chemin est produit par path.join : `\` sous Windows, `/` ailleurs.
  return entry.replace(/\\/g, "/").endsWith("memory/index.md");
}

function instructionCount(configPath: string) {
  const config = readJson(configPath);
  return (config.instructions ?? []).filter(isMemoryIndex).length;
}

after(() => {
  // Restaure le manifeste reel, octet pour octet, quel que soit le resultat
  // des tests : sinon une suite verte laisserait l'installation polluée.
  if (manifestBackup === null) rmSync(manifestPath, { force: true });
  else writeFileSync(manifestPath, manifestBackup);
  rmSync(sandbox, { recursive: true, force: true });
});

describe("installateur : memoire globale du harnais", () => {
  const fresh = join(sandbox, "fresh");
  let firstRun: ReturnType<typeof runInstaller>;

  before(() => {
    mkdirSync(fresh, { recursive: true });
    firstRun = runInstaller(["--core"], { configDir: fresh });
  });

  test("l'installation reussit", () => {
    assert.equal(firstRun.status, 0, `stderr: ${firstRun.stderr.slice(0, 800)}`);
  });

  test("le dossier est seme et la config pointe vers le sommaire", () => {
    const configPath = join(fresh, "opencode.jsonc");
    assert.equal(existsSync(configPath), true, "config absente");
    for (const name of ["profile.md", "preferences.md", "projects.md", "journal.md", "index.md"]) {
      assert.equal(existsSync(join(fresh, "memory", name)), true, `memory/${name} absente`);
    }
    assert.equal(instructionCount(configPath), 1, "le sommaire doit etre reference une seule fois");
  });

  test("le seeding precede l'ecriture : la config ne pointe jamais dans le vide", () => {
    // Verifie l'ordre en observant que les deux existent des la premiere passe,
    // et qu'aucune instruction ne reference un fichier absent.
    const config = readJson(join(fresh, "opencode.jsonc"));
    for (const entry of config.instructions) {
      assert.equal(existsSync(entry), true, `instruction absente : ${entry}`);
    }
    assert.match(firstRun.stdout, /memoire globale: .*index\.md initialise/);
  });

  test("le run signale la memoire en sortie", () => {
    assert.match(firstRun.stdout, /memoire globale/);
  });
});

describe("installateur : idempotence sur config existante", () => {
  const dir = join(sandbox, "rerun");
  const profilePath = join(dir, "memory", "profile.md");
  let second: ReturnType<typeof runInstaller>;

  before(() => {
    mkdirSync(dir, { recursive: true });
    runInstaller(["--core"], { configDir: dir });
    // Une memoire nourrie doit survivre a une mise a jour.
    writeFileSync(profilePath, "# Profile\n\nPrefere les preuves verifiees.\n", "utf8");
    second = runInstaller(["--core"], { configDir: dir });
  });

  test("le second passage reussit", () => {
    assert.equal(second.status, 0, `stderr: ${second.stderr.slice(0, 800)}`);
  });

  test("le contenu nourri n'est pas reecrit", () => {
    assert.match(readFileSync(profilePath, "utf8"), /Prefere les preuves verifiees/);
  });

  test("le sommaire n'est pas duplique dans instructions", () => {
    assert.equal(instructionCount(join(dir, "opencode.jsonc")), 1);
  });
});

describe("installateur : memoire existante mais config sans l'entree", () => {
  // Cas mise a jour : une config ancienne, sans memory/index.md, doit se voir
  // ajouter l'entree. C'est le passage que seul reconcileGlobalMemory fait.
  const dir = join(sandbox, "reconcile");

  before(() => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "opencode.jsonc"),
      `${JSON.stringify({ instructions: ["C:/x/instructions.md"] }, null, 2)}\n`,
      "utf8"
    );
    runInstaller(["--core"], { configDir: dir });
  });

  test("l'entree est ajoutee et la config ancienne preservee", () => {
    const config = readJson(join(dir, "opencode.jsonc"));
    assert.equal(config.instructions.length, 2);
    assert.equal(config.instructions[0], "C:/x/instructions.md");
    assert.equal(instructionCount(join(dir, "opencode.jsonc")), 1);
  });

  test("la config est signalee commentee, jamais reecrite", () => {
    const dir2 = join(sandbox, "jsonc");
    mkdirSync(dir2, { recursive: true });
    const commented = `{\n  // config locale\n  "instructions": ["C:/x/a.md"]\n}\n`;
    writeFileSync(join(dir2, "opencode.jsonc"), commented, "utf8");
    const result = runInstaller(["--core"], { configDir: dir2 });
    assert.equal(result.status, 0);
    assert.equal(readFileSync(join(dir2, "opencode.jsonc"), "utf8"), commented);
    assert.match(result.stdout, /config avec commentaires/);
  });
});

describe("installateur : --scope=project garde la memoire globale", () => {
  const dir = join(sandbox, "project");

  before(() => {
    mkdirSync(join(dir, ".opencode"), { recursive: true });
    runInstaller(["--core", "--scope=project"], { configDir: dir, cwd: dir });
  });

  test("la memoire n'est pas dupliquee dans le dossier projet", () => {
    // configDir vaut alors `.opencode` : y semer une memoire locale donnerait a
    // chaque projet son propre profil, ce que cette memoire evite.
    assert.equal(existsSync(join(dir, ".opencode", "memory")), false, "memoire locale cree par erreur");
    assert.equal(existsSync(join(dir, "memory", "index.md")), true, "memoire globale absente");
  });

  test("la config projet reference le sommaire global", () => {
    const configPath = join(dir, ".opencode", "opencode.jsonc");
    assert.equal(existsSync(configPath), true, "config projet absente");
    const config = readJson(configPath);
    const entry = config.instructions.find(isMemoryIndex);
    assert.ok(entry, "sommaire non reference");
    assert.doesNotMatch(entry, /\.opencode/, "le sommaire doit rester hors du dossier projet");
  });
});

describe("installateur : --clean ne touche pas a la memoire", () => {
  const dir = join(sandbox, "clean");

  before(() => {
    mkdirSync(dir, { recursive: true });
    runInstaller(["--core"], { configDir: dir });
    writeFileSync(join(dir, "memory", "profile.md"), "# Profile\n\nDonnee precieuse.\n", "utf8");
    runInstaller(["--core", "--clean"], { configDir: dir });
  });

  test("le dossier et ses fichiers survivent", () => {
    assert.equal(existsSync(join(dir, "memory", "index.md")), true, "sommaire supprime par --clean");
    assert.match(
      readFileSync(join(dir, "memory", "profile.md"), "utf8"),
      /Donnee precieuse/,
      "contenu perdu par --clean"
    );
  });
});

describe("installateur : phase opencode differee (--deferred-opencode)", () => {
  // Le processus enfant ne se differe plus lui-meme : `deferOpencodePhase`
  // renvoie false des que le flag est pose, donc il execute exactement le bloc
  // de configuration qui nous interesse. Le lancer directement evite de faire
  // tourner un enfant detache pendant les tests, tout en couvrant le meme code.
  const dir = join(sandbox, "deferred");
  let result: ReturnType<typeof runInstaller>;

  before(() => {
    mkdirSync(dir, { recursive: true });
    result = runInstaller(["--core", "--deferred-opencode"], { configDir: dir });
  });

  test("la phase reussit", () => {
    assert.equal(result.status, 0, `stderr: ${result.stderr.slice(0, 800)}`);
  });

  test("le seeding et l'entree instructions sont presents", () => {
    assert.equal(existsSync(join(dir, "memory", "index.md")), true, "sommaire absent");
    assert.equal(instructionCount(join(dir, "opencode.jsonc")), 1, "sommaire non reference ou duplique");
  });
});
