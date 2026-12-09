#!/usr/bin/env node
// mcp/novahiz-crawl/index.mjs - serveur MCP stdio de mesure SEO locale.
//
// Il fournit aux skills SEO/GEO ce que la raison ne peut pas produire seule :
// des faits observes sur un site reel (statuts, titres, canonicals, robots,
// sitemap, liens casses), sans API externe, sans cle, sans dependance npm.
// Meme transport que les autres serveurs du depot : JSON-RPC delimite par
// sauts de ligne sur stdio, methodes initialize / tools/list / tools/call / ping,
// plus le mode one-shot `--call <tool>` (arguments JSON sur stdin).
//
// Bornes assumees : 2 Mo par page, 15 s par requete, 50 pages par crawl,
// 40 liens verifies par appel. Toute limite atteinte est dite dans la reponse.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";

const SUPPORTED_PROTOCOLS = ["2024-11-05", "2025-06-18"];
const SERVER_INFO = { name: "novahiz-crawl", version: "1.0.0" };

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 15_000;
const MAX_PAGES = 50;
const MAX_LINKS = 40;

// ── fetching ────────────────────────────────────────────────────────────────

function assertHttpUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid params: not a URL: ${String(value).slice(0, 120)}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Invalid params: only http(s) URLs are supported, got ${parsed.protocol}`);
  }
  return parsed;
}

async function fetchText(url, { method = "GET" } = {}) {
  const started = Date.now();
  const response = await fetch(url, {
    method,
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "user-agent": "NovahizCrawl/1.0 (+https://github.com/novahiz/novahiz)", accept: "text/html,application/xml,text/plain,*/*" }
  });
  let body = "";
  if (method !== "HEAD") {
    body = await response.text();
    if (body.length > MAX_BYTES) body = body.slice(0, MAX_BYTES);
  }
  return {
    status: response.status,
    finalUrl: response.url || String(url),
    contentType: response.headers.get("content-type") ?? "",
    xRobotsTag: response.headers.get("x-robots-tag") ?? "",
    body,
    ms: Date.now() - started
  };
}

// ── HTML parsing (no dependency) ────────────────────────────────────────────

function stripComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

function matchAll(text, pattern) {
  return [...text.matchAll(pattern)].map((m) => m[1]);
}

/**
 * Valeur d'un attribut dans une balise, quel que soit le style de HTML :
 * `href="x"`, `href='x'` ou `href=x` (sans guillemets, valide et fréquent).
 */
export function attr(tag, name) {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = tag.match(pattern);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : "";
}

function textOf(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function metaContent(html, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${escaped}["']`,
    "i"
  );
  const match = html.match(pattern);
  return match ? (match[1] ?? match[2] ?? "") : "";
}

export function parsePage(html, baseUrl) {
  const clean = stripComments(html);
  const title = (matchAll(clean, /<title[^>]*>([\s\S]*?)<\/title>/gi)[0] ?? "").trim();
  const canonical = (matchAll(clean, /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/gi)[0] ?? "").trim();
  const robots = metaContent(clean, "robots");
  const htmlTag = clean.match(/<html\b[^>]*>/i)?.[0] ?? "";
  const lang = attr(htmlTag, "lang");
  const h1 = matchAll(clean, /<h1[^>]*>([\s\S]*?)<\/h1>/gi).map(textOf).filter(Boolean);
  const h2 = matchAll(clean, /<h2[^>]*>([\s\S]*?)<\/h2>/gi).map(textOf).filter(Boolean);
  const anchorTags = clean.match(/<a\b[^>]*>/gi) ?? [];
  const hrefs = anchorTags.map((tag) => attr(tag, "href")).filter((href) => href.length > 0 && !href.startsWith("#"));
  const links = [];
  for (const href of hrefs) {
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") {
        resolved.hash = "";
        links.push(resolved.href);
      }
    } catch {
      // ignore malformed hrefs
    }
  }
  const imgTags = clean.match(/<img\b[^>]*>/gi) ?? [];
  const imagesMissingAlt = imgTags.filter((tag) => !/\balt=/i.test(tag)).length;
  return {
    title,
    description: metaContent(clean, "description"),
    canonical,
    robots,
    lang,
    h1,
    h2Count: h2.length,
    links: [...new Set(links)],
    images: imgTags.length,
    imagesMissingAlt,
    words: textOf(clean).split(/\s+/).filter(Boolean).length
  };
}

