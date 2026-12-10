// P14 — garde sur les archives de déploiement.
//
// Incident : un paquet Laravel pour hébergement mutualisé partait tel quel, avec
// `project-memory/` (le coffre de credentials), un `.env` vivant et
// `node_modules/` ; une autre fois l'archive avait été écrite dans le dossier
// qu'elle archivait et se contenait elle-même.
//
// Les fixtures sont de vraies archives (zip à répertoire central, tar + gzip),
// construites ici sans dépendance, pour que le lecteur soit prouvé sur le
// format réel et pas sur une maquette.
import { describe, test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";

import { inspectArchive } from "../src/deploy-archive.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "src", "cli.ts");
const sandbox = mkdtempSync(join(tmpdir(), "novahiz-deploy-"));
after(() => rmSync(sandbox, { recursive: true, force: true }));

function put(name: string, data: Buffer): string {
  const path = join(sandbox, name);
  writeFileSync(path, data);
  return path;
}

// ---------------------------------------------------------------------------
// Fixture builders: a real zip and a real tar
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

type ZipFixture = { name: string; data?: Buffer; mode?: number };

function makeZip(entries: ZipFixture[]): Buffer {
  const parts: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const data = entry.data ?? Buffer.alloc(0);
    const name = Buffer.from(entry.name, "utf8");
    const mode = entry.mode ?? 0o100644;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 30, 4); // made by Unix, v3.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((mode << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, eocd]);
}

type TarFixture = { name: string; data?: Buffer; type?: string; link?: string };

function tarHeader(name: string, size: number, type: string, link: string): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, "utf8");
  header.write("0000644\0", 100, "ascii");
  header.write("0000000\0", 108, "ascii");
  header.write("0000000\0", 116, "ascii");
  header.write(size.toString(8).padStart(11, "0") + "\0", 124, "ascii");
  header.write("00000000000\0", 136, "ascii");
  header.write("        ", 148, "ascii");
  header.write(type, 156, "ascii");
  header.write(link, 157, 100, "utf8");
  header.write("ustar\0", 257, "ascii");
  header.write("00", 263, "ascii");
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");
  return header;
}

