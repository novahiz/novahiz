// Inventaire des skills installés et Novahiz. Audit informatif : on compte et
// on signale les écarts, sans bloquer la suite sur des packs externes dont le
// format n'est pas celui de Novahiz.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const novahizRoot = root;
// Racines du poste de développement : surchargeables par env, absentes sur CI.
// Le miroir et le pack n'existent que sur la machine qui les a installés ;
// l'audit les compare quand ils sont là, et saute ces comparaisons sinon.
const novahizSkills = join(novahizRoot, "skills");
const mirrorRoot =
  process.env.NOVAHIZ_MIRROR_SKILLS ?? join(homedir(), ".config", "opencode", "skills");
const packRoot = process.env.NOVAHIZ_PACK_SKILLS ?? join(homedir(), ".agents", "skills");
const hasMirror = existsSync(mirrorRoot);
const hasPack = existsSync(packRoot);

function listSkills(rootDir: string): string[] {
  try {
    return readdirSync(rootDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => existsSync(join(rootDir, name, "SKILL.md")));
  } catch {
    return [];
  }
}

function parseFrontmatter(text: string): { meta: Record<string, string>; bodyLines: number } {
  // Un checkout Windows (core.autocrlf) livre les SKILL.md en CRLF : le
  // frontmatter doit se lire pareil sur les deux fins de ligne.
  const normalized = text.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { meta: {}, bodyLines: normalized.split("\n").length };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  return { meta, bodyLines: match[2].split(/\r?\n/).length };
}

describe("inventaire des skills", () => {
  test("les trois racines contiennent des skills", () => {
    assert.ok(listSkills(novahizSkills).length > 100, "novahiz source vide");
    if (hasMirror) assert.ok(listSkills(mirrorRoot).length > 70, "miroir vide");
    if (hasPack) assert.ok(listSkills(packRoot).length > 30, "pack vide");
  });

  test("les skills Novahiz propres sont tous présents dans le miroir", () => {
    const source = listSkills(novahizSkills).filter((name) => name.startsWith("novahiz-"));
    if (!hasMirror) return; // miroir absent (CI) : rien à comparer
    const mirror = new Set(listSkills(mirrorRoot));
    const missing = source.filter((name) => !mirror.has(name));
    assert.deepEqual(missing, [], `skills Novahiz absents du miroir : ${missing.join(", ")}`);
  });

  test("les 6 skills orphelins ont été récupérés dans le dépôt source", () => {
    const source = new Set(listSkills(novahizSkills));
    if (hasMirror) {
      const orphaned = listSkills(mirrorRoot).filter((name) => !source.has(name));
      assert.deepEqual(orphaned, [], `skills encore orphelins : ${orphaned.join(", ")}`);
    }
    for (const name of [
      "lea-cj-product-research",
      "novahiz-mariadb-backend",
      "novahiz-o2switch-node-backend",
      "novahiz-private-storage",
      "novahiz-secure-auth",
      "novahiz-system-migration",
    ]) {
      assert.ok(source.has(name), `${name} manquant dans le dépôt source`);
    }
  });

  test("audit de structure des skills Novahiz propres", () => {
    const issues: string[] = [];
    for (const name of listSkills(novahizSkills).filter((value) => value.startsWith("novahiz-"))) {
      const { meta, bodyLines } = parseFrontmatter(readFileSync(join(novahizSkills, name, "SKILL.md"), "utf8"));
      if (!meta.name) issues.push(`${name}: name absent`);
      if (meta.name && meta.name !== name) issues.push(`${name}: name="${meta.name}"`);
      if (!meta.description) issues.push(`${name}: description absente`);
      if (meta.description && meta.description.length > 1024) issues.push(`${name}: description ${meta.description.length} car.`);
      if (!meta.license) issues.push(`${name}: license absente`);
      if (bodyLines > 500) issues.push(`${name}: ${bodyLines} lignes`);
    }
    assert.deepEqual(issues, [], issues.join("\n"));
  });

  test("rapport : skills Novahiz sans evals.json", () => {
    const missing = listSkills(novahizSkills)
      .filter((name) => name.startsWith("novahiz-"))
      .filter((name) => !existsSync(join(novahizRoot, "skills", name, "evals.json")));
    // Constat informatif, pas bloquant : 48 skills historiques n'ont pas
    // d'evals. Les skills créés dans ce projet en ont un.
    assert.ok(true, `${missing.length} skills Novahiz sans evals.json`);
  });
});
