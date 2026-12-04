// Politique de qualité obligatoire (audit 2026-12-03).
//
// La présence des outils et de leur configuration est un fait vérifiable sur
// disque : le gate peut donc l'exiger comme une règle. Aucune commande n'est
// exécutée pendant une vérification (coût O(fichiers statiques), sans effet de
// bord). L'installation est explicite (`novahiz quality init --install`) ou
// imposée par la règle via la skill.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

export type ToolId =
  | "prettier"
  | "eslint"
  | "oxlint"
  | "php-cs-fixer"
  | "rustfmt"
  | "rubocop"
  | "gofmt"
  | "ruff"
  | "dart-format"
  | "ktlint";

export type ToolDef = {
  id: ToolId;
  label: string;
  stack: string[];
  npm?: string;
  configs: string[];
  markers: string[];
  install: string;
  homepage: string;
  license: string;
};

/** Panel open source, distribué avec des commandes d'installation vérifiables. */
export const TOOLS: ToolDef[] = [
  {
    id: "prettier",
    label: "Prettier",
    stack: ["js", "ts", "react", "json", "css", "md", "yaml"],
    npm: "prettier",
    configs: [".prettierrc", ".prettierrc.json", ".prettierrc.jsonc", ".prettierrc.yaml", "prettier.config.mjs", "prettier.config.js"],
    markers: ["package.json"],
    install: "npm install --save-dev --save-exact prettier@3.10.2",
    homepage: "https://prettier.io",
    license: "MIT"
  },
  {
    id: "eslint",
    label: "ESLint",
    stack: ["js", "ts", "react"],
    npm: "eslint",
    configs: [".eslintrc", ".eslintrc.json", ".eslintrc.cjs", "eslint.config.js", "eslint.config.mjs", "eslint.config.ts"],
    markers: ["package.json"],
    install: "npm install --save-dev eslint @eslint/js typescript-eslint eslint-config-prettier",
    homepage: "https://eslint.org",
    license: "MIT"
  },
  {
    id: "oxlint",
    label: "oxlint",
    stack: ["js", "ts", "react"],
    npm: "oxlint",
    configs: [".oxlintrc.json", "oxlint.json", ".oxlintrc"],
    markers: ["package.json"],
    install: "npm install --save-dev --save-exact oxlint@1.96.0",
    homepage: "https://oxlint.io",
    license: "MIT"
  },
  {
    id: "php-cs-fixer",
    label: "PHP-CS-Fixer",
    stack: ["php"],
    configs: [".php-cs-fixer.php", ".php-cs-fixer.dist.php", "pint.json"],
    markers: ["composer.json"],
    install: "composer require --dev friendsofphp/php-cs-fixer",
    homepage: "https://github.com/PHP-CS-Fixer/PHP-CS-Fixer",
    license: "MIT"
  },
  {
    id: "rustfmt",
    label: "rustfmt",
    stack: ["rust"],
    configs: ["rustfmt.toml", ".rustfmt.toml", ".novahiz/quality.json"],
    markers: ["Cargo.toml"],
    install: "rustup component add rustfmt",
    homepage: "https://github.com/rust-lang/rustfmt",
    license: "Apache-2.0/MIT"
  },
  {
    id: "rubocop",
    label: "RuboCop",
    stack: ["ruby"],
    configs: [".rubocop.yml", ".rubocop.yaml"],
    markers: ["Gemfile"],
    install: "bundle add rubocop --group development",
    homepage: "https://rubocop.org",
    license: "MIT"
  },
  {
    id: "gofmt",
    label: "gofmt",
    stack: ["go"],
    configs: [".novahiz/quality.json"],
    markers: ["go.mod"],
    install: "go install golang.org/x/tools/cmd/gofmt@latest",
    homepage: "https://go.dev/blog/gofmt",
    license: "BSD-3-Clause"
  },
  {
    id: "ruff",
    label: "Ruff",
    stack: ["python"],
    configs: ["ruff.toml", ".ruff.toml", "pyproject.toml"],
    markers: ["pyproject.toml", "requirements.txt"],
    install: "python -m pip install --user ruff",
    homepage: "https://docs.astral.sh/ruff",
    license: "MIT"
  },
  {
    id: "dart-format",
    label: "dart format",
    stack: ["dart"],
    configs: [".novahiz/quality.json", "analysis_options.yaml"],
    markers: ["pubspec.yaml"],
    install: "dart --version (format fait partie du SDK)",
    homepage: "https://dart.dev/tools/dart-format",
    license: "BSD-3-Clause"
  },
  {
    id: "ktlint",
    label: "ktlint",
    stack: ["kotlin"],
    configs: [".editorconfig", ".novahiz/quality.json"],
    markers: ["build.gradle", "build.gradle.kts", "pom.xml"],
    install: "gradle ktlintApplyToIdea ou ajouter le plugin ktlint",
    homepage: "https://pinterest.github.io/ktlint",
    license: "MIT"
  }
];

