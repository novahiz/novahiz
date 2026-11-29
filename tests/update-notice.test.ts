import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  UPDATE_STALE_MS,
  UPDATE_TTL_MS,
  cacheIsStale,
  readCache,
  updateLine,
  writeCache
} from "../src/commands/update-cache.ts";

const NOW = 1_800_000_000_000;

function withStateDir<T>(run: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-update-"));
  const previous = process.env.NOVAHIZ_STATE_DIR;
  process.env.NOVAHIZ_STATE_DIR = dir;
  try {
    return run(dir);
  } finally {
    if (previous === undefined) delete process.env.NOVAHIZ_STATE_DIR;
    else process.env.NOVAHIZ_STATE_DIR = previous;
    rmSync(dir, { recursive: true, force: true });
  }
}

test("le cache fait un aller-retour fidele", () => {
  withStateDir(() => {
    writeCache({ checkedAt: NOW, installed: "0.14.1", latest: "0.15.1", channel: "git" });
    const entry = readCache();
    assert.equal(entry?.installed, "0.14.1");
    assert.equal(entry?.latest, "0.15.1");
    assert.equal(entry?.channel, "git");
  });
});

test("un cache absent ou illisible rend null au lieu de lever", () => {
  withStateDir(() => {
    assert.equal(readCache(), null);
    writeCache({ checkedAt: NOW, installed: "1.0.0", latest: null, channel: "none" });
    assert.equal(readCache()?.latest, null);
  });
});

test("une version plus recente produit la commande de mise a jour", () => {
  const line = updateLine(
    { checkedAt: NOW, installed: "0.14.1", latest: "0.15.1", channel: "npm" },
    NOW
  );
  assert.ok(line, "une ligne est attendue");
  assert.match(line as string, /0\.14\.1 -> 0\.15\.1/);
  assert.match(line as string, /novahiz upgrade --apply/);
  assert.match(line as string, /Ne la lance pas sans accord/);
});

test("version identique, plus ancienne ou inconnue ne produisent rien", () => {
  assert.equal(updateLine({ checkedAt: NOW, installed: "1.2.3", latest: "1.2.3", channel: "npm" }, NOW), null);
  assert.equal(updateLine({ checkedAt: NOW, installed: "1.2.3", latest: "1.2.2", channel: "npm" }, NOW), null);
  assert.equal(updateLine({ checkedAt: NOW, installed: "1.2.3", latest: null, channel: "git" }, NOW), null);
  assert.equal(updateLine(null, NOW), null);
});

test("un cache trop vieux cesse de proposer la mise a jour", () => {
  const entry = { checkedAt: NOW - UPDATE_STALE_MS - 1, installed: "1.0.0", latest: "9.9.9", channel: "npm" as const };
  assert.equal(updateLine(entry, NOW), null);
});

test("la fraicheur du cache suit sa duree de vie", () => {
  assert.equal(cacheIsStale(null, NOW), true);
  assert.equal(cacheIsStale({ checkedAt: NOW - UPDATE_TTL_MS + 1, installed: "1.0.0", latest: null, channel: "npm" }, NOW), false);
  assert.equal(cacheIsStale({ checkedAt: NOW - UPDATE_TTL_MS - 1, installed: "1.0.0", latest: null, channel: "npm" }, NOW), true);
});
