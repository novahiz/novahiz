// Memoire globale du harnais (src/global-memory.ts + install/lib.mjs).
// Ces tests verrouillent les trois contrats qui font que la memoire survit a une
// mise a jour : le sommaire reste plafonne, la rotation ne supprime rien, et
// l'installateur branche index.md sur une config deja installee.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import {
  appendEntry,
  buildIndex,
  GLOBAL_MEMORY_INDEX,
  globalMemoryRoot,
  globalMemoryStatus,
  initGlobalMemory,
  INDEX_MAX_LINES,
  JOURNAL_CAP,
  rebuildIndex,
  rotateJournal
} from "../src/global-memory.ts";
import { reconcileGlobalMemory } from "../install/lib.mjs";

function withRoot(run: (root: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-global-memory-"));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("globalMemoryRoot", () => {
  test("NOVAHIZ_GLOBAL_MEMORY prime sur tout le reste", () => {
    const env = { NOVAHIZ_GLOBAL_MEMORY: "D:/meme", OPENCODE_CONFIG_DIR: "D:/oc", XDG_CONFIG_HOME: "D:/xdg" };
    assert.equal(globalMemoryRoot(env as NodeJS.ProcessEnv), "D:/meme");
  });

  test("OPENCODE_CONFIG_DIR/memory est la racine suivante, comme opencodeConfigDir()", () => {
    const env = { OPENCODE_CONFIG_DIR: "D:/oc", XDG_CONFIG_HOME: "D:/xdg" };
    assert.equal(globalMemoryRoot(env as NodeJS.ProcessEnv), join("D:/oc", "memory"));
  });

  test("sans override, la racine est <config OpenCode>/memory", () => {
    const env = { XDG_CONFIG_HOME: "D:/xdg" } as NodeJS.ProcessEnv;
    delete env.NOVAHIZ_GLOBAL_MEMORY;
    delete env.OPENCODE_CONFIG_DIR;
    assert.equal(globalMemoryRoot(env), join("D:/xdg", "opencode", "memory"));
  });
});

describe("initGlobalMemory", () => {
  test("les quatre sections et le sommaire sont crees", () => {
    withRoot((root) => {
      const result = initGlobalMemory(root);
      for (const name of ["profile.md", "preferences.md", "projects.md", "journal.md", GLOBAL_MEMORY_INDEX]) {
        assert.equal(existsSync(join(root, name)), true, name);
      }
      assert.equal(result.created.length, 5);
    });
  });

  test("un second init ne reecrit jamais une memoire nourrie", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      appendEntry("profile", "Prefere les preuves avant les affirmations", root);
      const before = readFileSync(join(root, "profile.md"), "utf8");
      const second = initGlobalMemory(root);
      assert.equal(readFileSync(join(root, "profile.md"), "utf8"), before);
      assert.deepEqual(second.created, []);
      assert.ok(second.existing.includes("profile.md"));
    });
  });
});