export type ToolStatus = {
  id: ToolId;
  required: boolean;
  installed: boolean;
  configured: boolean;
  ready: boolean;
  missing: string[];
  install: string;
};

function readJson(path: string): Record<string, unknown> | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function hasDep(pkg: Record<string, unknown> | null, name: string): boolean {
  if (!pkg) return false;
  return ["dependencies", "devDependencies", "peerDependencies"].some((key) => {
    const group = pkg[key];
    return !!group && typeof group === "object" && name in (group as Record<string, unknown>);
  });
}

function anyExists(root: string, names: string[]): string | null {
  for (const name of names) {
    if (existsSync(join(root, name))) return name;
  }
  return null;
}

function walkHasFile(root: string, extensions: string[], maxDepth = 3): boolean {
  const queue: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }];
  const skipped = new Set([".git", "node_modules", "dist", "build", ".next", "coverage", "vendor"]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || current.depth > maxDepth) continue;
    let entries: string[];
    try {
      entries = readdirSync(current.dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (skipped.has(entry)) continue;
      const path = join(current.dir, entry);
      if (extensions.some((extension) => entry.endsWith(extension))) return true;
      try {
        if (current.depth < maxDepth && statSync(path).isDirectory()) {
          queue.push({ dir: path, depth: current.depth + 1 });
        }
      } catch {
        // Lien brisé ou fichier inaccessible : on passe au suivant.
      }
    }
  }
  return false;
}

export function detectStack(root: string): string[] {
  const stack: string[] = [];
  const pkg = readJson(join(root, "package.json"));
  if (pkg || walkHasFile(root, [".ts", ".tsx", ".js", ".jsx"])) stack.push("js", "ts");
  if (walkHasFile(root, [".tsx", ".jsx"])) stack.push("react");
  if (existsSync(join(root, "composer.json")) || walkHasFile(root, [".php"])) stack.push("php");
  if (existsSync(join(root, "Cargo.toml")) || walkHasFile(root, [".rs"])) stack.push("rust");
  if (existsSync(join(root, "Gemfile")) || walkHasFile(root, [".rb"])) stack.push("ruby");
  if (existsSync(join(root, "go.mod")) || walkHasFile(root, [".go"])) stack.push("go");
  if (existsSync(join(root, "pyproject.toml")) || walkHasFile(root, [".py"])) stack.push("python");
  if (existsSync(join(root, "pubspec.yaml")) || walkHasFile(root, [".dart"])) stack.push("dart");
  if (walkHasFile(root, [".kt", ".kts"])) stack.push("kotlin");
  if (pkg || walkHasFile(root, [".json", ".css", ".md", ".yml", ".yaml"])) stack.push("json", "css", "md", "yaml");
  return [...new Set(stack)];
}

export function requiredTools(root: string): ToolDef[] {
  const stack = new Set(detectStack(root));
  return TOOLS.filter((tool) => tool.stack.some((item) => stack.has(item)));
}

export function checkTool(root: string, id: ToolId): ToolStatus {
  const tool = TOOLS.find((entry) => entry.id === id);
  if (!tool) throw new Error(`outil de qualité inconnu : ${id}`);
  const pkg = readJson(join(root, "package.json"));
  const binName = tool.npm ? (process.platform === "win32" ? `${tool.npm}.cmd` : tool.npm) : "";
  const installed = tool.npm
    ? hasDep(pkg, tool.npm) || existsSync(join(root, "node_modules", ".bin", binName))
    : anyExists(root, tool.markers) !== null;
  const config = anyExists(root, tool.configs);
  const missing: string[] = [];
  if (!installed) missing.push(`${tool.label} n'est pas installé dans le projet`);
  if (!config) missing.push(`configuration manquante (${tool.configs.slice(0, 3).join(", ")})`);
  return {
    id,
    required: true,
    installed,
    configured: config !== null,
    ready: installed && config !== null,
    missing,
    install: tool.install,
  };
}

export function qualityCheck(root: string): { root: string; stack: string[]; tools: ToolStatus[]; ready: boolean } {
  const tools = requiredTools(root).map((tool) => checkTool(root, tool.id));
  return { root, stack: detectStack(root), tools, ready: tools.every((tool) => tool.ready) };
}

const PRETTIER_RC = {
  printWidth: 100,
  singleQuote: true,
  trailingComma: "all",
  semi: true,
  tabWidth: 2,
  useTabs: false,
  endOfLine: "lf",
  arrowParens: "always",
  bracketSameLine: false
};

