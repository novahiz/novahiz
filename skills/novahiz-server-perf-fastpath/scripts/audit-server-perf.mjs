#!/usr/bin/env node
/** Static, read-only detector for Next.js server-render performance smells. */
import fs from 'node:fs';
import path from 'node:path';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Usage: node audit-server-perf.mjs [projectRoot]

Read-only detector for Next.js server-render performance smells.
Prints JSON with signals: server-self-fetch, force-dynamic, full-catalog-for-detail,
no-cross-request-cache, pwa-incomplete, dependency-candidates.`);
  process.exit(0);
}

const root = process.argv[2] || process.cwd();
const EXCLUDE = new Set(['node_modules', '.next', '.git', '.novahiz', 'vendor']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?|mjs|js|json|webmanifest|png|svg|webp)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function rel(file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function lines(text, re) {
  return text
    .split(/\r?\n/)
    .map((line, i) => ({ line: i + 1, text: line }))
    .filter(({ text }) => re.test(text));
}

const files = walk(root);
const signals = [];
const add = (level, id, evidence, note) =>
  signals.push({ level, id, evidence, note });

const serverPattern = /^(app|lib|components)\//;
const clientOnlyFiles = new Set([
  'lib/supabase/client.ts',
  'lib/supabase/session-broadcast.ts',
]);
const selfFetch = [];
const forceDynamic = [];
const fullCatalogDetail = [];
const pwa = { manifest: false, icon192: false, icon512: false, sw: false, registration: false, metadata: false };
const imports = new Set();
let pkg = {};
let catalogCache = false;
let catalogPublicExists = false;

for (const file of files) {
  const r = rel(file);
  const text = read(file);
  const isClientComponent = /^\s*['"]use client['"]/.test(text);
  for (const m of text.matchAll(/(?:from\s+|import\s*\(?\s*['"])(@\/[^'"]+|[a-z@][^'"]+)['"]/g)) {
    imports.add(m[1]);
  }

  if (
    serverPattern.test(r) &&
    !r.startsWith('app/api/') &&
    !clientOnlyFiles.has(r) &&
    !isClientComponent
  ) {
    for (const hit of lines(text, /fetch\(\s*['"`]\/api\//)) {
      selfFetch.push(`${r}:${hit.line}`);
    }
  }
  if (r.startsWith('app/') && r.endsWith('/page.tsx')) {
    for (const hit of lines(text, /force-dynamic/)) forceDynamic.push(`${r}:${hit.line}`);
    // Detail route (dynamic segment) that calls a "load everything" helper.
    // Generalized: any function name starting with getAll/getCatalog/fetchAll/listAll.
    if (/\[[^[\]]+\]/.test(r) && /\b(getAll[A-Z]\w*|getCatalog[A-Z]\w*|fetchAll[A-Z]\w*|listAll[A-Z]\w*)\s*\(/.test(text)) {
      fullCatalogDetail.push(r);
    }
  }
  if (r === 'lib/catalog-public.ts') {
    catalogPublicExists = true;
    if (/unstable_cache/.test(text)) catalogCache = true;
  }

  if (r === 'public/manifest.webmanifest') pwa.manifest = true;
  if (r === 'public/icon-192.png') pwa.icon192 = true;
  if (r === 'public/icon-512.png') pwa.icon512 = true;
  if (r === 'public/sw.js') pwa.sw = true;
  if (/PwaRegister|serviceWorker\.register/.test(text)) pwa.registration = true;
  if (/(manifest|apple-touch-icon|theme-color)/.test(text) && r.startsWith('app/')) pwa.metadata = true;

  if (r === 'package.json') {
    try {
      pkg = JSON.parse(text);
    } catch {}
  }
}

if (selfFetch.length) add('high', 'server-self-fetch', selfFetch, 'Server-side fetch to own /api endpoint.');
if (forceDynamic.length)
  add('low', 'force-dynamic', forceDynamic, 'Route disabled caching; verify that locale/cookies make it necessary.');
if (fullCatalogDetail.length) add('high', 'full-catalog-for-detail', fullCatalogDetail, 'Detail page loads the whole catalogue.');
if (catalogPublicExists && !catalogCache) add('medium', 'no-cross-request-cache', ['lib/catalog-public.ts'], 'No unstable_cache detected.');
const pwaMissing = Object.entries(pwa).filter(([, ok]) => !ok).map(([key]) => key);
if (pwaMissing.length) add('medium', 'pwa-incomplete', pwaMissing, 'Missing PWA asset or registration.');

const declared = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
const unusedCandidates = [];
for (const dep of ['@supabase/ssr', '@supabase/supabase-js']) {
  if (declared[dep] && ![...imports].some((imp) => imp === dep || imp.startsWith(`${dep}/`))) {
    unusedCandidates.push(dep);
  }
}
if (unusedCandidates.length) add('low', 'dependency-candidates', unusedCandidates, 'No direct import found; verify before removal.');

console.log(JSON.stringify({ root, generatedAt: new Date().toISOString(), pwa, signals }, null, 2));
