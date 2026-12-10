/**
 * Read-only inspection of a deployment archive before it leaves the machine.
 *
 * Incident (P14): a Laravel package built for shared hosting was uploaded
 * as-is. Nothing had looked inside it: it carried `project-memory/` (the
 * credential vault and its metadata index), a live `.env` with database
 * credentials, and `node_modules/`, which made the upload slow and the
 * extraction fail on the quota. On another run the archive had been written
 * inside the very folder it archived, so it contained a truncated copy of
 * itself.
 *
 * Nothing here extracts anything. The archive's own table of contents is read
 * (zip central directory; tar headers after gunzip), each entry is classified,
 * and the caller decides what to do with the findings. A guard that extracts to
 * inspect would be the bug it is meant to catch.
 */
import { readFileSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

export type ArchiveFormat = "zip" | "tar" | "tar.gz" | "unknown";
export type EntryKind = "file" | "dir" | "symlink" | "hardlink" | "other";
export type FindingCode =
  | "secret"
  | "traversal"
  | "symlink-escape"
  | "symlink"
  | "self"
  | "nested-archive"
  | "junk"
  | "empty"
  | "unreadable"
  | "truncated";

export type ArchiveFinding = {
  severity: "error" | "warn" | "info";
  code: FindingCode;
  path: string;
  message: string;
};

export type ArchiveVerdict = {
  archive: string;
  format: ArchiveFormat;
  entries: number;
  /** Sum of the uncompressed sizes declared by the archive. */
  uncompressedBytes: number;
  /** Size of the archive on disk. */
  archiveBytes: number;
  findings: ArchiveFinding[];
  ok: boolean;
};

type RawEntry = { path: string; size: number; kind: EntryKind; linkTarget?: string };

/** A malformed or unsupported archive: the caller reports it, never crashes. */
export class ArchiveError extends Error {}

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_INSPECT_BYTES = 1024 * 1024 * 1024;
const MAX_FINDINGS_PER_CODE = 5;

// ---------------------------------------------------------------------------
// zip: central directory
// ---------------------------------------------------------------------------

const ZIP_EOCD = 0x06054b50;
const ZIP_EOCD64 = 0x06064b50;
const ZIP_LOCATOR64 = 0x07064b50;
const ZIP_CENTRAL = 0x02014b50;

function findEocd(buf: Buffer): number {
  const lowest = Math.max(0, buf.length - 22 - 0xffff);
  for (let offset = buf.length - 22; offset >= lowest; offset -= 1) {
    if (buf.readUInt32LE(offset) === ZIP_EOCD) return offset;
  }
  return -1;
}

function readZipEntries(buf: Buffer): RawEntry[] {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new ArchiveError("zip: end of central directory not found (truncated?)");
  let total = buf.readUInt16LE(eocd + 10);
  let cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOffset === 0xffffffff) {
    const locator = eocd - 20;
    if (locator >= 0 && buf.readUInt32LE(locator) === ZIP_LOCATOR64) {
      const record = Number(buf.readBigUInt64LE(locator + 8));
      if (record + 56 <= buf.length && buf.readUInt32LE(record) === ZIP_EOCD64) {
        total = Number(buf.readBigUInt64LE(record + 32));
        cdOffset = Number(buf.readBigUInt64LE(record + 48));
      }
    }
  }
  const entries: RawEntry[] = [];
  let cursor = cdOffset;
  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== ZIP_CENTRAL) {
      throw new ArchiveError(`zip: central directory entry ${index} is malformed`);
    }
    const nameLength = buf.readUInt16LE(cursor + 28);
    const extraLength = buf.readUInt16LE(cursor + 30);
    const commentLength = buf.readUInt16LE(cursor + 32);
    const external = buf.readUInt32LE(cursor + 38);
    const name = buf.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    // Unix mode lives in the high 16 bits when the entry was made on Unix.
    const mode = external >>> 16;
    const fileType = mode & 0o170000;
    const kind: EntryKind =
      fileType === 0o120000 ? "symlink" : name.endsWith("/") || fileType === 0o040000 ? "dir" : "file";
    // A zip64 entry stores its real size in the extra field; the low 32 bits
    // read 0xffffffff. Report it as unknown rather than lie about the number.
    const declared = buf.readUInt32LE(cursor + 24);
    entries.push({ path: name, size: declared === 0xffffffff ? 0 : declared, kind });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