// ── robots.txt ──────────────────────────────────────────────────────────────

export function parseRobots(text) {
  const groups = [];
  let current = null;
  const sitemaps = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (line.length === 0) continue;
    const [rawKey, ...rest] = line.split(":");
    const key = rawKey.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "sitemap") {
      sitemaps.push(value);
      continue;
    }
    if (key === "user-agent") {
      if (current && current.agents.length > 0 && current.rules.length > 0) {
        groups.push(current);
        current = null;
      }
      current ??= { agents: [], rules: [] };
      current.agents.push(value.toLowerCase());
      continue;
    }
    if ((key === "allow" || key === "disallow") && current) {
      current.rules.push({ type: key, path: value });
    }
  }
  if (current) groups.push(current);
  return { groups, sitemaps };
}

export function robotsAllows(robots, path, agent = "*") {
  const ua = agent.toLowerCase();
  const matching = robots.groups.filter((group) => group.agents.some((a) => a === ua || (a !== "*" && ua.includes(a))));
  const groups = matching.length > 0 ? matching : robots.groups.filter((group) => group.agents.includes("*"));
  if (groups.length === 0) return true;
  let best = null;
  for (const group of groups) {
    for (const rule of group.rules) {
      if (rule.path.length === 0) continue;
      if (!path.startsWith(rule.path)) continue;
      const length = rule.path.length;
      if (best === null || length > best.length || (length === best.length && rule.type === "allow")) {
        best = { type: rule.type, length };
      }
    }
  }
  return best === null || best.type === "allow";
}

// ── tools ──────────────────────────────────────────────────────────────────

async function crawlPage(args) {
  const url = assertHttpUrl(args?.url);
  const page = await fetchText(url);
  const parsed = parsePage(page.body, page.finalUrl);
  return {
    url: String(url),
    finalUrl: page.finalUrl,
    status: page.status,
    contentType: page.contentType,
    responseMs: page.ms,
    xRobotsTag: page.xRobotsTag,
    ...parsed,
    h1Count: parsed.h1.length
  };
}

async function crawlSite(args) {
  const start = assertHttpUrl(args?.url);
  const requested = Number(args?.max_pages ?? 20);
  const maxPages = Math.min(Math.max(Number.isFinite(requested) ? requested : 20, 1), MAX_PAGES);
  const origin = start.origin;
  const queue = [start.href];
  const seen = new Set();
  const pages = [];
  while (queue.length > 0 && pages.length < maxPages) {
    const current = queue.shift();
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      const page = await fetchText(current);
      const parsed = parsePage(page.body, page.finalUrl);
      pages.push({
        url: current,
        finalUrl: page.finalUrl,
        status: page.status,
        title: parsed.title,
        description: parsed.description,
        canonical: parsed.canonical,
        robots: parsed.robots,
        h1Count: parsed.h1.length,
        words: parsed.words,
        imagesMissingAlt: parsed.imagesMissingAlt,
        responseMs: page.ms
      });
      if (page.status === 200) {
        for (const link of parsed.links) {
          if (new URL(link).origin === origin && !seen.has(link) && queue.length + pages.length < maxPages * 3) {
            queue.push(link);
          }
        }
      }
    } catch (error) {
      pages.push({ url: current, status: 0, error: String(error?.message ?? error).slice(0, 200) });
    }
  }
  const titles = new Map();
  for (const page of pages) {
    if (!page.title) continue;
    titles.set(page.title, [...(titles.get(page.title) ?? []), page.url]);
  }
  const summary = {
    pagesCrawled: pages.length,
    limitReached: pages.length >= maxPages,
    nonOk: pages.filter((p) => p.status !== 200).map((p) => ({ url: p.url, status: p.status })),
    missingTitle: pages.filter((p) => p.status === 200 && !p.title).map((p) => p.url),
    missingDescription: pages.filter((p) => p.status === 200 && !p.description).map((p) => p.url),
    duplicateTitles: [...titles.entries()].filter(([, urls]) => urls.length > 1).map(([title, urls]) => ({ title, urls })),
    noindex: pages.filter((p) => /noindex/i.test(`${p.robots ?? ""}`)).map((p) => p.url),
    missingAltImages: pages.reduce((sum, p) => sum + (p.imagesMissingAlt ?? 0), 0)
  };
  return { start: start.href, maxPages, summary, pages };
}