describe("appendEntry", () => {
  test("le journal est horodate et append-only", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      const first = appendEntry("journal", "premiere entree", root, new Date("2026-01-01T00:00:00Z"));
      const second = appendEntry("journal", "seconde entree", root, new Date("2026-01-02T00:00:00Z"));
      const content = readFileSync(second.path, "utf8");
      assert.match(content, /2026-01-01T00:00:00\.000Z premiere entree/);
      assert.match(content, /2026-01-02T00:00:00\.000Z seconde entree/);
      assert.ok(first.path.endsWith("journal.md"));
    });
  });

  test("une entree vide est refusee, pas ignoree silencieusement", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      assert.throws(() => appendEntry("journal", "   ", root), /empty entry/);
    });
  });

  test("une entree de journal reste sur une seule ligne, meme avec des sauts", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      // Regression : un backtick interprete par le shell injecte un \n, et une
      // entree sur deux lignes fausse le decompte de la rotation.
      appendEntry("journal", "ligne une\nligne deux", root, new Date("2026-01-01T00:00:00Z"));
      const lines = readFileSync(join(root, "journal.md"), "utf8").split(/\r?\n/).filter((line) => line.trim());
      // Graine : titre + bandeau, puis une seule entree. Le saut de ligne ne
      // doit pas apparaitre comme une ligne supplémentaire.
      assert.equal(lines.length, 3, `entree sur plusieurs lignes : ${JSON.stringify(lines)}`);
      assert.equal(lines.filter((line) => line.startsWith("- ")).length, 1);
      assert.match(lines[2], /^- 2026-01-01T00:00:00\.000Z ligne une ligne deux$/);
    });
  });

  test("une section autre que le journal accepte le multi-ligne", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      appendEntry("profile", "ligne une\nligne deux", root);
      assert.match(readFileSync(join(root, "profile.md"), "utf8"), /ligne une\nligne deux/);
    });
  });

  test("chaque ecriture regenere le sommaire", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      const { indexLines } = appendEntry("preferences", "Toujours citer la commande executee", root);
      assert.ok(indexLines > 0);
      assert.match(readFileSync(join(root, GLOBAL_MEMORY_INDEX), "utf8"), /Toujours citer la commande/);
    });
  });
});

describe("buildIndex", () => {
  test("le sommaire reste plafonne, quelle que soit la taille des sources", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      for (let index = 0; index < 120; index += 1) {
        appendEntry("journal", `entree numero ${index} avec un texte volontairement long`, root);
      }
      const lines = buildIndex(root).split(/\r?\n/);
      assert.ok(lines.length <= INDEX_MAX_LINES, `${lines.length} lignes > plafond ${INDEX_MAX_LINES}`);
    });
  });

  test("le sommaire est deterministe : deux appels, meme sortie", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      appendEntry("profile", "Travaille par lots verifies", root);
      assert.equal(buildIndex(root), buildIndex(root));
    });
  });

  test("une puce existante n'est pas doublee d'un tiret", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      appendEntry("preferences", "- Pas de push sans accord", root);
      const index = readFileSync(join(root, GLOBAL_MEMORY_INDEX), "utf8");
      assert.doesNotMatch(index, /^- - /m);
    });
  });

  test("un dossier vide produit un sommaire lisible, pas un fichier vide", () => {
    withRoot((root) => {
      mkdirSync(root, { recursive: true });
      const index = buildIndex(root);
      assert.match(index, /Global memory index/);
      assert.ok(index.trim().length > 0);
    });
  });
});

describe("rotateJournal", () => {
  test("au-dela du plafond, le deplacement conserve toutes les entrees", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      const total = JOURNAL_CAP + 30;
      for (let index = 0; index < total; index += 1) {
        appendEntry("journal", `entree ${index}`, root);
      }
      const result = rotateJournal(root);
      assert.equal(result.rotated, true);
      assert.equal(result.movedLines, 30);
      assert.equal(result.remaining, JOURNAL_CAP);
      assert.equal(existsSync(result.archivePath as string), true);
      const archived = readFileSync(result.archivePath as string, "utf8");
      const kept = readFileSync(join(root, "journal.md"), "utf8");
      for (let index = 0; index < 30; index += 1) {
        assert.match(archived, new RegExp(`entree ${index}`), `entree ${index} archivee`);
      }
      assert.match(kept, new RegExp(`entree ${total - 1}`));
      // Rien n'est perdu : archive + conserve = toutes les entrees, aucune doublon.
      const entries = (text: string): string[] => text.split(/\r?\n/).filter((line) => /^- .*entree \d+$/.test(line));
      const archivedEntries = entries(archived);
      const keptEntries = entries(kept);
      assert.equal(archivedEntries.length + keptEntries.length, total);
      assert.equal(new Set([...archivedEntries, ...keptEntries]).size, total);
      // L'en-tête du journal survit a la rotation.
      assert.match(kept, /^# Journal/m);
    });
  });

  test("sous le plafond, rien ne bouge", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      for (let index = 0; index < 5; index += 1) appendEntry("journal", `courte ${index}`, root);
      const before = readFileSync(join(root, "journal.md"), "utf8");
      const result = rotateJournal(root);
      assert.equal(result.rotated, false);
      assert.equal(result.archivePath, null);
      assert.equal(readFileSync(join(root, "journal.md"), "utf8"), before);
    });
  });

  test("un journal absent est un cas sans effet", () => {
    withRoot((root) => {
      mkdirSync(root, { recursive: true });
      assert.equal(rotateJournal(root).rotated, false);
    });
  });

  test("une rotation repetee le meme jour ne perd pas la premiere archive", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      for (let index = 0; index < JOURNAL_CAP + 5; index += 1) appendEntry("journal", `a ${index}`, root);
      const first = rotateJournal(root, new Date("2026-03-01T00:00:00Z"));
      for (let index = 0; index < 5; index += 1) appendEntry("journal", `b ${index}`, root);
      const second = rotateJournal(root, new Date("2026-03-01T00:00:00Z"));
      assert.notEqual(first.archivePath, second.archivePath);
      assert.equal(existsSync(first.archivePath as string), true);
      assert.equal(existsSync(second.archivePath as string), true);
    });
  });
});