// ---------------------------------------------------------------------------
// tar: 512-byte headers, after gunzip when needed
// ---------------------------------------------------------------------------

const TAR_BLOCK = 512;

function cString(buf: Buffer, start: number, length: number): string {
  const slice = buf.subarray(start, start + length);
  const end = slice.indexOf(0);
  return slice.toString("utf8", 0, end === -1 ? slice.length : end);
}

function tarNumber(field: Buffer): number {
  if (field.length === 0) return 0;
  // GNU base-256 encoding for values that do not fit the octal field.
  if ((field[0] & 0x80) !== 0) {
    let value = field[0] & 0x7f;
    for (let index = 1; index < field.length; index += 1) value = value * 256 + field[index];
    return value;
  }
  const text = field.toString("ascii").replace(/\0[\s\S]*$/, "").trim();
  return text.length > 0 ? Number.parseInt(text, 8) || 0 : 0;
}

function readTarEntries(tar: Buffer): { entries: RawEntry[]; truncated: boolean } {
  const entries: RawEntry[] = [];
  let offset = 0;
  let paxPath: string | undefined;
  let paxLink: string | undefined;
  let longName: string | undefined;
  let longLink: string | undefined;
  while (offset + TAR_BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + TAR_BLOCK);
    if (header.every((byte) => byte === 0)) break;
    const size = tarNumber(header.subarray(124, 136));
    const flag = header[156] === 0 ? "0" : String.fromCharCode(header[156]);
    const dataStart = offset + TAR_BLOCK;
    const dataEnd = dataStart + size;
    if (dataEnd > tar.length) return { entries, truncated: true };
    const data = tar.subarray(dataStart, dataEnd);
    if (flag === "x" || flag === "g") {
      for (const record of data.toString("utf8").split("\n")) {
        const match = /^\d+ ([^=]+)=(.*)$/.exec(record);
        if (!match) continue;
        if (match[1] === "path") paxPath = match[2];
        else if (match[1] === "linkpath") paxLink = match[2];
      }
    } else if (flag === "L") {
      longName = data.toString("utf8").replace(/\0[\s\S]*$/, "");
    } else if (flag === "K") {
      longLink = data.toString("utf8").replace(/\0[\s\S]*$/, "");
    } else {
      const magic = cString(header, 257, 6);
      const prefix = magic.startsWith("ustar") ? cString(header, 345, 155) : "";
      const rawName = cString(header, 0, 100);
      const name = paxPath ?? longName ?? (prefix.length > 0 ? `${prefix}/${rawName}` : rawName);
      const linkTarget = paxLink ?? longLink ?? cString(header, 157, 100);
      const kind: EntryKind =
        flag === "0" || flag === "7"
          ? "file"
          : flag === "5"
            ? "dir"
            : flag === "2"
              ? "symlink"
              : flag === "1"
                ? "hardlink"
                : "other";
      entries.push({ path: name, size, kind, ...(linkTarget.length > 0 ? { linkTarget } : {}) });
      paxPath = undefined;
      paxLink = undefined;
      longName = undefined;
      longLink = undefined;
    }
    offset = dataStart + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }
  return { entries, truncated: false };
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}

function segments(path: string): string[] {
  return normalizePath(path).split("/").filter((segment) => segment.length > 0 && segment !== ".");
}