async function checkRobots(args) {
  const url = assertHttpUrl(args?.url);
  const robotsUrl = `${url.origin}/robots.txt`;
  const response = await fetchText(robotsUrl);
  if (response.status !== 200) {
    return { robotsUrl, status: response.status, exists: false, note: "no robots.txt (200 expected): everything is crawlable" };
  }
  const robots = parseRobots(response.body);
  const path = args?.path && String(args.path).startsWith("/") ? String(args.path) : "/";
  const aiBots = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "CCBot", "Bingbot"];
  return {
    robotsUrl,
    status: response.status,
    exists: true,
    sitemaps: robots.sitemaps,
    groups: robots.groups.map((group) => ({ agents: group.agents, rules: group.rules })),
    path,
    allowedForGooglebot: robotsAllows(robots, path, "googlebot"),
    allowedForStar: robotsAllows(robots, path, "*"),
    aiBots: Object.fromEntries(aiBots.map((bot) => [bot, robotsAllows(robots, path, bot)]))
  };
}

async function checkSitemap(args) {
  const url = assertHttpUrl(args?.url);
  let sitemapUrl = `${url.origin}/sitemap.xml`;
  if (args?.url && String(args.url).includes("sitemap")) sitemapUrl = String(url);
  const response = await fetchText(sitemapUrl);
  if (response.status !== 200) {
    const robots = parseRobots((await fetchText(`${url.origin}/robots.txt`)).body);
    return { sitemapUrl, status: response.status, exists: false, robotsSitemaps: robots.sitemaps };
  }
  const locs = matchAll(response.body, /<loc>\s*([^<\s]+)\s*<\/loc>/g);
  const isIndex = /<sitemapindex/i.test(response.body);
  return {
    sitemapUrl,
    status: response.status,
    exists: true,
    kind: isIndex ? "index" : "urlset",
    count: locs.length,
    sample: locs.slice(0, 20),
    emptyLocs: locs.filter((loc) => !/^https?:\/\//.test(loc)).length
  };
}

async function brokenLinks(args) {
  const url = assertHttpUrl(args?.url);
  const requested = Number(args?.max_links ?? 20);
  const maxLinks = Math.min(Math.max(Number.isFinite(requested) ? requested : 20, 1), MAX_LINKS);
  const page = await fetchText(url);
  const parsed = parsePage(page.body, page.finalUrl);
  const targets = parsed.links.slice(0, maxLinks);
  const results = [];
  for (const target of targets) {
    try {
      let head = await fetchText(target, { method: "HEAD" });
      if (head.status === 405 || head.status === 501) head = await fetchText(target);
      results.push({ url: target, status: head.status, ok: head.status >= 200 && head.status < 400 });
    } catch (error) {
      results.push({ url: target, status: 0, ok: false, error: String(error?.message ?? error).slice(0, 120) });
    }
  }
  return {
    page: page.finalUrl,
    checked: results.length,
    truncated: parsed.links.length > maxLinks,
    broken: results.filter((r) => !r.ok),
    results
  };
}

const TOOLS = [
  {
    name: "crawl_page",
    description: "Fetch one page and report observable SEO facts: status, title, meta description, canonical, robots, H1 list, word count, links, images without alt.",
    inputSchema: { type: "object", properties: { url: { type: "string", description: "http(s) URL." } }, required: ["url"] }
  },
  {
    name: "crawl_site",
    description: "Breadth-first crawl of same-origin pages (bounded) and a summary: non-200 pages, missing titles/descriptions, duplicate titles, noindex pages, images without alt.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Starting http(s) URL." },
        max_pages: { type: "number", description: "1 to 50, default 20." }
      },
      required: ["url"]
    }
  },
  {
    name: "check_robots",
    description: "Fetch and parse robots.txt: groups, sitemaps, and whether a path is allowed for Googlebot, * and the main AI crawlers (GPTBot, ClaudeBot, PerplexityBot, ...).",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "Any URL on the site." }, path: { type: "string", description: "Path to test, default /." } },
      required: ["url"]
    }
  },
  {
    name: "check_sitemap",
    description: "Fetch sitemap.xml (or the given sitemap URL): kind (urlset or index), URL count, sample, and malformed locs.",
    inputSchema: { type: "object", properties: { url: { type: "string", description: "Site URL or sitemap URL." } }, required: ["url"] }
  },
  {
    name: "broken_links",
    description: "Collect the links of one page and verify each (HEAD then GET): reports status and broken ones. Bounded.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "Page URL." }, max_links: { type: "number", description: "1 to 40, default 20." } },
      required: ["url"]
    }
  }
];

