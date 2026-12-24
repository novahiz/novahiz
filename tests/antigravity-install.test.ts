// One installer, one harness at a time. The user chooses OpenCode or
// Antigravity; only the chosen harness's config dir is ever written. These
// tests cover the harness abstraction, the Antigravity mcp_config.json schema,
// the rule/agent conversion, and the isolation guards in install.mjs.

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import {
  antigravityAgentMarkdown,
  antigravityConfigDir,
  antigravityMcpServers,
  defaultConfig,
  detectedHarnesses,
  HARNESS_IDS,
  harnessCliCommand,
  harnessCliPaths,
  harnessConfigDir,
  playwrightBrowserFlag,
  reconcileAntigravityMcp,
  reconcileSkillRoots
} from "../install/lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const installSource = readFileSync(join(root, "install", "install.mjs"), "utf8");

describe("harness choice", () => {
  test("three harnesses: opencode, antigravity, claude-code", () => {
    assert.deepEqual([...HARNESS_IDS], ["opencode", "antigravity", "claude-code"]);
    assert.equal(harnessCliCommand("antigravity"), "agy");
    assert.equal(harnessCliCommand("opencode"), "opencode");
    assert.equal(harnessCliCommand("claude-code"), "claude");
  });

  test("each harness resolves to its own config dir", () => {
    assert.equal(antigravityConfigDir({}), harnessConfigDir("antigravity", {}));
    assert.match(antigravityConfigDir({}), /\.gemini[\\/]config$/);
    assert.match(harnessConfigDir("opencode", {}), /\.config[\\/]opencode$/);
    assert.notEqual(antigravityConfigDir({}), harnessConfigDir("opencode", {}));
  });

  test("a config override outside the home is refused", () => {
    assert.throws(() => antigravityConfigDir({ ANTIGRAVITY_CONFIG_DIR: "/tmp/outside" }));
  });

  test("detection covers every harness and uses the agy binary", () => {
    assert.ok(harnessCliPaths("antigravity", {}, "win32").some((p) => p.endsWith("agy.exe")));
    assert.ok(harnessCliPaths("antigravity", {}, "linux").includes("/usr/local/bin/agy"));
    const dir = mkdtempSync(join(tmpdir(), "harness-detect-"));
    try {
      // One directory per harness id: detectedHarnesses reads the key of each
      // id, so a missing key would silently drop that harness from the result.
      const dirs = Object.fromEntries(HARNESS_IDS.map((id) => [id, join(dir, id)]));
      for (const path of Object.values(dirs)) mkdirSync(path);
      assert.deepEqual(detectedHarnesses(dirs, () => false), [...HARNESS_IDS]);
      const missing = Object.fromEntries(HARNESS_IDS.map((id) => [id, join(dir, `missing-${id}`)]));
      const noPath = detectedHarnesses(missing, () => false);
      // opencode n'a aucun chemin de binaire local sous win32 : sans entree
      // PATH il ne peut pas etre detecte. Les deux autres dependent du CLI
      // reellement installe sur la machine, donc on compare a l'etat du disque.
      assert.ok(!noPath.includes("opencode"), "opencode sans binaire ne doit pas etre detecte");
      for (const name of HARNESS_IDS.filter((id) => id !== "opencode")) {
        const onDisk = harnessCliPaths(name, process.env, process.platform).some((p) => existsSync(p));
        assert.equal(noPath.includes(name), onDisk, `${name} : detection alignee sur la presence du CLI`);
      }
      assert.ok(detectedHarnesses(missing, (cmd) => cmd === "agy").includes("antigravity"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the catalog indexes only the chosen harness skills root", () => {
    const ag = defaultConfig("antigravity").skillRoots;
    const oc = defaultConfig("opencode").skillRoots;
    assert.ok(ag.includes("~/.gemini/config/skills"));
    assert.ok(!ag.includes("~/.config/opencode/skills"));
    assert.ok(oc.includes("~/.config/opencode/skills"));
    assert.ok(!oc.includes("~/.gemini/config/skills"));
  });

  test("reconcileSkillRoots swaps the harness root without losing user roots", () => {
    const dir = mkdtempSync(join(tmpdir(), "skill-roots-"));
    try {
      const path = join(dir, "novahiz.config.json");
      writeFileSync(path, JSON.stringify({ skillRoots: ["./skills", "~/.config/opencode/skills", "~/.agents/skills", "/custom"] }), "utf8");
      assert.equal(reconcileSkillRoots(path, "antigravity").state, "corrige");
      const roots = JSON.parse(readFileSync(path, "utf8")).skillRoots;
      assert.ok(roots.includes("~/.gemini/config/skills"));
      assert.ok(!roots.includes("~/.config/opencode/skills"));
      assert.ok(roots.includes("/custom"));
      assert.equal(reconcileSkillRoots(path, "antigravity").state, "inchange");
      reconcileSkillRoots(path, "opencode");
      assert.ok(JSON.parse(readFileSync(path, "utf8")).skillRoots.includes("~/.config/opencode/skills"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("installer isolation", () => {
  test("the terminal asks for one harness and configures exactly that one", () => {
    assert.match(installSource, /prompt\.choose\(/);
    assert.match(installSource, /Which harness should Novahiz be installed on\?/);
    assert.match(installSource, /const configured = \[harnessChoice\]/);
    assert.match(installSource, /NOVAHIZ_HARNESS: harnessChoice/);
    assert.match(installSource, /NOVAHIZ_HARNESS_CONFIGDIR: configDir/);
  });

  test("opencode-only branches stay guarded by the choice", () => {
    assert.match(installSource, /configured\.includes\("opencode"\)/);
    assert.match(installSource, /configured\.includes\("antigravity"\)/);
  });

  test("the manifest records the chosen harness", () => {
    assert.match(installSource, /harness: harnessChoice/);
    assert.match(installSource, /writeJson\(configPath, defaultConfig\(harnessChoice\)\)/);
  });
});

describe("Antigravity MCP config", () => {
  const home = join(tmpdir(), "novahiz-home-fixture");
  const servers = antigravityMcpServers({
    home,
    nodeBin: "/usr/bin/node",
    env: { PATH: "/usr/bin" },
    skillspectorBin: "/home/u/.local/bin/skillspector",
    agentDesktop: true
  });

  test("the servers use command + args, not the opencode command array", () => {
    assert.ok(servers["novahiz-core"]);
    assert.equal(servers["novahiz-core"].command, "/usr/bin/node");
    assert.deepEqual(servers["novahiz-core"].args, [join(home, "mcp", "novahiz-tools", "index.mjs")]);
    assert.equal(servers["novahiz-core"].timeoutSeconds, 120);
    assert.ok(!("type" in servers["novahiz-core"]));
    assert.ok(!servers["composio"], "Composio is retired");
  });

  test("all Novahiz servers are present, including crawl and studio", () => {
    for (const id of [
      "novahiz-docs", "novahiz-search", "git", "novahiz-scheduler", "playwright",
      "novahiz-core", "novahiz-gate", "novahiz-scan", "novahiz-studio", "novahiz-crawl",
      "agent-desktop", "skillspector"
    ]) {
      assert.ok(servers[id], `${id} declared`);
    }
    assert.deepEqual(servers.skillspector.args, ["mcp"]);
    assert.ok(servers.playwright.args.includes(playwrightBrowserFlag()));
    assert.ok(servers.playwright.args.some((a) => a.startsWith("--user-data-dir=")));
    assert.ok(servers["agent-desktop"].args.includes("--headed"));
  });

  test("reconcile writes the documented mcpServers shape", () => {
    const dir = mkdtempSync(join(tmpdir(), "antigravity-mcp-"));
    try {
      const path = join(dir, "mcp_config.json");
      writeFileSync(path, "", "utf8");
      const result = reconcileAntigravityMcp(path, servers);
      assert.equal(result.state, "corrige");
      assert.equal(result.created, true);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.ok(parsed.mcpServers["novahiz-gate"]);
      assert.equal(Object.keys(parsed.mcpServers).length, Object.keys(servers).length);
      // Idempotent: a second pass adds nothing.
      assert.equal(reconcileAntigravityMcp(path, servers).state, "inchange");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("existing user entries are never overwritten", () => {
    const dir = mkdtempSync(join(tmpdir(), "antigravity-merge-"));
    try {
      const path = join(dir, "mcp_config.json");
      writeFileSync(path, JSON.stringify({ mcpServers: { "novahiz-gate": { command: "mine" }, "my-own": { command: "x" } } }), "utf8");
      reconcileAntigravityMcp(path, servers);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.mcpServers["novahiz-gate"], { command: "mine" });
      assert.deepEqual(parsed.mcpServers["my-own"], { command: "x" });
      assert.ok(parsed.mcpServers["novahiz-core"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a non-JSON config is reported, never rewritten", () => {
    const dir = mkdtempSync(join(tmpdir(), "antigravity-broken-"));
    try {
      const path = join(dir, "mcp_config.json");
      writeFileSync(path, "// comments are not JSON\n", "utf8");
      assert.equal(reconcileAntigravityMcp(path, servers).state, "illisible");
      assert.equal(readFileSync(path, "utf8"), "// comments are not JSON\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Antigravity rule and agents", () => {
  test("the always-on rule ships with valid frontmatter", () => {
    const rule = readFileSync(join(root, "adapters", "antigravity", "rules", "novahiz.md"), "utf8");
    assert.match(rule, /^---\ntrigger: always_on\ndescription: .+\n---\n/);
    assert.ok(Buffer.byteLength(rule) < 24000, "under the 24 KB per-rule limit");
    assert.match(rule, /Zero simulation/);
    assert.match(rule, /call_mcp_tool/);
  });

  test("an opencode agent becomes an antigravity custom subagent", () => {
    const source = readFileSync(join(root, "adapters", "opencode", "agent", "novahiz-executor.md"), "utf8");
    const converted = antigravityAgentMarkdown(source, "novahiz-executor");
    assert.ok(converted);
    assert.match(converted, /^---\nname: novahiz-executor\n/);
    assert.match(converted, /^description: .+/m);
    assert.match(converted, /^subagent: true$/m);
    assert.match(converted, /^mainAgent: false$/m);
    assert.ok(!/^mode:|^color:|^permissions:/m.test(converted));
    const primary = antigravityAgentMarkdown(source, "novahiz", true);
    assert.ok(primary);
    assert.match(primary, /^subagent: false$/m);
    assert.match(primary, /^mainAgent: true$/m);
    assert.equal(antigravityAgentMarkdown("no frontmatter here", "x"), null);
  });

  test("the installer writes rules, agents and mcp_config only for Antigravity", () => {
    assert.match(installSource, /join\(configDir, "rules"\)/);
    assert.match(installSource, /join\(configDir, "agents"\)/);
    assert.match(installSource, /reconcileAntigravityMcp\(mcpConfigPath, servers\)/);
    assert.match(installSource, /ownedRoots = configured\.includes\("antigravity"\)/);
  });
});
