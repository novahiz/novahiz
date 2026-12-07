// Installation automatique et vendoring : memes attentes sur les trois OS,
// sans reseau ni ecriture systeme dans les tests.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";

import { installSkillspector, installTool, SKILLSPECTOR_PYTHON, SKILLSPECTOR_VERSION, skillspectorInstallArgs, skillspectorShim, toolInstallPlan } from "../src/autoinstall.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const made: string[] = [];
after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-autoinstall-"));
  made.push(dir);
  return dir;
}

describe("autoinstall: plan identique sur les trois plateformes", () => {
  for (const platform of ["win32", "linux", "darwin"]) {
    test(`${platform} : uv et adb sont tous planifies`, () => {
      const plan = toolInstallPlan(platform, "x64", "", { LOCALAPPDATA: tempDir() });
      assert.deepEqual(plan.map((tool) => tool.id), ["uv", "adb"]);
      for (const tool of plan) {
        assert.match(tool.url, /^https:\/\//);
        assert.ok(tool.archiveMember.length > 0);
        assert.ok(tool.linkDir.length > 0);
      }
    });
  }

  test("les URLs sont epinglees pour uv et adb, et varient avec l'OS", () => {
    const win = toolInstallPlan("win32", "x64", "", { LOCALAPPDATA: tempDir() });
    const linux = toolInstallPlan("linux", "x64");
    assert.match(win[0].url, /download\/0\.13\.8\/uv-x86_64-pc-windows-msvc\.zip$/);
    assert.match(linux[0].url, /download\/0\.13\.8\/uv-x86_64-unknown-linux-gnu\.tar\.gz$/);
    assert.equal(linux[0].archiveMember, "uv-x86_64-unknown-linux-gnu/uv");
    assert.match(win[1].url, /platform-tools-latest-windows\.zip$/);
    assert.match(linux[1].url, /platform-tools-latest-linux\.zip$/);
  });

  test("un outil deja present n'est pas telecharge", () => {
    const dir = tempDir();
    const env = { PATH: dir, LOCALAPPDATA: dir } as NodeJS.ProcessEnv;
    writeFileSync(join(dir, process.platform === "win32" ? "uv.exe" : "uv"), "");
    const tool = toolInstallPlan(process.platform, "x64", "", env)[0];
    const result = installTool(tool, process.platform, env);
    assert.equal(result.skipped, true);
    assert.equal(result.ok, true);
  });
});

describe("autoinstall: Skill Inspector via uv", () => {
  test("l'argv epingle la version, Python 3.13 et l'extra mcp", () => {
    const [python, tool] = skillspectorInstallArgs("uv");
    assert.deepEqual(python, ["uv", "python", "install", SKILLSPECTOR_PYTHON]);
    assert.deepEqual(tool, [
      "uv", "tool", "install", "--python", SKILLSPECTOR_PYTHON, `skillspector[mcp]==${SKILLSPECTOR_VERSION}`
    ]);
  });

  test("le mode update force la reinstallation, le mode normal non", () => {
    const normal = skillspectorInstallArgs("uv")[1];
    const update = skillspectorInstallArgs("uv", true)[1];
    assert.equal(normal.includes("--force"), false);
    assert.equal(update.includes("--force"), true);
  });

  test("un shim deja present n'est pas reinstalle", () => {
    // Le shim est resolu dans le vrai home ; on ne peut pas y ecrire dans un
    // test, donc on verifie le contrat de resolution et le court-circuit.
    const shim = skillspectorShim("linux");
    assert.match(shim.replace(/\\/g, "/"), /\/\.local\/bin\/skillspector$/);
    assert.equal(skillspectorShim("win32").endsWith("skillspector.exe"), true);
    if (existsSync(shim)) {
      const result = installSkillspector("linux");
      assert.equal(result.skipped, true);
      assert.equal(result.ok, true);
    }
  });
});

describe("vendoring : installation operationnelle hors ligne", () => {
  test("le serveur Playwright MCP est livre dans le paquet", () => {
    assert.equal(existsSync(join(root, "vendor", "mcp", "playwright", "cli.js")), true);
    // npm never publishes node_modules: the vendored closure is stored as
    // lib-deps and materialised as node_modules by the installer.
    assert.equal(existsSync(join(root, "vendor", "mcp", "playwright", "lib-deps", "playwright", "cli.js")), true);
  });

  test("les packs de skills officiels sont dans le depot", () => {
    const skillsDir = join(root, "skills");
    for (const prefix of ["dart-add-unit-test", "expo-router", "impeccable"]) {
      assert.equal(existsSync(join(skillsDir, prefix, "SKILL.md")), true, prefix);
    }
    assert.equal(existsSync(join(skillsDir, "UPSTREAM-NOTICE.md")), true);
  });

  test("le catalogue et l'installateur pointent le MCP Playwright local", () => {
    const providers = JSON.parse(readFileSync(join(root, "catalog", "providers.json"), "utf8"));
    const playwright = providers.find((p: { id: string }) => p.id === "playwright");
    assert.deepEqual(playwright.command.slice(0, 2), ["node", "~/.config/novahiz/vendor/mcp/playwright/cli.js"]);
    const installer = readFileSync(join(root, "install", "install.mjs"), "utf8");
    assert.match(installer, /join\(home, "vendor", "mcp", "playwright", "cli\.js"\)/);
  });

  test("le tarball npm inclut le dossier vendor", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    assert.ok(pkg.files.includes("vendor"));
  });

  test("novahiz update --all declenche la mise a jour de tout", () => {
    const cli = readFileSync(join(root, "src", "cli.ts"), "utf8");
    assert.match(cli, /flagOn\(parsed, "all"\) \? commandUpdateAll/);
    const upgrade = readFileSync(join(root, "src", "commands", "upgrade.ts"), "utf8");
    assert.match(upgrade, /export function commandUpdateAll/);
    assert.match(upgrade, /"deps", "--install", "--update", "--yes"/);
  });
});