const PRETTIER_IGNORE = [
  "node_modules", "dist", "build", ".next", "coverage", "vendor", ".playwright-mcp", "tmp",
  "*.lock", "package-lock.json", "pnpm-lock.yaml", "yarn.lock",
  "*.min.js", "*.map", "generated"
];

const OXLINT_RC = {
  categories: {
    correctness: "error",
    suspicious: "warn",
    perf: "warn"
  },
  rules: {
    // Les scripts CLI et les functions logghent volontairement ; un await en
    // boucle peut être un traitement séquentiel voulu. Le reste est du style,
    // pas de la qualité : Prettier gère déjà le formatage.
    "no-console": "off",
    "no-await-in-loop": "off",
    "no-underscore-dangle": "off",
    "no-useless-concat": "off",
    "unicorn/no-useless-spread": "off",
    "unicorn/no-useless-fallback-in-spread": "off",
    "unicorn/prefer-set-has": "off",
    "unicorn/no-array-sort": "off",
    "unicorn/no-array-reverse": "off",
    "unicorn/consistent-function-scoping": "off",
    "oxc/no-map-spread": "off",
    "unicorn/prefer-string-starts-ends-with": "off",
    "unicorn/no-new-array": "off",
    "unicorn/no-thenable": "off"
  }
};

const EDITORCONFIG = "root = true\n\n[*]\ncharset = utf-8\nend_of_line = lf\ninsert_final_newline = true\nindent_style = space\nindent_size = 2\ntrim_trailing_whitespace = true\n";

function writeIfMissing(path: string, content: string): boolean {
  if (existsSync(path)) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, "utf8");
  return true;
}

/** Écrit la configuration et le manifeste. Aucune installation réseau ici. */
export function qualityInit(root: string): { written: string[]; report: ReturnType<typeof qualityCheck>; installCommands: string[] } {
  const written: string[] = [];
  const tools = requiredTools(root);
  const stack = detectStack(root);

  if (tools.some((tool) => tool.id === "prettier")) {
    if (writeIfMissing(join(root, ".prettierrc.json"), `${JSON.stringify(PRETTIER_RC, null, 2)}\n`)) written.push(".prettierrc.json");
    if (writeIfMissing(join(root, ".prettierignore"), `${PRETTIER_IGNORE.join("\n")}\n`)) written.push(".prettierignore");
  }
  if (tools.some((tool) => tool.id === "oxlint")) {
    if (writeIfMissing(join(root, ".oxlintrc.json"), `${JSON.stringify(OXLINT_RC, null, 2)}\n`)) written.push(".oxlintrc.json");
  }
  if (writeIfMissing(join(root, ".editorconfig"), EDITORCONFIG)) written.push(".editorconfig");

  const manifest = {
    version: 1,
    generatedBy: "novahiz quality init",
    stack,
    requiredTools: tools.map((tool) => tool.id),
    policy: "strict",
    bypass: "NOVAHIZ_GATE_REPAIR=1 (installation uniquement)"
  };
  const manifestPath = join(root, ".novahiz", "quality.json");
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  written.push(".novahiz/quality.json");

  return {
    written,
    report: qualityCheck(root),
    installCommands: tools
      .map((tool) => checkTool(root, tool.id))
      .filter((status) => !status.ready)
      .map((status) => status.install)
  };
}

/** Installe les dépendances manquantes, uniquement sur demande explicite. */
export function qualityInstall(root: string, only?: ToolId[]): { commands: string[]; results: Array<{ command: string; status: number | null }> } {
  const statuses = requiredTools(root)
    .filter((tool) => !only || only.includes(tool.id))
    .map((tool) => checkTool(root, tool.id))
    .filter((status) => !status.ready);
  const results: Array<{ command: string; status: number | null }> = [];
  for (const status of statuses) {
    const parts = status.install.split(" ");
    const result = spawnSync(parts[0], parts.slice(1), { cwd: root, stdio: "inherit", env: process.env });
    results.push({ command: status.install, status: result.status });
  }
  return { commands: statuses.map((status) => status.install), results };
}

/** Binaire Prettier du projet, avec repli sur celui fourni par Novahiz. */
export function prettierBin(root: string): string | null {
  const local = join(root, "node_modules", ".bin", process.platform === "win32" ? "prettier.cmd" : "prettier");
  if (existsSync(local)) return local;
  try {
    return createRequire(import.meta.url).resolve("prettier/bin/prettier.cjs");
  } catch {
    return null;
  }
}

/** Binaire oxlint du projet, avec repli sur la dépendance Novahiz. */
export function oxlintBin(root: string): string | null {
  const local = join(root, "node_modules", ".bin", process.platform === "win32" ? "oxlint.cmd" : "oxlint");
  if (existsSync(local)) return local;
  try {
    return createRequire(import.meta.url).resolve("oxlint/bin/oxlint");
  } catch {
    return null;
  }
}
