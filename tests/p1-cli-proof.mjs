// P1 acceptance proof: three `gate check` cases on a real fixture project.
// Run from the repository root: node tests/p1-cli-proof.mjs
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const root = resolve(tmpdir(), "opencode", "p1-fixture");
rmSync(root, { recursive: true, force: true });
for (const dir of ["lang", "resources/views", "node_modules/.bin"]) {
  mkdirSync(join(root, dir), { recursive: true });
}
writeFileSync(join(root, "package.json"), '{"name":"p1-fixture"}\n');
writeFileSync(join(root, ".prettierrc.json"), "{}\n");
writeFileSync(join(root, "eslint.config.mjs"), "export default [];\n");
writeFileSync(join(root, ".oxlintrc.json"), "{}\n");
writeFileSync(join(root, "composer.json"), "{}\n");
writeFileSync(join(root, ".php-cs-fixer.php"), "<?php\n");
for (const bin of ["prettier", "eslint", "oxlint"]) {
  writeFileSync(join(root, "node_modules/.bin", `${bin}.cmd`), "");
}
writeFileSync(join(root, "lang/en.json"), '{"welcome":"Bienvenue"}\n');
writeFileSync(
  join(root, "resources/views/welcome.blade.php"),
  "<div>{{ $user->name }}</div>\n",
);

const body =
  '<section class="hero"><h1>Bienvenue</h1><p>Un paragraphe assez long pour depasser le seuil de deux cents caracteres et laisser les regles de design s appliquer sans que la garde de trivialite ne les ecarte avant evaluation.</p></section>';

const cases = [
  {
    name: "lang/en.json + seo-geo",
    file: join(root, "lang/en.json"),
    categories: "seo-geo",
    content: '{"welcome":"Bienvenue"}',
  },
  {
    name: "welcome.blade.php + design-ui",
    file: join(root, "resources/views/welcome.blade.php"),
    categories: "design-ui",
    content: body,
  },
  {
    name: "Hero.tsx + design-ui",
    file: join(root, "src/Hero.tsx"),
    categories: "design-ui",
    content: body,
  },
];

for (const testCase of cases) {
  const run = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "src/cli.ts",
      "gate",
      "check",
      "--tool",
      "edit",
      "--file",
      testCase.file,
      "--categories",
      testCase.categories,
      "--prompt",
      testCase.categories === "seo-geo"
        ? "traduire les libelles"
        : "ameliorer la mise en page",
      "--content",
      testCase.content,
    ],
    { encoding: "utf8", env: { ...process.env, NOVAHIZ_HOME: resolve(".") } },
  );
  console.log(`\n=== ${testCase.name} (exit ${run.status}) ===`);
  console.log((run.stdout || "").trim());
  if ((run.stderr || "").trim()) console.log("STDERR:", run.stderr.trim());
}