function makeTar(entries: TarFixture[]): Buffer {
  const blocks: Buffer[] = [];
  for (const entry of entries) {
    const data = entry.data ?? Buffer.alloc(0);
    blocks.push(tarHeader(entry.name, data.length, entry.type ?? "0", entry.link ?? ""));
    if (data.length > 0) {
      blocks.push(data);
      const pad = (512 - (data.length % 512)) % 512;
      if (pad > 0) blocks.push(Buffer.alloc(pad));
    }
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

// ---------------------------------------------------------------------------

describe("P14: deployment archive guard", () => {
  test("une archive propre passe sans finding", () => {
    const path = put(
      "clean.zip",
      makeZip([
        { name: "artisan", data: Buffer.from("#!/usr/bin/env php\n") },
        { name: "app/Models/User.php", data: Buffer.from("<?php\n") },
        { name: "public/", mode: 0o040755 }
      ])
    );
    const verdict = inspectArchive(path);
    assert.equal(verdict.format, "zip");
    assert.equal(verdict.entries, 3);
    assert.equal(verdict.ok, true, JSON.stringify(verdict.findings));
    assert.deepEqual(verdict.findings, []);
    assert.ok(verdict.uncompressedBytes > 0);
  });

  test("un .env ou le coffre de credentials est une erreur", () => {
    const path = put(
      "secrets.zip",
      makeZip([
        { name: ".env", data: Buffer.from("DB_PASSWORD=hunter2\n") },
        { name: ".env.example", data: Buffer.from("DB_PASSWORD=\n") },
        { name: "project-memory/.credentials.vault.json", data: Buffer.from("{}") },
        { name: "config/app.php", data: Buffer.from("<?php\n") }
      ])
    );
    const verdict = inspectArchive(path);
    assert.equal(verdict.ok, false);
    const secrets = verdict.findings.filter((finding) => finding.code === "secret").map((finding) => finding.path);
    assert.deepEqual(secrets.sort(), [".env", "project-memory/.credentials.vault.json"]);
    assert.ok(!secrets.includes(".env.example"), ".env.example n'est pas un secret");
  });

  test("une entree qui sort de la racine est une erreur", () => {
    const path = put(
      "evil.zip",
      makeZip([
        { name: "../../etc/cron.d/backdoor", data: Buffer.from("x") },
        { name: "C:\\Windows\\System32\\evil.dll", data: Buffer.from("x") }
      ])
    );
    const verdict = inspectArchive(path);
    assert.equal(verdict.ok, false);
    assert.equal(verdict.findings.filter((finding) => finding.code === "traversal").length, 2);
  });

  test("node_modules et caches sont des avertissements, plafonnes", () => {
    const entries: ZipFixture[] = [];
    for (let index = 0; index < 9; index += 1) {
      entries.push({ name: `node_modules/pkg/file${index}.js`, data: Buffer.from("x") });
    }
    const path = put("heavy.zip", makeZip(entries));
    const verdict = inspectArchive(path);
    assert.equal(verdict.ok, true, "un avertissement ne bloque pas le deploiement");
    const junk = verdict.findings.filter((finding) => finding.code === "junk");
    assert.equal(junk.length, 6, "5 details + 1 resume");
    assert.ok(junk.some((finding) => /4 more junk entries/.test(finding.message)));
  });

  test("une archive qui se contient elle-meme est une erreur", () => {
    const path = put(
      "self.zip",
      makeZip([
        { name: "self.zip", data: Buffer.from("PK") },
        { name: "app/index.php", data: Buffer.from("<?php\n") }
      ])
    );
    const verdict = inspectArchive(path);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.findings.some((finding) => finding.code === "self"));
  });

  test("tar.gz : en-tetes lus, symlink sortant en erreur, symlink interne en avertissement", () => {
    const clean = put("package.tar.gz", gzipSync(makeTar([{ name: "app/index.php", data: Buffer.from("<?php\n") }])));
    const cleanVerdict = inspectArchive(clean);
    assert.equal(cleanVerdict.format, "tar.gz");
    assert.equal(cleanVerdict.entries, 1);
    assert.equal(cleanVerdict.ok, true, JSON.stringify(cleanVerdict.findings));

    const withLinks = put(
      "links.tar.gz",
      gzipSync(
        makeTar([
          { name: "public/storage", type: "2", link: "storage/app/public" },
          { name: "escape", type: "2", link: "/etc/passwd" },
          { name: ".env", data: Buffer.from("APP_KEY=base64:xyz\n") }
        ])
      )
    );
    const verdict = inspectArchive(withLinks);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.findings.some((finding) => finding.code === "symlink" && finding.severity === "warn"));
    assert.ok(verdict.findings.some((finding) => finding.code === "symlink-escape" && finding.severity === "error"));
    assert.ok(verdict.findings.some((finding) => finding.code === "secret" && finding.path === ".env"));
  });

  test("une archive tronquee est signalee, pas devinee", () => {
    const full = makeTar([{ name: "big.bin", data: Buffer.alloc(4096, 1) }]);
    const truncated = put("truncated.tar.gz", gzipSync(full.subarray(0, 700)));
    const verdict = inspectArchive(truncated);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.findings.some((finding) => finding.code === "truncated"));
  });

  test("un fichier illisible ne fait pas planter l'inspection", () => {
    const garbage = put("garbage.zip", Buffer.from("not really a zip"));
    const verdict = inspectArchive(garbage);
    assert.equal(verdict.ok, false);
    assert.equal(verdict.findings[0].code, "unreadable");

    const missing = inspectArchive(join(sandbox, "absent.zip"));
    assert.equal(missing.ok, false);
    assert.equal(missing.findings[0].code, "unreadable");
  });

  test("CLI : exit 1 sur une archive a secret, exit 0 sur une archive propre, --json lisible", () => {
    const dirty = put("dirty.zip", makeZip([{ name: ".env", data: Buffer.from("X=1") }]));
    const clean = put("fine.zip", makeZip([{ name: "index.php", data: Buffer.from("<?php") }]));
    const run = (args: string[]) => {
      const result = spawnSync(process.execPath, ["--experimental-strip-types", cli, "deploy", ...args], {
        encoding: "utf8",
        cwd: sandbox,
        windowsHide: true
      });
      return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
    };

    const bad = run(["check", dirty]);
    assert.equal(bad.status, 1, bad.stdout + bad.stderr);
    assert.match(bad.stdout, /NOT OK/);
    assert.match(bad.stdout, /secret/);

    const good = run(["check", clean]);
    assert.equal(good.status, 0, good.stdout + good.stderr);
    assert.match(good.stdout, /OK/);

    const json = run(["check", dirty, "--json"]);
    assert.equal(json.status, 1);
    const payload = JSON.parse(json.stdout) as { ok: boolean; archives: Array<{ ok: boolean; findings: unknown[] }> };
    assert.equal(payload.ok, false);
    assert.equal(payload.archives.length, 1);
    assert.ok(payload.archives[0].findings.length > 0);

    const none = run(["check"]);
    assert.equal(none.status, 2);

    // Un dossier s'etend aux archives qu'il contient directement.
    const directory = run(["check", sandbox]);
    assert.equal(directory.status, 1, "le dossier contient au moins une archive en erreur");
  });
});