describe("globalMemoryStatus", () => {
  test("le plafond de journal est signale pour piloter la rotation", () => {
    withRoot((root) => {
      initGlobalMemory(root);
      assert.equal(globalMemoryStatus(root).journalNeedsRotation, false);
      for (let index = 0; index < JOURNAL_CAP + 1; index += 1) appendEntry("journal", `encore ${index}`, root);
      assert.equal(globalMemoryStatus(root).journalNeedsRotation, true);
    });
  });
});

describe("reconcileGlobalMemory", () => {
  function withConfig(body: string | null, run: (path: string) => void): void {
    const dir = mkdtempSync(join(tmpdir(), "novahiz-global-memory-cfg-"));
    try {
      const path = join(dir, "opencode.jsonc");
      if (body !== null) writeFileSync(path, body, "utf8");
      run(path);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  test("une config sans la memoire recoit l'entree, sans rien perdre", () => {
    withConfig(JSON.stringify({ instructions: ["C:/x/instructions.md"], model: "keep" }), (path) => {
      const result = reconcileGlobalMemory(path, "C:/y/memory/index.md");
      assert.equal(result.state, "corrige");
      assert.deepEqual(result.changes, ["instructions"]);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.instructions, ["C:/x/instructions.md", "C:/y/memory/index.md"]);
      assert.equal(parsed.model, "keep");
    });
  });

  test("une entree deja presente ne declenche aucune ecriture", () => {
    const before = JSON.stringify({ instructions: ["C:/y/memory/index.md"] }, null, 2);
    withConfig(`${before}\n`, (path) => {
      assert.equal(reconcileGlobalMemory(path, "C:/y/memory/index.md").state, "inchange");
      assert.equal(readFileSync(path, "utf8"), `${before}\n`);
    });
  });

  test("un chemin Windows inverse est reconnu comme deja present", () => {
    const before = JSON.stringify({ instructions: ["C:\\y\\memory\\index.md"] }, null, 2);
    withConfig(`${before}\n`, (path) => {
      assert.equal(reconcileGlobalMemory(path, "C:/y/memory/index.md").state, "inchange");
    });
  });

  test("une config sans cle instructions se voit creer le tableau", () => {
    withConfig(`${JSON.stringify({ model: "x" }, null, 2)}\n`, (path) => {
      const result = reconcileGlobalMemory(path, "C:/y/memory/index.md");
      assert.equal(result.state, "corrige");
      assert.deepEqual(JSON.parse(readFileSync(path, "utf8")).instructions, ["C:/y/memory/index.md"]);
    });
  });

  test("un JSONC commente est signale, jamais reecrit", () => {
    const before = '{\n  // config locale\n  "instructions": ["C:/x/a.md"]\n}\n';
    withConfig(before, (path) => {
      assert.equal(reconcileGlobalMemory(path, "C:/y/memory/index.md").state, "illisible");
      assert.equal(readFileSync(path, "utf8"), before);
    });
  });

  test("un fichier absent est un cas sans effet", () => {
    withConfig(null, (path) => {
      assert.equal(reconcileGlobalMemory(path, "C:/y/memory/index.md").state, "absent");
      assert.equal(existsSync(path), false);
    });
  });
});

describe("contrat d'installation", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, "..", "install", "install.mjs"), "utf8");

  test("l'installateur branche memory/index.md sur une config existante", () => {
    assert.match(source, /reconcileGlobalMemory\(configPath, memoryIndexPath\)/);
  });

  test("l'installateur seme le dossier via la CLI, sans dupliquer les graines", () => {
    assert.match(source, /cliSpawnArgs\(home, "memory", "global", "init"\)/);
  });

  test("la config neuve reference deja le sommaire", () => {
    assert.match(source, /const memoryIndexPath = join\(opencodeConfigDir\(\), "memory", "index\.md"\)/);
  });

  test("le dossier est seme avant la premiere ecriture de config", () => {
    // Une config pointant vers un index.md absent laisserait chaque session
    // charger une instruction manquante : le seeding doit preceder l'ecriture.
    const seeding = source.indexOf('cliSpawnArgs(home, "memory", "global", "init")');
    const writing = source.indexOf("writeFileSync(configPath, JSON.stringify(");
    assert.ok(seeding >= 0, "seeding absent");
    assert.ok(writing >= 0, "ecriture de config absente");
    assert.ok(seeding < writing, "le seeding doit preceder l'ecriture de config");
  });

  test("l'entree instructions n'est ajoutee que si le sommaire existe", () => {
    assert.match(source, /\.\.\.\(memorySeeded \? \[memoryIndexPath\] : \[\]\)/);
  });

  test("la memoire reste globale en --scope=project", () => {
    // configDir vaut alors `.opencode` : y semer une memoire locale donnerait a
    // chaque projet son propre profil, ce que cette memoire evite.
    assert.match(source, /const memoryIndexPath = join\(opencodeConfigDir\(\)/);
    assert.doesNotMatch(source, /const memoryIndexPath = join\(configDir, "memory"/);
  });

  test("le dry-run annonce la memoire au lieu de la creer", () => {
    assert.match(source, /if \(runCore && dryRun && !deferOpencode && configured\.includes\("opencode"\)\)/);
    assert.match(source, /Would create\/verify .* and seed the global harness memory/);
  });

  test("le CLI choisit la source quand elle est plus recente que le build", () => {
    // Bug reel : dist/cli.js datait d'avant l'ajout de `memory global`, et
    // l'installateur l'executait malgre une source a jour — seeding refuse en
    // "unknown subcommand", config creee sans sommaire. Comparer seulement
    // src/cli.ts ne suffisait pas : la commande vit dans src/commands/*.ts.
    assert.match(source, /newestMtime\(srcDir\) > statSync\(cliJs\)\.mtimeMs/);
  });

  test("un seeding echoue signale l'echec et laisse la config intacte", () => {
    assert.match(source, /stepFailure = stepFailure \?\? "global memory seed"/);
    const failed = source.indexOf('note("  memoire globale: seeding a echoue');
    const reconcile = source.indexOf("const harnessMemory = memorySeeded");
    assert.ok(failed >= 0 && reconcile > failed, "le reconcile doit suivre le diagnostic d'echec");
  });

  test("le seeding est ignore en dry-run", () => {
    // Le bloc complet est sous `!dryRun` : aucune execution de CLI hors dry-run.
    const block = source.slice(source.indexOf('const memoryIndexPath = join(opencodeConfigDir()'));
    assert.match(block, /const memoryCmd = cliSpawnArgs\(home, "memory", "global", "init"\)/);
    assert.doesNotMatch(
      source.slice(0, source.indexOf('const memoryIndexPath = join(opencodeConfigDir()')),
      /cliSpawnArgs\(home, "memory", "global", "init"\)/
    );
  });
});
