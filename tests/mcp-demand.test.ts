// MCP demand (2026-12-21): the data and the deterministic computation that
// decide whether an occasion-only MCP server is started for a task.
//
// Why it exists: every connected MCP server costs its whole tool surface on
// every request (measured ~54k tokens for the 12 servers on one machine).
// The demand turns a declarative `demand` block into enable / disable moves,
// with no model in the loop. This file locks the catalog coverage, the signal
// matching and the plan against the current project state.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

import { loadSpec } from "../src/spec.ts";
import { classify } from "../src/classify.ts";
import {
  activeHolds,
  alwaysOnProviders,
  demandFor,
  demandProviders,
  foldText,
  planMcpDemand,
  readProjectMcpState,
  setProjectMcpEnabled,
  staleAutoEnabled,
  withConfigLock,
} from "../src/mcp-demand.ts";
import type { Spec } from "../src/spec.ts";

const repoRoot = resolve(fileURLToPath(import.meta.url), "..", "..");
const spec = loadSpec(repoRoot);

const servers = (entries: { server: string }[]): string[] => entries.map((entry) => entry.server);

function specWith(providers: Spec["providers"]): Spec {
  return { providers, config: { providers: { disabled: [] } } } as unknown as Spec;
}

test("le catalogue livre une demande pour chaque serveur MCP", () => {
  const mcp = spec.providers.filter((provider) => provider.kind === "mcp");
  assert.ok(mcp.length >= 9, `serveurs MCP dans le catalogue : ${mcp.length}`);
  const withoutDemand = mcp.filter((provider) => !provider.demand).map((provider) => provider.id);
  assert.deepEqual(withoutDemand, [], `serveurs MCP sans demande declaree : ${withoutDemand.join(", ")}`);
  const covered = new Set([...demandProviders(spec), ...alwaysOnProviders(spec)].map((provider) => provider.id));
  for (const provider of mcp) assert.ok(covered.has(provider.id), `${provider.id} n'est ni always-on ni avec demande`);
  // Un serveur projet sans aucun signal ne saurait jamais s'activer : c'est un oubli de donnees.
  for (const provider of demandProviders(spec)) {
    const demand = provider.demand;
    if (!demand || demand.scope !== "project") continue;
    const signals = (demand.skills ?? []).length + (demand.categories ?? []).length + (demand.keywords ?? []).length + (demand.paths ?? []).length;
    assert.ok(signals > 0, `${provider.id}: scope project sans aucun signal`);
  }
});

test("sans signal, aucun serveur projet n'est demande", () => {
  assert.deepEqual(demandFor(spec, {}), []);
  assert.deepEqual(demandFor(spec, { prompt: "bonjour, comment vas-tu ?" }), []);
});

test("une categorie classe active le serveur correspondant", () => {
  assert.deepEqual(servers(demandFor(spec, { categories: ["studio"] })), ["novahiz-studio"]);
  assert.deepEqual(servers(demandFor(spec, { categories: ["browser"] })), ["playwright"]);
  assert.deepEqual(servers(demandFor(spec, { categories: ["seo-geo"] })), ["novahiz-crawl"]);
  assert.deepEqual(servers(demandFor(spec, { categories: ["devops"] })), ["novahiz-scheduler"]);
});

test("une skill exigee par le gate active le serveur qui la sert", () => {
  const entries = demandFor(spec, { requiredSkills: ["novahiz-studio-verify"] });
  assert.deepEqual(servers(entries), ["novahiz-studio"]);
  assert.ok(entries[0].reasons.includes("skill novahiz-studio-verify"));
});

test("un chemin de projet active le serveur qui le traite", () => {
  const relative = demandFor(spec, { files: ["demo/.novahiz/studio/clip/index.html"] });
  assert.deepEqual(servers(relative), ["novahiz-studio"]);
  const absolute = demandFor(spec, { files: ["C:\\Users\\demo\\proj\\.novahiz\\studio\\clip\\index.html"] });
  assert.deepEqual(servers(absolute), ["novahiz-studio"]);
});

test("les mots-cles sont insensibles aux accents et bornes aux mots", () => {
  assert.deepEqual(servers(demandFor(spec, { prompt: "fais un rendu vidéo du projet" })), ["novahiz-studio"]);
  assert.deepEqual(servers(demandFor(spec, { prompt: "ouvre la page web et prends un screenshot" })), ["playwright"]);
  // "motion" ne doit pas se declencher dans "emotionnel".
  assert.deepEqual(demandFor(spec, { prompt: "un texte emotionnel" }), []);
  assert.equal(foldText("Vidéo ÉLAN"), "video elan");
});

test("un serveur deja utilise dans la session reste demande", () => {
  assert.deepEqual(servers(demandFor(spec, { usedServers: ["novahiz-crawl"] })), ["novahiz-crawl"]);
});