const HANDLERS = {
  crawl_page: crawlPage,
  crawl_site: crawlSite,
  check_robots: checkRobots,
  check_sitemap: checkSitemap,
  broken_links: brokenLinks
};

function negotiateProtocol(requested) {
  if (SUPPORTED_PROTOCOLS.includes(requested)) return requested;
  return SUPPORTED_PROTOCOLS[SUPPORTED_PROTOCOLS.length - 1];
}

function toolResult(value, isError = false) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text }], isError };
}

async function callTool(name, args) {
  if (typeof name !== "string" || name.length === 0) {
    throw new Error("Invalid params: tool name must be a non-empty string");
  }
  if (args !== null && args !== undefined && (typeof args !== "object" || Array.isArray(args))) {
    throw new Error("Invalid params: arguments must be an object");
  }
  const handler = HANDLERS[name];
  if (!handler) throw new Error(`Unknown tool: ${name}`);
  try {
    return toolResult(await handler(args ?? {}));
  } catch (error) {
    if (String(error?.message ?? "").startsWith("Invalid params:")) throw error;
    return toolResult(String(error?.message ?? error).slice(0, 500), true);
  }
}

export async function handle(message) {
  const id = message?.id;
  const method = message?.method;
  const params = message?.params ?? {};
  const hasId = id !== undefined && id !== null;
  if (!hasId) return null;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: { protocolVersion: negotiateProtocol(params.protocolVersion), capabilities: { tools: {} }, serverInfo: SERVER_INFO }
    };
  }
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    try {
      return { jsonrpc: "2.0", id, result: await callTool(params.name, params.arguments ?? {}) };
    } catch (error) {
      const raw = String(error?.message ?? error);
      const msg = raw.replace(/[^\x20-\x7E]/g, "").slice(0, 300);
      if (raw.startsWith("Unknown tool:")) return { jsonrpc: "2.0", id, error: { code: -32601, message: msg } };
      if (raw.startsWith("Invalid params:")) return { jsonrpc: "2.0", id, error: { code: -32602, message: msg } };
      return { jsonrpc: "2.0", id, result: toolResult(`internal error: ${msg}`, true) };
    }
  }
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();

if (isMain) {
  if (process.argv[2] === "--call") {
    const name = String(process.argv[3] ?? "");
    let args = {};
    let parseError = null;
    try {
      const raw = process.stdin.isTTY ? "" : (await new Promise((resolve) => {
        let data = "";
        process.stdin.on("data", (chunk) => { data += chunk; });
        process.stdin.on("end", () => resolve(data));
      })).trim();
      if (raw.length > 0) args = JSON.parse(raw);
    } catch (error) {
      parseError = String(error?.message ?? error);
    }
    const response = parseError
      ? { jsonrpc: "2.0", id: 1, error: { code: -32700, message: `Parse error: ${parseError}` } }
      : await handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    process.stdout.write(`${JSON.stringify(response)}\n`);
    const ok = Boolean(response?.result) && response.result.isError !== true;
    process.exit(ok ? 0 : 1);
  }
  const reader = createInterface({ input: process.stdin });
  const safeWrite = (text) => {
    try {
      process.stdout.write(text);
    } catch (err) {
      if (err?.code === "EPIPE") process.exit(0);
      throw err;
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
    Promise.resolve(handle(message))
      .then((response) => {
        if (response) safeWrite(`${JSON.stringify(response)}\n`);
      })
      .catch((error) => {
        safeWrite(`${JSON.stringify({ jsonrpc: "2.0", id: message?.id ?? null, error: { code: -32603, message: String(error?.message ?? error).slice(0, 300) } })}\n`);
      });
  });
  reader.on("close", () => process.exit(0));
}
