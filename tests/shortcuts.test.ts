import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { after, describe, test } from "node:test";

import { collectShortcuts, recordShortcutLedger, renderShortcuts } from "../src/shortcuts.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "src", "cli.ts");
const sandbox = mkdtempSync(join(homedir(), ".novahiz-shortcuts-test-"));

function put(relativePath: string, body: string) {
  const path = join(sandbox, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body, "utf8");
  return path;
}

function runCli(args: string[]) {
  const result = spawnSync(process.execPath, ["--experimental-strip-types", cli, "shortcuts", ...args], {
    encoding: "utf8",
    cwd: sandbox,
    windowsHide: true,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

after(() => rmSync(sandbox, { recursive: true, force: true }));

describe("collectShortcuts", () => {
  test("collecte un marqueur commenté avec ses deux parties", () => {
    put("src/a.ts", "// shortcut: pas de cache, ajouter quand le flux depasse 100 req/s\n");
    const { entries } = collectShortcuts(sandbox);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].file, "src/a.ts");
    assert.equal(entries[0].line, 1);
    assert.equal(entries[0].limit, "pas de cache");
    assert.match(entries[0].when, /100 req\/s/);
  });

  test("accepte #, <!-- et * comme prefixes de commentaire", () => {
    put("prefixes/b.py", "# shortcut: lecture directe, passer au batch quand le fichier depasse 1 Mo\n");
    put("prefixes/c.md", "<!-- shortcut: copie locale, migrer vers le composant partage -->\n");
    put("prefixes/d.ts", " * shortcut: timeout fixe, rendre configurable des que trois appelants\n");
    assert.equal(collectShortcuts(join(sandbox, "prefixes")).entries.length, 3);
  });

  test("ignore la prose, les exemples de documentation et les marqueurs incomplets", () => {
    put("prose/doc.md", "Un marqueur `shortcut: <limite>, <quand migrer>` sert d'exemple.\n");
    put("prose/e.ts", "// shortcut: sans declencheur\n");
    put("prose/f.ts", "const texte = 'shortcut: pas un commentaire, vraiment pas';\n");
    const { entries } = collectShortcuts(join(sandbox, "prose"));
    assert.equal(entries.length, 0);
  });

  test("ignore les dossiers generes et trie par chemin puis ligne", () => {
    put("sorted/node_modules/g.ts", "// shortcut: ignore, migration jamais\n");
    put("sorted/dist/h.ts", "// shortcut: ignore, migration jamais\n");
    put("sorted/src/z.ts", "// premiere, quand A\n// shortcut: seconde, quand B\n");
    put("sorted/src/a.ts", "// shortcut: premiere, quand A\n");
    const { entries } = collectShortcuts(join(sandbox, "sorted"));
    assert.deepEqual(entries.map((entry) => entry.file), ["src/a.ts", "src/z.ts"]);
    assert.equal(entries[0].limit, "premiere");
  });

  test("le rendu Markdown contient les quatre colonnes et le total", () => {
    put("render/src/one.ts", "// shortcut: detail, migration planifiee\n");
    const { entries } = collectShortcuts(join(sandbox, "render"));
    const rendered = renderShortcuts(entries, 2);
    assert.match(rendered, /1 raccourci\(s\) suivi\(s\)/);
    assert.match(rendered, /2 fichier\(s\) illisible\(s\)/);
    assert.match(rendered, /\| Fichier \| Ligne \| Limite \| Quand migrer \|/);
    assert.match(rendered, /src\/one\.ts/);
  });

  test("un arbre vide rend un ledger explicite", () => {
    assert.match(renderShortcuts([]), /Aucun raccourci marqué/);
  });

  test("les fixtures de test sont exclues par défaut et incluses sur demande", () => {
    put("filtering/tests/fixture.ts", "// shortcut: fixture, migration jamais\n");
    put("filtering/src/reel.ts", "// shortcut: vrai raccourci, migrer en 2027\n");
    const defaultRun = collectShortcuts(join(sandbox, "filtering"));
    const fullRun = collectShortcuts(join(sandbox, "filtering"), { includeTests: true });
    assert.deepEqual(defaultRun.entries.map((entry) => entry.file), ["src/reel.ts"]);
    assert.equal(fullRun.entries.length, 2);
  });
});

describe("recordShortcutLedger", () => {
  test("ecrit un ledger date et determine dans .novahiz", () => {
    put("recorded/src/a.ts", "// shortcut: detail, migration planifiee\n");
    const result = recordShortcutLedger(join(sandbox, "recorded"));
    assert.equal(result.count, 1);
    assert.ok(result.path?.endsWith(".novahiz/shortcuts.json") || result.path?.endsWith(".novahiz\\shortcuts.json"));
    const payload = JSON.parse(readFileSync(result.path!, "utf8"));
    assert.match(payload.captured_at, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(payload.entries[0].limit, "detail");
  });

  test("un echec d'ecriture ne leve pas d'exception", () => {
    const result = recordShortcutLedger(join(sandbox, "absent-root"));
    assert.ok(result.error, "un root absent doit etre signale sans exception");
  });
});

describe("automatisation à la clôture", () => {
  test("le CLI et le MCP appellent le collecteur", () => {
    const taskCli = readFileSync(join(root, "src", "commands", "task.ts"), "utf8");
    const mcp = readFileSync(join(root, "mcp", "novahiz-tools", "index.mjs"), "utf8");
    assert.match(taskCli, /recordShortcutLedger\(process\.cwd\(\)\)/);
    assert.match(mcp, /recordShortcutLedger\(closedTask\?\.project_root \|\| process\.cwd\(\)\)/);
  });
});

describe("novahiz shortcuts", () => {
  test("la commande imprime le ledger par defaut", () => {
    const result = runCli([]);
    assert.equal(result.status, 0, result.stderr.slice(0, 400));
    assert.match(result.stdout, /# Shortcut ledger/);
  });

  test("--format json renvoie les entrees et le total", () => {
    const result = runCli(["--format", "json"]);
    assert.equal(result.status, 0, result.stderr.slice(0, 400));
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.count, payload.entries.length);
    assert.equal(typeof payload.root, "string");
  });
});