const SECRET_DIRS = new Set(["project-memory", ".git", ".ssh", ".aws", ".gnupg", ".novahiz"]);
const JUNK_DIRS = new Set(["node_modules", "__MACOSX", ".cache", ".next", ".nuxt", ".parcel-cache", ".turbo"]);
const JUNK_NAMES = new Set([".DS_Store", "Thumbs.db"]);
const SAFE_ENV = /^\.env\.(example|sample|template|dist)$/;

function isSecretPath(path: string): boolean {
  const parts = segments(path);
  if (parts.some((segment) => SECRET_DIRS.has(segment.toLowerCase()))) return true;
  const name = parts[parts.length - 1] ?? "";
  if (name === ".env" || (/^\.env\./.test(name) && !SAFE_ENV.test(name))) return true;
  if (/\.(pem|key|p12|pfx|jks|keystore)$/i.test(name)) return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)$/.test(name)) return true;
  return [".credentials.vault.json", ".credentials-audit.log", ".npmrc", ".netrc", "auth.json"].includes(name);
}

function isJunkPath(path: string): boolean {
  const parts = segments(path);
  if (parts.some((segment) => JUNK_DIRS.has(segment))) return true;
  const name = parts[parts.length - 1] ?? "";
  return JUNK_NAMES.has(name) || /\.(log|sqlite|sqlite3)$/i.test(name) || /^npm-debug/.test(name);
}

function isTraversal(path: string): boolean {
  const normalized = normalizePath(path);
  if (normalized.startsWith("/")) return true;
  if (/^[A-Za-z]:/.test(normalized)) return true;
  return normalized.split("/").some((segment) => segment === "..");
}

function isNestedArchive(path: string): boolean {
  return /\.(zip|tar|tgz|tar\.gz|rar|7z)$/i.test(normalizePath(path));
}

function escapesRoot(target: string): boolean {
  const normalized = normalizePath(target);
  return normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized) || normalized.split("/").includes("..");
}

function classifyEntry(entry: RawEntry, archiveName: string): ArchiveFinding[] {
  const findings: ArchiveFinding[] = [];
  const path = normalizePath(entry.path);
  // The archive contains itself: it was built inside the tree it archives.
  if (basename(path) === archiveName && isNestedArchive(path)) {
    findings.push({
      severity: "error",
      code: "self",
      path,
      message: "the archive contains a copy of itself: it was built inside the folder it archives"
    });
  }
  if (isTraversal(path)) {
    findings.push({
      severity: "error",
      code: "traversal",
      path,
      message: "entry escapes the extraction root (absolute path or '..'): extracting it can overwrite files outside the target"
    });
  }
  if (entry.kind === "symlink") {
    if (entry.linkTarget !== undefined && escapesRoot(entry.linkTarget)) {
      findings.push({
        severity: "error",
        code: "symlink-escape",
        path,
        message: `symlink points outside the extraction root (${entry.linkTarget})`
      });
    } else {
      findings.push({
        severity: "warn",
        code: "symlink",
        path,
        message:
          entry.linkTarget !== undefined
            ? `symlink (${entry.linkTarget}): the extractor must not follow it`
            : "symlink entry: the extractor must not follow it"
      });
    }
  }
  if (isSecretPath(path)) {
    findings.push({
      severity: "error",
      code: "secret",
      path,
      message: "looks like a credential or private state: it must not leave this machine in an archive"
    });
  }
  if (isNestedArchive(path) && basename(path) !== archiveName) {
    findings.push({ severity: "warn", code: "nested-archive", path, message: "archive inside the archive" });
  }
  if (isJunkPath(path)) {
    findings.push({ severity: "warn", code: "junk", path, message: "build or cache artifact: upload weight without use" });
  }
  return findings;
}

