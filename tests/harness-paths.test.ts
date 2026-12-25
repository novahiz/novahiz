// macOS and Linux paths of the three harnesses. The Windows machine wrote
// them from the platform argument without ever running them: these tests pin
// the POSIX shape (no .exe, ~/.local/bin, /usr/local/bin, colon PATH, no
// PATHEXT) so a Linux or macOS install does not depend on a guess.

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";

import {
  claudeCodeConfigDir,
  claudeCodeMcpConfigPath,
  harnessCliCommand,
  harnessCliPaths,
  playwrightBrowserFlag,
  shellSetting,
  which
} from "../install/lib.mjs";

const HOME = homedir();

describe("harness binaries on macOS and Linux", () => {
  test("claude-code resolves to the POSIX native installer paths", () => {
    for (const platform of ["linux", "darwin"]) {
      const paths = harnessCliPaths("claude-code", {}, platform);
      // `join` uses the host separator, so compare against the same call and
      // check the shape: the .local/bin entry must carry the name without .exe.
      assert.deepEqual(paths, [join(HOME, ".local", "bin", "claude"), "/usr/local/bin/claude"]);
      assert.ok(paths.every((p) => !p.endsWith(".exe")), "no .exe on POSIX");
    }
  });

  test("antigravity resolves to the POSIX paths", () => {
    for (const platform of ["linux", "darwin"]) {
      const paths = harnessCliPaths("antigravity", {}, platform);
      assert.deepEqual(paths, [join(HOME, ".local", "bin", "agy"), "/usr/local/bin/agy"]);
      assert.ok(paths.every((p) => !p.endsWith(".exe")));
    }
  });

  test("opencode has a home binary on POSIX and none on Windows", () => {
    assert.deepEqual(harnessCliPaths("opencode", {}, "linux"), [join(HOME, ".opencode", "bin", "opencode")]);
    assert.deepEqual(harnessCliPaths("opencode", {}, "darwin"), [join(HOME, ".opencode", "bin", "opencode")]);
    assert.deepEqual(harnessCliPaths("opencode", {}, "win32"), []);
  });

  test("the CLI command is the bare program name on every platform", () => {
    assert.equal(harnessCliCommand("opencode"), "opencode");
    assert.equal(harnessCliCommand("antigravity"), "agy");
    assert.equal(harnessCliCommand("claude-code"), "claude");
  });

  test("Windows keeps the .exe suffixes and its own installer folder", () => {
    const local = "C:\\Users\\dev\\AppData\\Local";
    const claude = harnessCliPaths("claude-code", { LOCALAPPDATA: local }, "win32");
    assert.ok(claude.some((p) => p.endsWith("claude.exe")));
    assert.ok(claude.some((p) => p.startsWith(local)));
    assert.ok(harnessCliPaths("antigravity", { LOCALAPPDATA: local }, "win32").some((p) => p.endsWith("agy.exe")));
  });
});

describe("which without a platform-specific tool", () => {
  test("POSIX PATH is split on colons and matched without an extension", () => {
    const dir = mkdtempSync(join(tmpdir(), "which-posix-"));
    try {
      const bin = join(dir, "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "claude"), "#!/bin/sh\n", "utf8");
      const env = { PATH: `${join(dir, "empty")}:${bin}` };
      assert.equal(which("claude", env, "linux"), true);
      assert.equal(which("claude", env, "darwin"), true);
      assert.equal(which("missing", env, "linux"), false);
      // No PATHEXT on POSIX: a .cmd shim must not satisfy the lookup.
      const shimDir = join(dir, "shim");
      mkdirSync(shimDir, { recursive: true });
      writeFileSync(join(shimDir, "claude.cmd"), "@echo off\n", "utf8");
      assert.equal(which("claude", { PATH: shimDir }, "linux"), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("Windows PATH uses semicolons and PATHEXT for .cmd shims", () => {
    const dir = mkdtempSync(join(tmpdir(), "which-win-"));
    try {
      // PATHEXT is uppercase ".CMD": on a case-sensitive filesystem the
      // looked-up name must match exactly, while Windows ignores case.
      writeFileSync(join(dir, "claude.CMD"), "@echo off\n", "utf8");
      const env = { PATH: dir, PATHEXT: ".COM;.EXE;.BAT;.CMD" };
      assert.equal(which("claude", env, "win32"), true);
      assert.equal(which("claude", { PATH: dir, PATHEXT: ".EXE" }, "win32"), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("platform settings", () => {
  test("the browser is Edge on Windows and WebKit elsewhere", () => {
    assert.equal(playwrightBrowserFlag("win32"), "--browser=msedge");
    assert.equal(playwrightBrowserFlag("linux"), "--browser=webkit");
    assert.equal(playwrightBrowserFlag("darwin"), "--browser=webkit");
  });

  test("the shell follows the user's own on macOS and Linux", () => {
    assert.equal(shellSetting({ SHELL: "/bin/zsh" }, "darwin"), "zsh");
    assert.equal(shellSetting({ SHELL: "/usr/bin/bash" }, "linux"), "bash");
    assert.equal(shellSetting({ SHELL: "/bin/fish" }, "linux"), "bash");
    assert.equal(shellSetting({ SHELL: "" }, "linux"), "bash");
  });
});

describe("Claude Code MCP config path", () => {
  test("the default is ~/.claude.json next to ~/.claude", () => {
    const path = claudeCodeMcpConfigPath({});
    assert.equal(path, join(HOME, ".claude.json"));
    assert.notEqual(path, join(claudeCodeConfigDir({}), ".claude.json"));
  });

  test("a CLAUDE_CONFIG_DIR inside the home moves the file with the directory", () => {
    const dir = join(HOME, ".claude-alt");
    assert.equal(claudeCodeMcpConfigPath({ CLAUDE_CONFIG_DIR: dir }), join(dir, ".claude.json"));
  });

  test("a CLAUDE_CONFIG_DIR outside the home is refused", () => {
    assert.throws(() => claudeCodeMcpConfigPath({ CLAUDE_CONFIG_DIR: "/tmp/outside" }));
  });
});