test("la classification route les demandes vers les domaines des serveurs MCP", () => {
  const ids = (prompt: string) => classify(spec, prompt).categories.map((entry) => entry.id);
  assert.ok(ids("ouvre la page dans le navigateur").includes("browser"), ids("ouvre la page dans le navigateur").join(","));
  assert.ok(ids("capture d'écran du site").includes("browser"), ids("capture d'écran du site").join(","));
  const studio = ids("fais un rendu vidéo du projet");
  assert.ok(studio.includes("studio") || studio.includes("motion-studio"), studio.join(","));
});

test("le plan active ce qui manque et coupe ce qui n'est plus demande", () => {
  const studioPlan = planMcpDemand(spec, { categories: ["studio"] }, { playwright: true, "novahiz-studio": false });
  assert.deepEqual(studioPlan.enable, ["novahiz-studio"]);
  assert.deepEqual(studioPlan.disable, ["playwright"]);

  const browserPlan = planMcpDemand(spec, { categories: ["browser"] }, { playwright: false, "novahiz-studio": true });
  assert.deepEqual(browserPlan.enable, ["playwright"]);
  assert.deepEqual(browserPlan.disable, ["novahiz-studio"]);

  const idlePlan = planMcpDemand(spec, {}, { playwright: false, "novahiz-studio": false });
  assert.deepEqual(idlePlan.enable, []);
  assert.deepEqual(idlePlan.disable, []);
  assert.deepEqual(idlePlan.keep.sort(), ["novahiz-crawl", "novahiz-scheduler", "novahiz-studio", "playwright"].sort());
});

test("les serveurs always-on ne sont jamais coupes par la demande", () => {
  const always = alwaysOnProviders(spec).map((provider) => provider.id).sort();
  assert.ok(always.includes("novahiz-core") && always.includes("novahiz-gate"));
  const plan = planMcpDemand(spec, {}, { "novahiz-core": true, "novahiz-gate": true });
  for (const id of always) assert.ok(!plan.disable.includes(id), `${id} a ete coupe`);
});

test("un provider projet avec defaultEnabled reste demande sans signal", () => {
  const custom = specWith([
    {
      id: "demo-mcp",
      label: "Demo",
      kind: "mcp",
      demand: { capability: "demo", scope: "project", defaultEnabled: true },
    },
  ]);
  assert.deepEqual(servers(demandFor(custom, {})), []);
  assert.deepEqual(planMcpDemand(custom, {}, { "demo-mcp": false }).enable, ["demo-mcp"]);
});

// --- several sessions at once ----------------------------------------------
// Two OpenCode sessions can work on the same project: they share one config,
// so a toggle is locked, and a server is only switched off when no other
// session still holds it.

