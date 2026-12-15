import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isInfrastructureCommand, isReadOnlyCommand } from "../src/readonly.ts";

describe("readonly: commandes shell en lecture seule", () => {
  test("git en lecture seule", () => {
    for (const command of [
      "git status",
      "git status --short",
      "git log --oneline -5",
      "git diff HEAD~1",
      "git show HEAD:src/app.ts",
      "git branch -a",
      "git rev-parse --show-toplevel",
      "git ls-files",
      "git -C C:/repo status"
    ]) {
      assert.equal(isReadOnlyCommand(command), true, command);
    }
  });

  test("git qui ecrit ou execute reste gate", () => {
    for (const command of [
      "git branch -D main",
      "git checkout main",
      "git reset --hard",
      "git clean -fdx",
      "git apply patch.diff",
      "git -c core.pager=calc log",
      "git --exec-path=C:/evil status",
      "git diff --output=out.txt",
      "git tag v1.0.0",
      "git tag -d v1.0.0",
      "git remote add origin https://x",
      "git config user.name x",
      "git stash",
      "git stash pop",
      "git worktree add ../x",
      "git reflog expire --all"
    ]) {
      assert.equal(isReadOnlyCommand(command), false, command);
    }
  });

  test("P6 : les sous-commandes de diagnostic git en lecture seule", () => {
    for (const command of [
      "git remote -v",
      "git remote",
      "git tag",
      "git tag -l v0.*",
      "git stash list",
      "git stash show",
      "git worktree list",
      "git reflog",
      "git config --get user.name",
      "git config --list",
      "git shortlog -sn"
    ]) {
      assert.equal(isReadOnlyCommand(command), true, command);
    }
    for (const command of ["git remote prune origin", "git tag -a v1 -m x", "git config core.autocrlf true", "git stash drop"]) {
      assert.equal(isReadOnlyCommand(command), false, command);
    }
  });

  test("P6 : familles diagnostiques, forme lectrice seulement", () => {
    for (const command of [
      "find . -name '*.ts'",
      "find src -type f -newer package.json",
      "docker ps",
      "docker images",
      "docker logs -f api",
      "docker inspect api",
      "docker compose ps",
      "docker compose logs api",
      "composer show",
      "composer diagnose",
      "composer validate",
      "composer --version",
      "php -v",
      "php -l src/index.php",
      "pip list",
      "pip show requests",
      "npm ls",
      "npm view novahiz",
      "npm outdated",
      "npm audit",
      "netstat -ano",
      "ipconfig /all",
      "printenv PATH",
      "uname -a",
      "sha256sum release.zip",
      "which node",
      "Get-Command node"
    ]) {
      assert.equal(isReadOnlyCommand(command), true, command);
    }
    for (const command of [
      "find . -delete",
      "find . -exec rm {} +",
      "find . -fprint out.txt",
      "docker run -it ubuntu",
      "docker compose down",
      "docker compose up",
      "composer install",
      "composer require x/y",
      "php artisan migrate",
      "php src/index.php",
      "pip install requests",
      "npm audit fix",
      "npm install",
      "npm ls --fix"
    ]) {
      assert.equal(isReadOnlyCommand(command), false, command);
    }
  });

  test("lecteurs de fichiers et de recherche", () => {
    for (const command of [
      "ls -la",
      "dir",
      "Get-ChildItem -Recurse",
      "gci src",
      "Get-Content package.json",
      "gc README.md",
      "cat README.md",
      "type README.md",
      "rg gate src",
      "grep -n function src/app.ts",
      "Select-String -Path src/app.ts -Pattern gate",
      "findstr gate src/app.ts",
      "stat file.txt",
      "wc -l README.md"
    ]) {
      assert.equal(isReadOnlyCommand(command), true, command);
    }
  });

  test("chainage, redirection et substitution refusent l'exemption", () => {
    for (const command of [
      "git status && rm -rf src",
      "git status; rm -rf src",
      "git status | Out-File x",
      "Get-Content a > b",
      "echo $(rm -rf src)",
      "git status\nrm -rf src",
      "git status & calc"
    ]) {
      assert.equal(isReadOnlyCommand(command), false, command);
    }
  });

  test("pipes de formatage sur une source read-only restent exemptes", () => {
    for (const command of [
      "Get-ChildItem -Recurse -Path src | Select-Object FullName",
      "Get-ChildItem -Recurse | Select-Object -ExpandProperty FullName",
      "git status --short | Select-Object -First 10",
      "Get-Content package.json | Select-String name",
      "rg gate src | Select-Object -First 5",
      "ls -la | head -20",
      "cat README.md | wc -l"
    ]) {
      assert.equal(isReadOnlyCommand(command), true, command);
    }
  });

  test("un pipe ne rend pas write une commande qui ecrit, ni n'autorise un staging", () => {
    for (const command of [
      "git status | Set-Content out.txt",
      "Get-ChildItem | Out-File x",
      "rm -rf src | Select-Object FullName",
      "git status || rm -rf src",
      "Get-Content a | ForEach-Object { Remove-Item $_ }"
    ]) {
      assert.equal(isReadOnlyCommand(command), false, command);
    }
  });

  test("runtimes: version seulement, jamais un script", () => {
    for (const command of ["node --version", "node -v", "python --version", "dart --version", "npm --version"]) {
      assert.equal(isReadOnlyCommand(command), true, command);
    }
    for (const command of ["node src/cli.ts", "python -c \"import os\"", "npm test", "dart analyze"]) {
      assert.equal(isReadOnlyCommand(command), false, command);
    }
  });

  test("P-GATE : les commandes de diagnostic et de réparation de novahiz restent toujours possibles", () => {
    // Un gate qui bloque la commande qui le répare se verrouille lui-même.
    for (const command of [
      "novahiz status",
      "novahiz doctor --deep",
      "novahiz sync",
      "novahiz repair --apply",
      "novahiz skills --category o2switch",
      "novahiz progress append --kind step --text x",
      "novahiz deploy check release.zip",
      "novahiz deploy verify https://example.com",
      "novahiz.cmd doctor",
      "node C:/home/dist/cli.js sync",
      "node --experimental-strip-types src/cli.ts doctor"
    ]) {
      assert.equal(isReadOnlyCommand(command), true, command);
    }
    // Ce qui change l'application du gate ou détruit des données reste gaté.
    for (const command of [
      "novahiz gate off",
      "novahiz gate on",
      "novahiz clean --apply",
      "novahiz backup restore x",
      "novahiz snap restore abc --force",
      "novahiz credentials remove supabase",
      "novahiz memory clean --apply",
      "novahiz init",
      "novahiz upgrade",
      "node C:/home/dist/cli.js gate off",
      "node mcp/novahiz-gate/index.mjs"
    ]) {
      assert.equal(isReadOnlyCommand(command), false, command);
    }
  });

  test("une commande vide ou inconnue reste gatee", () => {
    assert.equal(isReadOnlyCommand(""), false);
    assert.equal(isReadOnlyCommand("   "), false);
    assert.equal(isReadOnlyCommand("rm -rf src"), false);
    assert.equal(isReadOnlyCommand("Set-Content a b"), false);
    assert.equal(isReadOnlyCommand("curl https://example.com"), false);
    // `find -exec` and `less` can execute or write without a shell metacharacter.
    assert.equal(isReadOnlyCommand("find . -exec rm {} +"), false);
    assert.equal(isReadOnlyCommand("find . -delete"), false);
    assert.equal(isReadOnlyCommand("less README.md"), false);
  });
});

describe("readonly: commandes d'infrastructure", () => {
  test("serveur, build et lecture de processus sont reconnus", () => {
    for (const command of [
      "npm run dev",
      "npm run dev -- --port 3000",
      "npm start",
      "npm run build",
      "php artisan serve",
      "docker compose up -d",
      "Get-Process",
      "tasklist",
      "ps aux",
      "tsc --noEmit"
    ]) {
      assert.equal(isInfrastructureCommand(command), true, command);
    }
  });

  test("une commande qui installe, supprime ou enchaîne n'est jamais exemptée", () => {
    for (const command of [
      "npm install",
      "npm i express",
      "rm -rf /tmp/x",
      "npm run dev; rm -rf /",
      "git push",
      "node script.mjs",
      "npm run build && git push",
      ""
    ]) {
      assert.equal(isInfrastructureCommand(command), false, command);
    }
  });
});
