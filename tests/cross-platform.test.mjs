// Contrat cross-platform, ecrit en JS pur pour tourner aussi la ou Node est
// compile sans support TypeScript (Node 24 sous Kali WSL). Les modules sont
// importes depuis dist/, produit par `npm run prepare` et livre au users.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { bootstrapFor, linuxBootstrapKey, pathDirectories } from "../dist/deps.js";
import { verifierPolitiquePlaywright } from "../dist/playwright-policy.js";
import {
  harnessCliPaths,
  harnessCliPresent,
  playwrightBrowserFlag,
  shellSetting
} from "../install/lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("le drapeau navigateur suit la plateforme", () => {
  assert.equal(playwrightBrowserFlag("win32"), "--browser=msedge");
  assert.equal(playwrightBrowserFlag("linux"), "--browser=webkit");
  assert.equal(playwrightBrowserFlag("darwin"), "--browser=webkit");
});

test("la politique navigateur accepte WebKit sur Linux mais pas sous Windows", () => {
  const webkit = ["npx", "-y", "@playwright/mcp", "--browser=webkit", "--user-data-dir=/home/kali/.opencode/playwright-profile"];
  assert.deepEqual(verifierPolitiquePlaywright(webkit, "linux"), []);
  assert.ok(verifierPolitiquePlaywright(webkit, "win32").some((p) => p.includes("--browser=msedge")));
});

test("Chrome et Chromium restent interdits sur toutes les plateformes", () => {
  for (const platform of ["win32", "linux", "darwin"]) {
    for (const browser of ["chrome", "chromium"]) {
      const commande = ["npx", "@playwright/mcp", `--browser=${browser}`, "--user-data-dir=/p"];
      assert.ok(
        verifierPolitiquePlaywright(commande, platform).some((p) => p.includes("Chromium/Chrome")),
        `${platform}/${browser}`
      );
    }
  }
});

test("le profil persistant reste obligatoire sur Linux", () => {
  const problemes = verifierPolitiquePlaywright(["npx", "@playwright/mcp", "--browser=webkit"], "linux");
  assert.equal(problemes.length, 1);
  assert.match(problemes[0], /user-data-dir/);
});

test("le CLI officiel OpenCode est detecte dans ~/.opencode/bin hors Windows", () => {
  assert.equal(harnessCliPaths("opencode", {}, "win32").length, 0);
  const paths = harnessCliPaths("opencode", {}, "linux");
  assert.equal(paths.length, 1);
  assert.match(paths[0], /\.opencode[\/\\]bin[\/\\]opencode$/);
  assert.equal(harnessCliPresent("opencode", (name) => name === "opencode", {}, "win32"), true);
});

test("le PATH POSIX inclut les binaires utilisateur, pas le PATH Windows", () => {
  const linux = pathDirectories({ PATH: "/usr/bin" }, "linux");
  assert.ok(linux.some((dir) => dir.endsWith(join(".local", "bin"))));
  assert.ok(linux.some((dir) => dir.endsWith(join(".opencode", "bin"))));
  const win32 = pathDirectories({ PATH: "C:\\Windows\\System32" }, "win32");
  assert.deepEqual(win32, ["C:\\Windows\\System32"]);
});

test("le shell declare respecte SHELL sur Linux et pwsh sur Windows", () => {
  assert.equal(shellSetting({ SHELL: "/bin/zsh" }, "linux"), "zsh");
  assert.equal(shellSetting({}, "win32", () => false), "powershell");
});

test("la famille Linux est resolue depuis os-release", () => {
  assert.equal(linuxBootstrapKey('ID="kali"\nID_LIKE="debian"\n'), "linux-debian");
  assert.equal(linuxBootstrapKey('ID=fedora\n'), "linux-rpm");
  assert.equal(linuxBootstrapKey("ID=arch\n"), "linux-arch");
  assert.equal(linuxBootstrapKey("ID=alpine\n"), "linux-alpine");
  assert.equal(linuxBootstrapKey(null), "linux");
  assert.equal(linuxBootstrapKey("ID=unknown-distro\n"), "linux");
});

test("un bootstrap de catalogue reste un seul argv spawnable", () => {
  const provider = {
    id: "adb",
    bootstrap: {
      linux: ["sudo", "apt-get", "install", "-y", "adb", "sudo", "apt-get", "install", "-y", "android-sdk"],
      "linux-debian": ["sudo", "apt-get", "install", "-y", "adb"],
      default: ["install", "adb"]
    }
  };
  assert.deepEqual(
    bootstrapFor(provider, "linux", () => 'ID="kali"\nID_LIKE="debian"\n'),
    ["sudo", "apt-get", "install", "-y", "adb"]
  );
  assert.deepEqual(bootstrapFor(provider, "linux", () => "ID=unknown\n"), [
    "sudo", "apt-get", "install", "-y", "adb", "sudo", "apt-get", "install", "-y", "android-sdk"
  ]);
});

test("le catalogue livre une seule commande par plateforme pour adb", () => {
  const providers = JSON.parse(readFileSync(join(root, "catalog", "providers.json"), "utf8"));
  const stitch = providers.find((p) => p.id === "stitch-fidelity");
  assert.ok(stitch?.bootstrap, "bootstrap present");
  for (const [key, argv] of Object.entries(stitch.bootstrap)) {
    assert.ok(Array.isArray(argv) && argv.length > 0, `${key} est un argv`);
    assert.ok(!argv.includes("sudo", 1), `${key} ne concatene pas deux commandes sudo`);
    assert.ok(!argv.includes("winget", 1), `${key} ne concatene pas deux commandes winget`);
    assert.ok(!argv.includes("brew", 1), `${key} ne concatene pas deux commandes brew`);
  }
  assert.deepEqual(stitch.bootstrap["linux-debian"], ["sudo", "apt-get", "install", "-y", "adb"]);
});

test("le lanceur CLI prefere dist/cli.js sur tous les systemes", () => {
  const source = readFileSync(join(root, "bin", "novahiz.mjs"), "utf8");
  const distChoice = source.indexOf("if (existsSync(dist))");
  assert.ok(distChoice >= 0, "choix de dist present");
  assert.ok(!source.includes("target = src"), "aucune selection de src/cli.ts");
});