/** Keep the report readable: cap each code and say how many were hidden. */
function capFindings(findings: ArchiveFinding[]): ArchiveFinding[] {
  const counts = new Map<FindingCode, number>();
  const kept: ArchiveFinding[] = [];
  for (const finding of findings) {
    const seen = counts.get(finding.code) ?? 0;
    counts.set(finding.code, seen + 1);
    if (seen < MAX_FINDINGS_PER_CODE) kept.push(finding);
  }
  for (const [code, total] of counts) {
    if (total > MAX_FINDINGS_PER_CODE) {
      const example = findings.find((finding) => finding.code === code);
      kept.push({
        severity: example?.severity ?? "warn",
        code,
        path: "…",
        message: `${total - MAX_FINDINGS_PER_CODE} more ${code} entries`
      });
    }
  }
  return kept;
}

function detectFormat(name: string, buf: Buffer): ArchiveFormat {
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return "zip";
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) return "tar.gz";
  if (/\.zip$/i.test(name)) return "zip";
  if (/\.(tgz|tar\.gz)$/i.test(name)) return "tar.gz";
  if (/\.tar$/i.test(name) || (buf.length > 262 && buf.toString("ascii", 257, 262) === "ustar")) return "tar";
  return "unknown";
}

const EMPTY_VERDICT: Omit<ArchiveVerdict, "archive" | "findings" | "ok"> = {
  format: "unknown",
  entries: 0,
  uncompressedBytes: 0,
  archiveBytes: 0
};

/** Inspect one archive. Never throws: a bad file becomes an `unreadable` finding. */
export function inspectArchive(path: string): ArchiveVerdict {
  const archive = resolve(path);
  const fail = (code: FindingCode, message: string, extra: Partial<ArchiveVerdict> = {}): ArchiveVerdict => ({
    ...EMPTY_VERDICT,
    ...extra,
    archive,
    findings: [{ severity: "error", code, path: basename(archive), message }],
    ok: false
  });
  let buf: Buffer;
  let info;
  try {
    info = statSync(archive);
  } catch {
    return fail("unreadable", "file not found");
  }
  if (!info.isFile()) return fail("unreadable", "not a regular file");
  if (info.size > MAX_ARCHIVE_BYTES) {
    return fail("unreadable", `archive is larger than ${MAX_ARCHIVE_BYTES} bytes; refusing to load it in memory`, {
      archiveBytes: info.size
    });
  }
  try {
    buf = readFileSync(archive);
  } catch (error) {
    return fail("unreadable", String((error as Error).message ?? error));
  }
  const format = detectFormat(archive, buf);
  if (format === "unknown") return fail("unreadable", "not a zip, tar or tar.gz archive", { archiveBytes: buf.length });

  let entries: RawEntry[];
  const findings: ArchiveFinding[] = [];
  try {
    if (format === "zip") {
      entries = readZipEntries(buf);
    } else {
      let tar = buf;
      if (format === "tar.gz") {
        try {
          tar = gunzipSync(buf, { maxOutputLength: MAX_INSPECT_BYTES });
        } catch (error) {
          return fail("unreadable", `tar.gz: ${String((error as Error).message ?? error)}`, { archiveBytes: buf.length });
        }
      }
      const read = readTarEntries(tar);
      entries = read.entries;
      if (read.truncated) {
        findings.push({
          severity: "error",
          code: "truncated",
          path: basename(archive),
          message: "the archive is truncated: the entry list stops where the data does"
        });
      }
    }
  } catch (error) {
    return fail("unreadable", String((error as Error).message ?? error), { archiveBytes: buf.length });
  }

  const archiveName = basename(archive);
  for (const entry of entries) findings.push(...classifyEntry(entry, archiveName));
  if (entries.length === 0) {
    findings.push({ severity: "warn", code: "empty", path: basename(archive), message: "archive has no entries" });
  }
  const capped = capFindings(findings);
  return {
    archive,
    format,
    entries: entries.length,
    uncompressedBytes: entries.reduce((sum, entry) => sum + entry.size, 0),
    archiveBytes: buf.length,
    findings: capped,
    ok: !capped.some((finding) => finding.severity === "error")
  };
}
