#!/usr/bin/env node
// git-mcp — serveur MCP stdio, lecture seule, pour les dépôts git.
// Zéro dépendance npm : node:child_process + node:fs + node:path.
// Protocole : JSON-RPC newline-delimited (initialize / tools/list / tools/call / ping).
// Mode test : node index.mjs --call <outil>  (JSON des arguments sur stdin).
//
// Audit MCP 2026-11-24 : capacité git auparavant intégrée à novahiz-search
// (lodestone_git), indisponible quand ce serveur était bloqué. Serveur dédié,
// sans écriture, avec bornes explicites et chemins validés.

import { createInterface } from "node:readline";
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const SERVER_INFO = { name: "git-mcp", version: "0.1.0" };
const SUPPORTED_PROTOCOLS = ["2024-11-05", "2025-06-18", "2025-11-25"];
const DEFAULT_PROTOCOL = "2025-11-25";

const GIT_TIMEOUT_MS = 15_000;
const GIT_MAX_BUFFER = 5 * 1024 * 1024;
const MAX_DIFF_LINES = 500;
const MAX_OUTPUT_CHARS = 60_000;

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};

// --- validation -----------------------------------------------------------

function clamp(value, def, min, max) {
  if (value === undefined || value === null) return def;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid params: nombre attendu (reçu ${typeof value})`);
  }
  return Math.min(Math.max(Math.trunc(value), min), max);
}

function resolveRoot(raw) {
  const candidate = typeof raw === "string" && raw.trim().length > 0 ? raw : process.cwd();
  let root;
  try {
    root = realpathSync(resolve(candidate));
  } catch {
    throw new Error("Invalid params: root introuvable");
  }
  try {
    if (!statSync(root).isDirectory()) throw new Error("Invalid params: root n'est pas un dossier");
  } catch (error) {
    if (String(error.message).startsWith("Invalid params:")) throw error;
    throw new Error("Invalid params: root introuvable");
  }
  return root;
}

/** Accepte uniquement un chemin relatif de work tree. */
function safeFile(value, required = false) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new Error("Invalid params: file est requis");
    return undefined;
  }
  if (typeof value !== "string") throw new Error("Invalid params: file doit être une chaîne");
  const relative = value.trim().replace(/\\/g, "/");
  if (relative.length === 0) {
    if (required) throw new Error("Invalid params: file est requis");
    return undefined;
  }
  if (isAbsolute(value) || /^[A-Za-z]:/.test(relative) || relative.startsWith("/")) {
    throw new Error("Invalid params: chemin absolu refusé (utiliser un chemin relatif au dépôt)");
  }
  if (relative.split("/").includes("..")) {
    throw new Error("Invalid params: segment '..' refusé");
  }
  return relative;
}

function cleanText(raw, root) {
  const masked = String(raw)
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split(root.replace(/\\/g, "\\\\"))
    .join("<root>");
  const capped = masked.length > MAX_OUTPUT_CHARS ? `${masked.slice(0, MAX_OUTPUT_CHARS)}\n…[tronqué]` : masked;
  return capped;
}

// --- git ------------------------------------------------------------------

function runGit(root, args) {
  try {
    return execFileSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_MAX_BUFFER,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
  } catch (error) {
    const detail = String(error?.stderr ?? error?.message ?? error).trim().slice(0, 240);
    throw new Error(`Invalid params: git ${args[0]} a échoué — ${cleanText(detail, root)}`);
  }
}

function requireRepo(root) {
  let out;
  try {
    out = runGit(root, ["rev-parse", "--is-inside-work-tree"]);
  } catch {
    return false;
  }
  return out.trim() === "true";
}

function notRepo(root) {
  return { repo: false, root, hint: "La racine fournie n'est pas un work tree git." };
}

function gitStatus(root) {
  if (!requireRepo(root)) return notRepo(root);
  let branch = null;
  try {
    branch = runGit(root, ["rev-parse", "--abbrev-ref", "HEAD"]).trim() || null;
  } catch {
    // Dépôt sans commit : la branche n'existe pas encore, le statut reste lisible.
  }
  const porcelain = runGit(root, ["status", "--porcelain=v1", "-uall"]);
  const staged = [];
  const modified = [];
  const untracked = [];
  const conflicted = [];
  for (const line of porcelain.split("\n")) {
    if (line.length < 3) continue;
    const code = line.slice(0, 2);
    const path = line.slice(3);
    if (code === "??") {
      untracked.push(path);
      continue;
    }
    if (code[0] === "U" || code[1] === "U" || code === "AA" || code === "DD") conflicted.push(path);
    if (code[0] !== " " && code[0] !== "?") staged.push(path);
    if (code[1] === "M" || code[1] === "D" || code[1] === "T") modified.push(path);
  }
  return {
    repo: true,
    root,
    branch,
    staged,
    modified,
    untracked,
    conflicted,
    clean: staged.length + modified.length + untracked.length + conflicted.length === 0
  };
}

function gitLog(root, args) {
  if (!requireRepo(root)) return notRepo(root);
  const limit = clamp(args.limit, 20, 1, 100);
  const file = safeFile(args.file);
  const argv = ["log", "-n", String(limit), "--pretty=format:%h|%an|%ad|%s", "--date=short"];
  if (file) argv.push("--", file);
  let out;
  try {
    out = runGit(root, argv);
  } catch (error) {
    if (String(error.message).includes("does not have any commits")) {
      return { repo: true, root, count: 0, commits: [], note: "Dépôt sans commit." };
    }
    throw error;
  }
  const commits = out.split("\n").filter((line) => line.length > 0).map((line) => {
    const [hash, author, date, ...rest] = line.split("|");
    return { hash, author, date, subject: rest.join("|") };
  });
  return { repo: true, root, count: commits.length, commits };
}

function gitDiff(root, args) {
  if (!requireRepo(root)) return notRepo(root);
  const staged = args.staged === true;
  const file = safeFile(args.file);
  const maxLines = clamp(args.maxLines, 200, 1, MAX_DIFF_LINES);
  const argv = ["diff", "--no-color", "--no-ext-diff"];
  if (staged) argv.push("--cached");
  if (file) argv.push("--", file);
  const lines = runGit(root, argv).split("\n");
  const truncated = lines.length > maxLines;
  return {
    repo: true,
    root,
    staged,
    file: file ?? null,
    lines: truncated ? lines.slice(0, maxLines) : lines,
    truncated
  };
}

function gitBlame(root, args) {
  if (!requireRepo(root)) return notRepo(root);
  const file = safeFile(args.file, true);
  const start = clamp(args.start, 1, 1, 1_000_000);
  const count = clamp(args.count, 40, 1, 200);
  const out = runGit(root, ["blame", "--line-porcelain", "-L", `${start},${start + count - 1}`, "--", file]);
  const entries = [];
  let current = null;
  let author = "";
  let date = "";
  let summary = "";
  for (const raw of out.split("\n")) {
    const header = /^([0-9a-f]{40}) (\d+) (\d+)(?: (\d+))?$/.exec(raw);
    if (header) {
      if (current) entries.push({ line: current.line, commit: current.commit, author, date, summary });
      current = { commit: header[1].slice(0, 8), line: Number(header[3]) };
      author = "";
      date = "";
      summary = "";
      continue;
    }
    if (!current) continue;
    if (raw.startsWith("author ")) author = raw.slice(7);
    else if (raw.startsWith("author-time ")) {
      const seconds = Number(raw.slice(12));
      if (Number.isFinite(seconds)) date = new Date(seconds * 1000).toISOString().slice(0, 10);
    } else if (raw.startsWith("summary ")) summary = raw.slice(8);
  }
  if (current) entries.push({ line: current.line, commit: current.commit, author, date, summary });
  return { repo: true, root, file, entries, count: entries.length };
}

function gitBranches(root) {
  if (!requireRepo(root)) return notRepo(root);
  const out = runGit(root, ["for-each-ref", "--format=%(refname:short)|%(upstream:short)|%(objectname:short)", "refs/heads"]);
  let current = null;
  try {
    current = runGit(root, ["rev-parse", "--abbrev-ref", "HEAD"]).trim() || null;
  } catch {
    // Dépôt sans commit : HEAD n'existe pas encore.
  }
  const branches = out.split("\n").filter((line) => line.length > 0).map((line) => {
    const [name, upstream, hash] = line.split("|");
    return { name, current: name === current, upstream: upstream || null, hash };
  });
  return { repo: true, root, current, branches, count: branches.length };
}

function gitShow(root, args) {
  if (!requireRepo(root)) return notRepo(root);
  const hash = typeof args.hash === "string" ? args.hash.trim() : "";
  if (!/^[0-9a-fA-F]{7,40}$/.test(hash)) {
    throw new Error("Invalid params: hash doit être 7 à 40 caractères hexadécimaux");
  }
  const maxLines = clamp(args.maxLines, 120, 1, MAX_DIFF_LINES);
  const lines = runGit(root, ["show", "--no-color", "--no-ext-diff", "--format=fuller", "--stat", hash]).split("\n");
  const truncated = lines.length > maxLines;
  return {
    repo: true,
    root,
    hash,
    lines: truncated ? lines.slice(0, maxLines) : lines,
    truncated
  };
}

// --- definitions ----------------------------------------------------------

const rootProperty = { type: "string", description: "Racine du dépôt (défaut : cwd). Doit être un work tree git." };
const fileProperty = { type: "string", description: "Chemin relatif au dépôt (pas d'absolu, pas de '..')." };
const limitProperty = { type: "number", minimum: 1, maximum: 100, description: "Nombre maximum d'entrées (défaut 20, max 100)." };
const maxLinesProperty = { type: "number", minimum: 1, maximum: 500, description: "Nombre maximum de lignes (défaut 200, max 500)." };

function tool(name, description, properties, required) {
  return {
    name,
    title: name.replace(/^git_/, "Git "),
    description,
    annotations: { ...READ_ONLY },
    inputSchema: { type: "object", properties: { root: rootProperty, ...properties }, required, additionalProperties: false }
  };
}

const TOOLS = [
  tool("git_server_info", "Version du serveur, git disponible et outils supportés. Lecture seule.", {}, []),
  tool("git_status", "Branche courante, fichiers indexés, modifiés, non suivis et en conflit. Lecture seule.", {}, []),
  tool("git_log", "Commits récents (hash, auteur, date, sujet), optionnellement filtrés par fichier. Lecture seule.", {
    limit: limitProperty, file: fileProperty
  }, []),
  tool("git_diff", "Diff du work tree ou de l'index (--cached), optionnellement limité à un fichier. Lecture seule.", {
    staged: { type: "boolean", description: "Lire le diff de l'index au lieu du work tree (défaut false)." },
    file: fileProperty,
    maxLines: maxLinesProperty
  }, []),
  tool("git_blame", "Attribution ligne par ligne d'un fichier sur une plage. Lecture seule.", {
    file: { ...fileProperty, description: "Chemin relatif du fichier (requis)." },
    start: { type: "number", minimum: 1, maximum: 1000000, description: "Première ligne (défaut 1)." },
    count: { type: "number", minimum: 1, maximum: 200, description: "Nombre de lignes (défaut 40, max 200)." }
  }, ["file"]),
  tool("git_branches", "Branches locales avec branche courante, upstream et hash court. Lecture seule.", {}, []),
  tool("git_show", "Résumé et stat d'un commit (hash court ou complet). Lecture seule.", {
    hash: { type: "string", description: "Hash du commit, 7 à 40 caractères hexadécimaux." },
    maxLines: maxLinesProperty
  }, ["hash"])
];

// --- protocole ------------------------------------------------------------

function text(payload, isError = false) {
  return { resultType: "complete", content: [{ type: "text", text: JSON.stringify(payload) }], isError };
}

function callTool(name, args) {
  if (name === "git_server_info") {
    let version = "inconnue";
    try {
      version = execFileSync("git", ["--version"], { encoding: "utf8", timeout: 5000 }).trim();
    } catch {
      // git absent : les autres outils répondront {repo:false}.
    }
    return text({
      ...SERVER_INFO,
      git: version,
      tools: TOOLS.map((entry) => entry.name),
      limits: { log: 100, blame: 200, diffLines: 500 }
    });
  }
  const root = resolveRoot(args.root);
  if (name === "git_status") return text(gitStatus(root));
  if (name === "git_log") return text(gitLog(root, args));
  if (name === "git_diff") return text(gitDiff(root, args));
  if (name === "git_blame") return text(gitBlame(root, args));
  if (name === "git_branches") return text(gitBranches(root));
  if (name === "git_show") return text(gitShow(root, args));
  throw new Error(`Unknown tool: ${name}`);
}

function handle(message) {
  const msg = message ?? {};
  const id = msg.id ?? null;
  if (id === null) return null;
  const method = String(msg.method ?? "");
  const params = msg.params ?? {};
  if (method === "initialize") {
    const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : DEFAULT_PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    };
  }
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/call") {
    try {
      return { jsonrpc: "2.0", id, result: callTool(String(params.name ?? ""), params.arguments ?? {}) };
    } catch (error) {
      const raw = String(error?.message ?? error);
      const safe = raw.replace(/[A-Za-z]:\\[^\s"']+/g, "<chemin>");
      if (safe.startsWith("Unknown tool:")) return { jsonrpc: "2.0", id, error: { code: -32601, message: safe } };
      if (safe.startsWith("Invalid params:")) return { jsonrpc: "2.0", id, error: { code: -32602, message: safe } };
      return { jsonrpc: "2.0", id, result: text({ error: safe }, true) };
    }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();

if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes("--call")) {
    const name = String(args[args.indexOf("--call") + 1] ?? "");
    let callArgs = {};
    const raw = readFileSync(0, "utf8").trim();
    if (raw.length > 0) callArgs = JSON.parse(raw);
    const response = handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: callArgs } });
    process.stdout.write(`${JSON.stringify(response)}\n`);
    process.exit(response?.result && response.result.isError !== true ? 0 : 1);
  } else {
    const reader = createInterface({ input: process.stdin });
    const safeWrite = (value) => {
      try {
        process.stdout.write(value);
      } catch (error) {
        if (error?.code === "EPIPE") process.exit(0);
        throw error;
      }
    };
    reader.on("line", (line) => {
      const trimmed = line.trim();
      if (trimmed.length === 0) return;
      let message;
      try {
        message = JSON.parse(trimmed);
      } catch {
        safeWrite(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
        return;
      }
      const response = handle(message);
      if (response) safeWrite(`${JSON.stringify(response)}\n`);
    });
    reader.on("close", () => process.exit(0));
  }
}

export { handle, TOOLS };
