// Navigateur Playwright unique : état partagé, sessions attachées, verrou de
// lancement. Tout est pur ou en temporaire, aucun navigateur n'est lancé.
//
// Décision testée : un seul profil, un seul processus navigateur, une session
// de plus = un onglet de plus, jamais un profil frère.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";

import {
  acquireBrowserLock,
  acquireSession,
  browserStateLive,
  clearBrowserState,
  leaseDir,
  lockIsStale,
  processAlive,
  profileLocked,
  readBrowserState,
  releaseBrowserLock,
  releaseSession,
  sessionInventory,
  writeBrowserState
} from "../src/playwright-lease.ts";

const made: string[] = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-shared-"));
  made.push(dir);
  return dir;
}

const never = () => false;
const always = () => true;

describe("navigateur partagé : état du processus unique", () => {
  test("l'état du navigateur fait un aller-retour et se nettoie", () => {
    const dir = tempDir();
    assert.equal(readBrowserState(dir), null);
    writeBrowserState(dir, { pid: 1234, port: 9333, startedAt: "2026-12-12T10:00:00.000Z" });
    const state = readBrowserState(dir);
    assert.ok(state);
    assert.equal(state.port, 9333);
    assert.equal(browserStateLive(state, (pid) => pid === 1234), true);
    assert.equal(browserStateLive(state, never), false);
    clearBrowserState(dir);
    assert.equal(readBrowserState(dir), null);
  });

  test("un état illisible ou un pid mort n'est jamais réutilisé", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "browser.json"), "{ pas du json", "utf8");
    assert.equal(readBrowserState(dir), null);
    const dead = { pid: 999999999, port: 1, startedAt: "" };
    assert.equal(browserStateLive(dead), false);
    assert.equal(browserStateLive(null, always), false);
  });

  test("un pid vivant est reconnu, un pid impossible ne l'est pas", () => {
    assert.equal(processAlive(process.pid), true);
    assert.equal(processAlive(0), false);
    assert.equal(processAlive(-1), false);
    assert.equal(processAlive(999999999), false);
  });
});

describe("navigateur partagé : sessions attachées", () => {
  test("deux sessions s'attachent au même navigateur, sans second profil", () => {
    const dir = tempDir();
    const a = acquireSession(dir, 100, new Date("2026-12-12T10:00:00Z"), "session A");
    const b = acquireSession(dir, 200, new Date("2026-12-12T10:01:00Z"), "session B");
    assert.equal(a.pid, 100);
    assert.equal(b.pid, 200);
    const { attached } = sessionInventory(dir, always);
    assert.deepEqual(attached.map((lease) => lease.pid), [100, 200]);
  });

  test("un bail d'un pid mort est récupéré au lieu de bloquer", () => {
    const dir = tempDir();
    acquireSession(dir, 424242, new Date("2026-12-12T09:00:00Z"));
    acquireSession(dir, process.pid, new Date("2026-12-12T10:00:00Z"));
    const { attached, stale } = sessionInventory(dir);
    assert.deepEqual(attached.map((lease) => lease.pid), [process.pid]);
    assert.deepEqual(stale.map((lease) => lease.pid), [424242]);
    assert.equal(releaseSession(dir, 424242), true);
    assert.equal(sessionInventory(dir).stale.length, 0);
  });

  test("une session ne libère que son propre bail", () => {
    const dir = tempDir();
    acquireSession(dir, 123, new Date());
    assert.equal(releaseSession(dir, 999), false);
    assert.equal(existsSync(join(dir, "session-123.json")), true);
    assert.equal(releaseSession(dir, 123), true);
    assert.equal(existsSync(join(dir, "session-123.json")), false);
  });

  test("un fichier de session corrompu est retiré, jamais fatal", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "session-4.json"), "{ pas du json");
    assert.deepEqual(sessionInventory(dir, always).attached, []);
    assert.equal(existsSync(join(dir, "session-4.json")), false);
  });
});

describe("navigateur partagé : verrou de lancement", () => {
  test("un seul lanceur à la fois, le verrou se rend", () => {
    const dir = tempDir();
    assert.equal(acquireBrowserLock(dir), true);
    assert.equal(acquireBrowserLock(dir), false);
    releaseBrowserLock(dir);
    assert.equal(acquireBrowserLock(dir), true);
    releaseBrowserLock(dir);
  });

  test("un verrou laissé par un lanceur mort est déclaré périmé", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "browser.lock"), { recursive: true });
    writeFileSync(join(dir, "browser.lock", "owner.json"), JSON.stringify({ pid: 999999999 }), "utf8");
    assert.equal(lockIsStale(dir), true);
    writeFileSync(join(dir, "browser.lock", "owner.json"), JSON.stringify({ pid: process.pid }), "utf8");
    assert.equal(lockIsStale(dir), false);
  });

  test("le verrou de profil Chromium est lu sur disque", () => {
    const profile = tempDir();
    assert.equal(profileLocked(profile), false);
    writeFileSync(join(profile, "SingletonLock"), "");
    assert.equal(profileLocked(profile), true);
  });

  test("le dossier des baux se déplace par variable d'environnement", () => {
    assert.equal(leaseDir({ NOVAHIZ_PLAYWRIGHT_LEASES: "C:/tmp/leases" }), "C:/tmp/leases");
    assert.match(leaseDir({}), /playwright-leases$/);
  });
});
