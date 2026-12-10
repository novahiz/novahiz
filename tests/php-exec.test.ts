// P11 — exécuter PHP sans que le bruit de l'interpréteur décide du verdict.
//
// Incident : chaque `php` imprimait « Failed loading …xdebug.so » sur stderr.
// La commande réussissait, la sortie était illisible, et un contrôle naïf
// lisait ce bruit comme un échec. Le gate exigeait en plus une skill avant de
// lancer la moindre sonde shell.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { filterPhpNoise, isPhpNoise, phpArgs, runPhp } from "../src/php-exec.ts";

const phpAvailable = spawnSync("php", ["-v"], { encoding: "utf8" }).status === 0;

describe("P11: novahiz_exec_php", () => {
  test("le bruit de démarrage est reconnu et séparé", () => {
    assert.equal(isPhpNoise("Failed loading /usr/lib/php/xdebug.so"), true);
    assert.equal(isPhpNoise("PHP Warning:  Failed loading Zend extension 'xdebug'"), true);
    assert.equal(isPhpNoise("Fatal error: Uncaught RuntimeException"), false);

    const filtered = filterPhpNoise(
      ["Failed loading /usr/lib/php/xdebug.so", "PHP Warning:  Failed loading Zend extension 'xdebug'", "vrai message", ""].join(
        "\n"
      )
    );
    assert.equal(filtered.kept, "vrai message");
    assert.equal(filtered.noise.length, 2);
  });

  test("les arguments refusent le shell et les combinaisons impossibles", () => {
    const inline = phpArgs({ code: "echo 1;" });
    assert.ok(Array.isArray(inline));
    assert.deepEqual(inline.slice(-2), ["-r", "echo 1;"]);
    const both = phpArgs({ code: "echo 1;", script: "a.php" });
    assert.ok(!Array.isArray(both) && both.refused.length > 0);
    const none = phpArgs({});
    assert.ok(!Array.isArray(none) && none.refused.length > 0);
    const badIni = phpArgs({ code: "echo 1;", ini: { "a;rm -rf /": "1" } });
    assert.ok(!Array.isArray(badIni) && badIni.refused.includes("invalid ini key"));
    // Le code n'est jamais interpolé : il reste un seul élément d'argv.
    const args = phpArgs({ code: "echo 1; exit(0);" });
    assert.ok(Array.isArray(args));
    assert.equal(args.filter((entry) => entry.includes("echo 1;")).length, 1);
  });

  test("si php est présent, une sonde réussit et son bruit ne pollue pas stderr", (t) => {
    if (!phpAvailable) {
      t.skip("php absent de cette machine");
      return;
    }
    const result = runPhp({
      code: 'fwrite(STDERR, "Failed loading /tmp/fake-xdebug.so\\n"); echo "42";'
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.stdout, "42");
    assert.equal(result.stderr, "");
    assert.ok(result.noise.some((line) => line.includes("fake-xdebug")));
  });

  test("si php est présent, un script en erreur rend ok=false et le vrai stderr", (t) => {
    if (!phpAvailable) {
      t.skip("php absent de cette machine");
      return;
    }
    const dir = mkdtempSync(join(tmpdir(), "novahiz-php-"));
    try {
      const script = join(dir, "boom.php");
      writeFileSync(script, '<?php fwrite(STDERR, "vrai echec\\n"); exit(3);\n', "utf8");
      const result = runPhp({ script });
      assert.equal(result.ok, false);
      assert.equal(result.exitCode, 3);
      assert.equal(result.stderr, "vrai echec");
      assert.equal(result.mode, "script");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
