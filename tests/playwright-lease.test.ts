// Bail de profils Playwright (LOT 1) : attribution par session, recuperation
// des baux perimes, liberation. Tout est pur ou en temporaire, aucun navigateur.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";

import {
  acquire,
  inventory,
  MAX_SLOTS,
  pickSlot,
  processAlive,
  profileForSlot,
  purgeStale,
  readLeases,
  reclaimStale,
  release
} from "../src/playwright-lease.ts";

const made: string[] = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-lease-"));
  made.push(dir);
  return dir;
}

const never = () => false;
const always = () => true;
const unlocked = () => false;

describe("playwright-lease : attribution", () => {
  test("le slot 0 garde le profil de base, les suivants sont freres", () => {
    assert.equal(profileForSlot("C:/p/playwright-profile", 0), "C:/p/playwright-profile");
    assert.equal(profileForSlot("C:/p/playwright-profile", 1), "C:/p/playwright-profile-1");
    assert.equal(profileForSlot("C:/p/playwright-profile", 3), "C:/p/playwright-profile-3");
  });

  test("un pid vivant est reconnu, un pid impossible ne l'est pas", () => {
    assert.equal(processAlive(process.pid), true);
    assert.equal(processAlive(0), false);
    assert.equal(processAlive(-1), false);
    assert.equal(processAlive(999999999), false);
  });

  test("pickSlot saute les slots tenus et verrouilles, et rend null quand tout est pris", () => {
    const active = [
      { slot: 0, profile: "p", pid: 1, startedAt: "", label: "" },
      { slot: 2, profile: "p-2", pid: 2, startedAt: "", label: "" }
    ];
    const locked = (slot: number) => slot === 1;
    assert.equal(pickSlot(active, locked), 3);
    assert.equal(pickSlot(active, () => true), null);
    const all = Array.from({ length: MAX_SLOTS }, (_, slot) => ({ slot, profile: `p-${slot}`, pid: slot + 1, startedAt: "", label: "" }));
    assert.equal(pickSlot(all, unlocked), null);
  });

  test("reclaimStale separe vivants et perimes sans effacer", () => {
    const leases = [
      { slot: 0, profile: "a", pid: 10, startedAt: "", label: "" },
      { slot: 1, profile: "b", pid: 11, startedAt: "", label: "" }
    ];
    const { active, stale } = reclaimStale(leases, (pid) => pid === 10);
    assert.deepEqual(active.map((lease) => lease.slot), [0]);
    assert.deepEqual(stale.map((lease) => lease.slot), [1]);
  });
});

describe("playwright-lease : fichiers de bail", () => {
  test("acquire attribue un slot libre, puis le suivant si le premier est tenu", () => {
    const dir = tempDir();
    const first = acquire(dir, "C:/base", 100, new Date("2026-12-09T10:00:00Z"), always, unlocked, "session A");
    assert.ok(first);
    assert.equal(first.slot, 0);
    assert.equal(first.profile, "C:/base");
    const second = acquire(dir, "C:/base", 200, new Date("2026-12-09T10:01:00Z"), always, unlocked, "session B");
    assert.ok(second);
    assert.equal(second.slot, 1);
    assert.equal(second.profile, "C:/base-1");
    assert.equal(readLeases(dir).length, 2);
  });

  test("un bail d'un pid mort est recupere au lieu de bloquer", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "slot-0.json"), JSON.stringify({ slot: 0, profile: "C:/base", pid: 424242, startedAt: "x", label: "" }));
    const lease = acquire(dir, "C:/base", process.pid, new Date(), never, unlocked);
    assert.ok(lease);
    assert.equal(lease.slot, 0);
    assert.equal(readLeases(dir).length, 1);
  });

  test("un profil verrouille sur disque est saute meme sans bail", () => {
    const dir = tempDir();
    const lease = acquire(dir, "C:/base", 1, new Date(), never, (profile) => profile === "C:/base");
    assert.ok(lease);
    assert.equal(lease.slot, 1);
  });

  test("release ne libere que son propre bail", () => {
    const dir = tempDir();
    const lease = acquire(dir, "C:/base", 123, new Date(), always, unlocked);
    assert.ok(lease);
    assert.equal(release(dir, lease.slot, 999), false);
    assert.equal(existsSync(join(dir, `slot-${lease.slot}.json`)), true);
    assert.equal(release(dir, lease.slot, 123), true);
    assert.equal(existsSync(join(dir, `slot-${lease.slot}.json`)), false);
  });

  test("un fichier corrompu est retire, jamais fatal", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "slot-4.json"), "{ pas du json");
    assert.deepEqual(readLeases(dir), []);
    assert.equal(existsSync(join(dir, "slot-4.json")), false);
  });

  test("purgeStale efface exactement les baux perimes", () => {
    const dir = tempDir();
    acquire(dir, "C:/base", 1, new Date(), always, unlocked);
    writeFileSync(join(dir, "slot-5.json"), JSON.stringify({ slot: 5, profile: "p", pid: 999999999, startedAt: "", label: "" }));
    const { stale } = inventory(dir, (pid) => pid === 1);
    assert.equal(stale.length, 1);
    assert.equal(purgeStale(dir, stale), 1);
    assert.equal(readLeases(dir).length, 1);
  });

  test("l'inventaire expose pid et date du bail actif", () => {
    const dir = tempDir();
    acquire(dir, "C:/base", process.pid, new Date("2026-12-09T12:00:00Z"), always, unlocked, "session C");
    const { active } = inventory(dir);
    assert.equal(active.length, 1);
    assert.equal(active[0].label, "session C");
    assert.match(active[0].startedAt, /^2026-12-09T12:00:00/);
    const stored = JSON.parse(readFileSync(join(dir, "slot-0.json"), "utf8"));
    assert.equal(stored.pid, process.pid);
  });
});
