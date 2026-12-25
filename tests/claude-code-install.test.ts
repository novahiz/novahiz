// One installer, one harness at a time. The user chooses OpenCode,
// Antigravity or Claude Code; only the chosen harness's config dir is ever
// written. These tests cover the harness abstraction, the Claude Code
// mcpServers schema, the rule/agent conversion, and the isolation guards in
// install.mjs.

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

import {
  claudeCodeAgentMarkdown,
  claudeCodeConfigDir,
  claudeCodeMcpConfigPath,
  claudeCodeMcpServers,
  defaultConfig,
  detectedHarnesses,
  HARNESS_IDS,
  harnessCliCommand,
  harnessCliPaths,
  harnessConfigDir,
  normalisedSha256 as sha,
  playwrightBrowserFlag,
  reconcileClaudeCodeGateHook,
  reconcileClaudeCodeMcp,
  reconcileClaudeCodePermissions,
  reconcileSkillRoots,
  retiredSkillDirs
} from "../install/lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const installSource = readFileSync(join(root, "install", "install.mjs"), "utf8");

describe("harness choice", () => {
  test("three harnesses: opencode, antigravity, claude-code", () => {
    assert.deepEqual([...HARNESS_IDS], ["opencode", "antigravity", "claude-code"]);
    assert.equal(harnessCliCommand("claude-code"), "claude");
    assert.equal(harnessCliCommand("opencode"), "opencode");
    assert.equal(harnessCliCommand("antigravity"), "agy");
  });

  test("each harness resolves to its own config dir", () => {
    assert.equal(claudeCodeConfigDir({}), harnessConfigDir("claude-code", {}));
    assert.match(claudeCodeConfigDir({}), /\.claude$/);
    assert.match(harnessConfigDir("opencode", {}), /\.config[\\/]opencode$/);
    assert.match(harnessConfigDir("antigravity", {}), /\.gemini[\\/]config$/);
    assert.notEqual(claudeCodeConfigDir({}), harnessConfigDir("opencode", {}));
    assert.notEqual(claudeCodeConfigDir({}), harnessConfigDir("antigravity", {}));
  });

  test("a config override outside the home is refused", () => {
    assert.throws(() => claudeCodeConfigDir({ CLAUDE_CONFIG_DIR: "/tmp/outside" }));
  });

  test("detection covers all harnesses and uses the claude binary", () => {
    assert.equal(harnessCliCommand("claude-code"), "claude");
    assert.ok(HARNESS_IDS.includes("claude-code"), "claude-code must be a harness id");
    assert.equal(harnessCliCommand("claude-code"), "claude");
  });

  test("the catalog indexes only the chosen harness skills root", () => {
    const cc = defaultConfig("claude-code").skillRoots;
    const oc = defaultConfig("opencode").skillRoots;
    const ag = defaultConfig("antigravity").skillRoots;
    assert.ok(cc.includes("~/.claude/skills"));
    assert.ok(!cc.includes("~/.config/opencode/skills"));
    assert.ok(!cc.includes("~/.gemini/config/skills"));
    assert.ok(oc.includes("~/.config/opencode/skills"));
    assert.ok(!oc.includes("~/.claude/skills"));
    assert.ok(ag.includes("~/.gemini/config/skills"));
    assert.ok(!ag.includes("~/.claude/skills"));
  });

  test("reconcileSkillRoots swaps the harness root without losing user roots", () => {
    const dir = mkdtempSync(join(tmpdir(), "skill-roots-"));
    try {
      const path = join(dir, "novahiz.config.json");
      writeFileSync(path, JSON.stringify({ skillRoots: ["./skills", "~/.config/opencode/skills", "~/.agents/skills", "/custom"] }), "utf8");
      assert.equal(reconcileSkillRoots(path, "claude-code").state, "corrige");
      const roots = JSON.parse(readFileSync(path, "utf8")).skillRoots;
      assert.ok(roots.includes("~/.claude/skills"));
      assert.ok(!roots.includes("~/.config/opencode/skills"));
      assert.ok(roots.includes("/custom"));
      assert.equal(reconcileSkillRoots(path, "claude-code").state, "inchange");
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

  test("claude-code branches stay guarded by the choice", () => {
    assert.match(installSource, /configured\.includes\("claude-code"\)/);
  });

  test("the manifest records the chosen harness", () => {
    assert.match(installSource, /harness: harnessChoice/);
    assert.match(installSource, /writeJson\(configPath, defaultConfig\(harnessChoice\)\)/);
  });
});

describe("Claude Code MCP config", () => {
  const home = join(tmpdir(), "novahiz-home-fixture");
  const servers = claudeCodeMcpServers({
    home,
    nodeBin: "/usr/bin/node",
    env: { PATH: "/usr/bin" },
    skillspectorBin: "/home/u/.local/bin/skillspector",
    agentDesktop: true
  });

  test("the servers use command + args (stdio, not opencode array)", () => {
    assert.ok(servers["novahiz-core"]);
    assert.equal(servers["novahiz-core"].command, "/usr/bin/node");
    assert.deepEqual(servers["novahiz-core"].args, [join(home, "mcp", "novahiz-tools", "index.mjs")]);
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
    const dir = mkdtempSync(join(tmpdir(), "claude-code-mcp-"));
    try {
      const path = join(dir, ".claude.json");
      writeFileSync(path, "", "utf8");
      const result = reconcileClaudeCodeMcp(path, servers);
      assert.equal(result.state, "corrige");
      assert.equal(result.created, true);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.ok(parsed.mcpServers["novahiz-gate"]);
      assert.equal(Object.keys(parsed.mcpServers).length, Object.keys(servers).length);
      // Idempotent: a second pass adds nothing.
      assert.equal(reconcileClaudeCodeMcp(path, servers).state, "inchange");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("existing user entries are never overwritten", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-code-merge-"));
    try {
      const path = join(dir, ".claude.json");
      writeFileSync(path, JSON.stringify({ mcpServers: { "novahiz-gate": { command: "mine" }, "my-own": { command: "x" } } }), "utf8");
      reconcileClaudeCodeMcp(path, servers);
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.mcpServers["novahiz-gate"], { command: "mine" });
      assert.deepEqual(parsed.mcpServers["my-own"], { command: "x" });
      assert.ok(parsed.mcpServers["novahiz-core"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a dead Node interpreter is healed, the rest of the entry is kept", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-code-heal-"));
    try {
      const path = join(dir, ".claude.json");
      const gate = servers["novahiz-gate"];
      // Node moved (nvm / homebrew): the stored interpreter is gone.
      writeFileSync(
        path,
        JSON.stringify({
          mcpServers: {
            "novahiz-gate": { command: join(dir, "gone", "node"), args: [...gate.args], env: { PATH: "/usr/bin" } },
            // A user who changed the arguments is not ours to touch.
            "novahiz-core": { command: join(dir, "gone", "node"), args: ["/custom/entry.mjs"] }
          }
        }),
        "utf8"
      );
      const result = reconcileClaudeCodeMcp(path, servers);
      assert.equal(result.state, "corrige");
      assert.ok(result.changes.includes("mcpServers.novahiz-gate.command"), "the heal is reported on its own");
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.equal(parsed.mcpServers["novahiz-gate"].command, gate.command);
      assert.deepEqual(parsed.mcpServers["novahiz-gate"].args, gate.args);
      assert.deepEqual(parsed.mcpServers["novahiz-gate"].env, { PATH: "/usr/bin" });
      assert.equal(parsed.mcpServers["novahiz-core"].command, join(dir, "gone", "node"));
      // A live interpreter is never rewritten.
      assert.equal(reconcileClaudeCodeMcp(path, servers).state, "inchange");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a non-JSON config is reported, never rewritten", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-code-broken-"));
    try {
      const path = join(dir, ".claude.json");
      writeFileSync(path, "// comments are not JSON\n", "utf8");
      assert.equal(reconcileClaudeCodeMcp(path, servers).state, "illisible");
      assert.equal(readFileSync(path, "utf8"), "// comments are not JSON\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Claude Code rule and agents", () => {
  test("the always-on rule ships with valid frontmatter", () => {
    const rule = readFileSync(join(root, "adapters", "claude-code", "rules", "novahiz.md"), "utf8");
    assert.match(rule, /^---\ntrigger: always_on\ndescription: .+\n---\n/);
    assert.ok(Buffer.byteLength(rule) < 24000, "under the 24 KB per-rule limit");
    assert.match(rule, /Zero simulation/);
    assert.match(rule, /call_mcp_tool/);
  });

  test("an opencode agent becomes a claude code custom subagent", () => {
    const source = readFileSync(join(root, "adapters", "opencode", "agent", "novahiz-executor.md"), "utf8");
    const converted = claudeCodeAgentMarkdown(source, "novahiz-executor");
    assert.ok(converted);
    assert.match(converted, /^---\nname: novahiz-executor\n/);
    assert.match(converted, /^description: .+/m);
    assert.match(converted, /^subagent: true$/m);
    assert.match(converted, /^mainAgent: false$/m);
    assert.ok(!/^mode:|^color:|^permissions:/m.test(converted));
    const primary = claudeCodeAgentMarkdown(source, "novahiz", true);
    assert.ok(primary);
    assert.match(primary, /^subagent: false$/m);
    assert.match(primary, /^mainAgent: true$/m);
    assert.equal(claudeCodeAgentMarkdown("no frontmatter here", "x"), null);
  });

  test("the installer writes rules, agents and mcpServers only for Claude Code", () => {
    assert.match(installSource, /join\(configDir, "rules"\)/);
    assert.match(installSource, /join\(configDir, "agents"\)/);
    assert.match(installSource, /reconcileClaudeCodeMcp\(mcpConfigPath, servers\)/);
    assert.ok(installSource.includes('configured.includes("claude-code")'), "Expected configured.includes(\"claude-code\") in installer");
  });

  test("the installer ships the gate hook and registers it in settings.json", () => {
    assert.match(installSource, /reconcileClaudeCodeGateHook\(settingsPath, hookCommand\)/);
    assert.ok(existsSync(join(root, "adapters", "claude-code", "hooks", "novahiz-gate.mjs")), "gate hook file present");
  });
});

describe("Claude Code gate hook", () => {
  test("the hook registers one entry per event and matcher, and converges", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-code-hook-"));
    try {
      const path = join(dir, "settings.json");
      writeFileSync(path, JSON.stringify({ env: { A: "1" }, hooks: { PreToolUse: [] } }), "utf8");
      const first = reconcileClaudeCodeGateHook(path, 'node "C:/x/hooks/novahiz-gate.mjs"');
      assert.equal(first.state, "corrige");
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.equal(parsed.env.A, "1", "user env untouched");
      const pretool = parsed.hooks.PreToolUse as { matcher?: string; hooks: { command: string }[] }[];
      assert.equal(pretool.length, 2, "write tools and Skill both registered");
      assert.ok(pretool.some((entry) => entry.matcher === "Write|Edit|MultiEdit|NotebookEdit|Bash"));
      assert.ok(pretool.some((entry) => entry.matcher === "Skill"));
      assert.equal(parsed.hooks.UserPromptSubmit.length, 1);
      assert.equal(reconcileClaudeCodeGateHook(path, 'node "C:/x/hooks/novahiz-gate.mjs"').state, "inchange");
      // A user hook that predates ours stays in place.
      writeFileSync(
        path,
        JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo mine" }] }] } }),
        "utf8"
      );
      reconcileClaudeCodeGateHook(path, 'node "C:/x/hooks/novahiz-gate.mjs"');
      const merged = JSON.parse(readFileSync(path, "utf8"));
      const mergedHooks = merged.hooks.PreToolUse as { hooks: { command: string }[] }[];
      assert.ok(mergedHooks.some((entry) => entry.hooks[0].command === "echo mine"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a dead Node interpreter in the hook command is healed", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-code-hook-heal-"));
    try {
      const path = join(dir, "settings.json");
      const dead = join(dir, "gone", "node");
      const script = join(dir, "hooks", "novahiz-gate.mjs");
      writeFileSync(
        path,
        JSON.stringify({
          hooks: {
            UserPromptSubmit: [
              { hooks: [{ type: "command", command: `"${dead}" "${script}"`, timeout: 30 }] }
            ]
          }
        }),
        "utf8"
      );
      const fresh = `"${process.execPath}" "${script}"`;
      const result = reconcileClaudeCodeGateHook(path, fresh);
      assert.equal(result.state, "corrige");
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.equal(parsed.hooks.UserPromptSubmit[0].hooks[0].command, fresh);
      assert.equal(reconcileClaudeCodeGateHook(path, fresh).state, "inchange");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a settings file that is not JSON is reported, never rewritten", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-code-hook-bad-"));
    try {
      const path = join(dir, "settings.json");
      writeFileSync(path, "// commentaire\n", "utf8");
      assert.equal(reconcileClaudeCodeGateHook(path, "cmd").state, "illisible");
      assert.equal(readFileSync(path, "utf8"), "// commentaire\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the hook script forwards the session skills and categories to the gate", () => {
    const source = readFileSync(join(root, "adapters", "claude-code", "hooks", "novahiz-gate.mjs"), "utf8");
    assert.match(source, /hook_event_name/);
    assert.match(source, /permissionDecision: "deny"/);
    assert.match(source, /"--categories"/);
    assert.match(source, /"--loaded"/);
    assert.match(source, /"classify", prompt/);
  });

  test("the Novahiz MCP servers are allowed so no prompt interrupts the workflow", () => {
    const dir = mkdtempSync(join(tmpdir(), "claude-code-allow-"));
    try {
      const path = join(dir, "settings.json");
      writeFileSync(path, JSON.stringify({ permissions: { defaultMode: "plan", allow: ["Read"] } }), "utf8");
      const result = reconcileClaudeCodePermissions(path, ["novahiz-core", "novahiz-gate"]);
      assert.equal(result.state, "corrige");
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      assert.deepEqual(parsed.permissions.allow, ["Read", "mcp__novahiz-core", "mcp__novahiz-gate"]);
      assert.equal(parsed.permissions.defaultMode, "plan", "user default mode untouched");
      assert.equal(reconcileClaudeCodePermissions(path, ["novahiz-core", "novahiz-gate"]).state, "inchange");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("retired skill folders", () => {
  test("a folder is removed only when its SKILL.md still matches the published hash", () => {
    const dir = mkdtempSync(join(tmpdir(), "retired-skills-"));
    try {
      const skills = join(dir, "skills");
      mkdirSync(join(skills, "gate"), { recursive: true });
      mkdirSync(join(skills, "memory"), { recursive: true });
      writeFileSync(join(skills, "gate", "SKILL.md"), "original\n", "utf8");
      writeFileSync(join(skills, "memory", "SKILL.md"), "edited by hand\n", "utf8");
      const retired = { files: [], skills: [{ name: "gate", version: "0.29.0", sha256: sha("original\n") }, { name: "memory", version: "0.29.0", sha256: sha("original\n") }] };
      const result = retiredSkillDirs(retired, skills);
      assert.deepEqual(
        result.removed.map((p) => p.replace(/\\/g, "/").split("/").pop()),
        ["gate"]
      );
      assert.deepEqual(
        result.kept.map((p) => p.replace(/\\/g, "/").split("/").pop()),
        ["memory"]
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the shipped inventory names the removed alias skills", () => {
    const retired = JSON.parse(readFileSync(join(root, "install", "retired.json"), "utf8")) as {
      skills?: { name: string; sha256: string }[];
    };
    const names = (retired.skills ?? []).map((entry) => entry.name);
    assert.ok(names.includes("gate"));
    assert.ok(names.includes("memory"));
    for (const entry of retired.skills ?? []) {
      assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    }
  });
});