const dirs: string[] = [];
function projectDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-mcp-demand-"));
  dirs.push(dir);
  return dir;
}
process.on("exit", () => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

test("deux sessions qui tiennent un serveur : la liberation attend la derniere", () => {
  const root = projectDir();
  setProjectMcpEnabled(root, "novahiz-studio", true, { session: "A", reason: "clip", ttlMinutes: 10 });
  setProjectMcpEnabled(root, "novahiz-studio", true, { session: "B", reason: "montage" });
  assert.deepEqual(activeHolds(root).map((hold) => hold.session).sort(), ["A", "B"]);

  assert.throws(() => setProjectMcpEnabled(root, "novahiz-studio", false, { session: "A" }), /MCP_HELD_BY_SESSION/);
  const forced = setProjectMcpEnabled(root, "novahiz-studio", false, { session: "A", force: true });
  assert.deepEqual(forced.heldBy, ["B"]);
  setProjectMcpEnabled(root, "novahiz-studio", false, { session: "B" });
  assert.deepEqual(activeHolds(root), []);
});

test("un hold expire ne bloque plus la desactivation", () => {
  const root = projectDir();
  const start = new Date("2026-12-21T10:00:00.000Z");
  setProjectMcpEnabled(root, "playwright", true, { session: "A", ttlMinutes: 5, now: start });
  const later = new Date(start.getTime() + 6 * 60000);
  assert.deepEqual(activeHolds(root, later), []);
  const result = setProjectMcpEnabled(root, "playwright", false, { session: "B", now: later });
  assert.equal(result.enabled, false);
});

test("un serveur active automatiquement sans hold vivant est signale stale", () => {
  const root = projectDir();
  const start = new Date("2026-12-22T10:00:00.000Z");
  setProjectMcpEnabled(root, "playwright", true, { session: "A", reason: "auto: category browser", ttlMinutes: 30, now: start });
  // Hold still alive: not stale.
  assert.deepEqual(staleAutoEnabled(root, new Date(start.getTime() + 10 * 60000)), []);
  // Hold expired: stale, so a later prompt sweeps it off.
  assert.deepEqual(staleAutoEnabled(root, new Date(start.getTime() + 31 * 60000)), ["playwright"]);
  // A manual enable is never swept: only "auto:" reasons are.
  setProjectMcpEnabled(root, "novahiz-studio", true, { session: "A", reason: "manuel", now: start });
  assert.deepEqual(staleAutoEnabled(root, new Date(start.getTime() + 31 * 60000)), ["playwright"]);
  const manualOnly = projectDir();
  setProjectMcpEnabled(manualOnly, "novahiz-studio", true, { session: "A", reason: "manuel" });
  assert.deepEqual(staleAutoEnabled(manualOnly), []);
});

test("le plan ne coupe pas un serveur tenu par une autre session", () => {
  const plan = planMcpDemand(spec, {}, { playwright: true, "novahiz-studio": true }, ["playwright"]);
  assert.deepEqual(plan.disable, ["novahiz-studio"]);
  assert.ok(!plan.disable.includes("playwright"));
});

test("la bascule preserve le reste du fichier et ne cree que la cle enabled", () => {
  const root = projectDir();
  const file = join(root, "opencode.json");
  writeFileSync(
    file,
    JSON.stringify({ shell: "bash", mcp: { "novahiz-studio": { type: "local", command: ["node", "x.mjs"], enabled: false } } }, null, 2),
    "utf8"
  );
  const result = setProjectMcpEnabled(root, "novahiz-studio", true, { session: "A" });
  assert.equal(result.previous, false);
  assert.equal(result.configPath, file);
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(parsed.shell, "bash");
  assert.deepEqual(parsed.mcp["novahiz-studio"].command, ["node", "x.mjs"]);
  assert.equal(parsed.mcp["novahiz-studio"].enabled, true);
  assert.equal(readProjectMcpState(root).enabled["novahiz-studio"], true);
});

test("une config avec commentaires n'est jamais reecrite", () => {
  const root = projectDir();
  const file = join(root, "opencode.jsonc");
  const original = '{\n  // commentaire utilisateur\n  "mcp": { "novahiz-studio": { "enabled": false } }\n}\n';
  writeFileSync(file, original, "utf8");
  assert.throws(() => setProjectMcpEnabled(root, "novahiz-studio", true, { session: "A" }), /CONFIG_HAS_COMMENTS/);
  assert.equal(readFileSync(file, "utf8"), original, "le fichier est intact");
});

test("le verrou est rendu, et un verrou perime est repris", () => {
  const root = projectDir();
  const lock = join(root, "opencode.json.lock");
  let ran = 0;
  withConfigLock(lock, () => {
    ran += 1;
  });
  assert.equal(ran, 1);
  assert.equal(existsSync(lock), false, "verrou relache");

  writeFileSync(lock, "", "utf8");
  assert.throws(() => withConfigLock(lock, () => 0, { timeoutMs: 100, staleMs: 60000 }), /MCP_CONFIG_LOCKED/);

  const old = new Date(Date.now() - 120000);
  utimesSync(lock, old, old);
  assert.equal(withConfigLock(lock, () => "repris", { timeoutMs: 500, staleMs: 30000 }), "repris");
  assert.equal(existsSync(lock), false);
});

test("les trois outils du serveur MCP repondent via --call", () => {
  const root = projectDir();
  const raw = (tool: string, args: Record<string, unknown>) => {
    const run = spawnSync(
      process.execPath,
      ["--experimental-strip-types", join(repoRoot, "mcp", "novahiz-tools", "index.mjs"), "--call", tool],
      { input: JSON.stringify(args), encoding: "utf8", timeout: 120000 }
    );
    assert.ok(run.stdout, `${tool}: aucune sortie (${run.stderr})`);
    const response = JSON.parse(run.stdout);
    return { status: run.status, isError: response.result?.isError === true, body: JSON.parse(response.result.content[0].text) };
  };

  const demand = raw("novahiz_mcp_demand", { prompt: "fais un rendu vidéo du projet", projectRoot: root });
  assert.equal(demand.status, 0);
  assert.ok(
    demand.body.categories.some((category: string) => category === "studio" || category === "motion-studio"),
    `categories: ${demand.body.categories}`
  );
  assert.ok(demand.body.plan.required.some((entry: { server: string }) => entry.server === "novahiz-studio"));

  const enabled = raw("novahiz_mcp_enable", { server: "novahiz-studio", projectRoot: root, reason: "clip", ttlMinutes: 10, session: "s1" });
  assert.equal(enabled.status, 0);
  assert.equal(enabled.body.enabled, true);
  assert.deepEqual(enabled.body.heldBy, ["s1"]);

  const refused = raw("novahiz_mcp_disable", { server: "novahiz-studio", projectRoot: root, session: "s2" });
  assert.equal(refused.status, 1);
  assert.equal(refused.isError, true);
  assert.match(refused.body.error.message, /MCP_HELD_BY_SESSION/);

  const released = raw("novahiz_mcp_disable", { server: "novahiz-studio", projectRoot: root, session: "s1" });
  assert.equal(released.status, 0);
  assert.equal(released.body.enabled, false);
});
