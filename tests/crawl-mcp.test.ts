// novahiz-crawl : le MCP de mesure SEO. Le test monte un vrai serveur HTTP
// local et vérifie les faits observables (statuts, titres, robots, sitemap,
// liens cassés) plutôt que de simuler des chaînes.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, describe, test } from "node:test";

import { handle, parsePage, parseRobots, robotsAllows } from "../mcp/novahiz-crawl/index.mjs";

const PAGES: Record<string, { status: number; type: string; body: string }> = {
  "/": {
    status: 200,
    type: "text/html",
    body: `<!doctype html><html lang="en"><head><title>Home</title>
<meta name="description" content="The home page"><link rel="canonical" href="/"></head>
<body><h1>Welcome</h1><a href="/a">A</a> <a href="/b">B</a> <a href="/missing">Missing</a>
<a href="https://external.example/x">External</a><img src="x.png"></body></html>`
  },
  "/a": {
    status: 200,
    type: "text/html",
    body: `<!doctype html><html><head><title>Same title</title></head>
<body><h1>A</h1><h2>Sub</h2><img src="a.png" alt="described"></body></html>`
  },
  "/b": {
    status: 200,
    type: "text/html",
    body: `<!doctype html><html><head><title>Same title</title>
<meta name="robots" content="noindex"></head><body><h1>B</h1></body></html>`
  },
  "/missing": { status: 404, type: "text/plain", body: "not found" },
  "/robots.txt": {
    status: 200,
    type: "text/plain",
    body: "User-agent: *\nDisallow: /private\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: http://127.0.0.1/sitemap.xml\n"
  },
  "/sitemap.xml": {
    status: 200,
    type: "application/xml",
    body: `<?xml version="1.0"?><urlset><url><loc>http://127.0.0.1/</loc></url><url><loc>http://127.0.0.1/a</loc></url><url><loc>http://127.0.0.1/b</loc></url></urlset>`
  }
};

let base = "";
let server: ReturnType<typeof createServer>;

before(async () => {
  server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    const page = PAGES[path];
    if (!page) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    res.statusCode = page.status;
    res.setHeader("content-type", page.type);
    res.end(req.method === "HEAD" ? undefined : page.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  base = `http://127.0.0.1:${port}`;
  // Le robots.txt du test cite une origine sans port : on le normalise ici.
  PAGES["/robots.txt"].body = PAGES["/robots.txt"].body.replace("http://127.0.0.1/sitemap.xml", `${base}/sitemap.xml`);
});

after(() => {
  server.close();
});

async function call(name: string, args: Record<string, unknown>) {
  const response = (await handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })) as {
    result?: { content: { text: string }[]; isError?: boolean };
    error?: { code: number; message: string };
  };
  assert.equal(response.error, undefined, `protocol error: ${JSON.stringify(response.error)}`);
  const text = response.result?.content[0]?.text ?? "";
  return { isError: response.result?.isError === true, value: JSON.parse(text) };
}

describe("novahiz-crawl : parsing sans dépendance", () => {
  test("parsePage extrait titre, canonical, liens et images sans alt", () => {
    const page = parsePage(PAGES["/"].body, "http://example.test/");
    assert.equal(page.title, "Home");
    assert.equal(page.description, "The home page");
    assert.deepEqual(page.h1, ["Welcome"]);
    assert.equal(page.imagesMissingAlt, 1);
    assert.ok(page.links.includes("http://example.test/a"));
    assert.ok(page.links.includes("https://external.example/x"));
  });

  test("les attributs sans guillemets sont lus (lang, href)", () => {
    const page = parsePage(
      '<html lang=en><body><h1>T</h1><a href=/a>A</a><a href="/b">B</a></body></html>',
      "http://example.test/"
    );
    assert.equal(page.lang, "en");
    assert.deepEqual(page.links, ["http://example.test/a", "http://example.test/b"]);
  });

  test("parseRobots et robotsAllows respectent la règle la plus longue", () => {    const robots = parseRobots(PAGES["/robots.txt"].body);
    assert.deepEqual(robots.sitemaps, [`${base}/sitemap.xml`]);
    assert.equal(robotsAllows(robots, "/", "*"), true);
    assert.equal(robotsAllows(robots, "/private/x", "*"), false);
    assert.equal(robotsAllows(robots, "/", "GPTBot"), false);
  });
});

describe("novahiz-crawl : outils MCP sur un vrai serveur", () => {
  test("crawl_page rapporte le statut et les faits de la page", async () => {
    const { isError, value } = await call("crawl_page", { url: `${base}/a` });
    assert.equal(isError, false);
    assert.equal(value.status, 200);
    assert.equal(value.title, "Same title");
    assert.equal(value.h1Count, 1);
    assert.equal(value.imagesMissingAlt, 0);
  });

  test("crawl_site résume les problèmes réels", async () => {
    const { value } = await call("crawl_site", { url: `${base}/`, max_pages: 8 });
    assert.ok(value.summary.pagesCrawled >= 4);
    assert.deepEqual(
      value.summary.nonOk.map((entry: { url: string }) => entry.url),
      [`${base}/missing`]
    );
    assert.equal(value.summary.duplicateTitles.length, 1);
    assert.deepEqual(value.summary.noindex, [`${base}/b`]);
  });

  test("check_robots expose les bots IA", async () => {
    const { value } = await call("check_robots", { url: base, path: "/" });
    assert.equal(value.exists, true);
    assert.equal(value.aiBots.GPTBot, false);
    assert.equal(value.allowedForStar, true);
  });

  test("check_sitemap compte les URLs", async () => {
    const { value } = await call("check_sitemap", { url: base });
    assert.equal(value.exists, true);
    assert.equal(value.kind, "urlset");
    assert.equal(value.count, 3);
  });

  test("broken_links trouve le lien mort", async () => {
    const { value } = await call("broken_links", { url: `${base}/`, max_links: 5 });
    const brokenUrls = value.broken.map((entry: { url: string }) => entry.url);
    assert.ok(brokenUrls.includes(`${base}/missing`));
  });

  test("une URL invalide est une erreur de protocole, pas un résultat", async () => {
    const response = (await handle({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "crawl_page", arguments: { url: "file:///etc/passwd" } }
    })) as { error?: { code: number } };
    assert.equal(response.error?.code, -32602);
  });
});
