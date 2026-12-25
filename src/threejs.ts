import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { expandHome, type Spec } from "./spec.ts";

/**
 * Versioned Three.js layer for the Novahiz-pure `novahiz-threejs` skill.
 *
 * Every fact written into the layer comes from the `three` package actually
 * installed in the target project: its version, its exports, its addon files
 * and its own `@deprecated` annotations. Nothing is copied from a third-party
 * skill pack and nothing is guessed about an API that is not in the package.
 */

export const VERSION_BEGIN = "<!-- NOVAHIZ:THREEJS:VERSION:BEGIN -->";
export const VERSION_END = "<!-- NOVAHIZ:THREEJS:VERSION:END -->";

export type ThreeVersion = {
  version: string;
  source: string;
  packageDir: string | null;
};

export type Deprecation = {
  file: string;
  deprecatedSince: string;
  message: string;
  replacement: string | null;
};

export type LayerReport = {
  ok: boolean;
  version: string;
  packageDir: string;
  exportsChecked: number;
  addonsChecked: number;
  deprecations: Deprecation[];
  errors: string[];
  layer: string;
};

function readJson(path: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** Resolve the exact `three` version from package.json, then the lockfile. */
export function detectThreeVersion(projectRoot: string): ThreeVersion | null {
  const root = resolve(projectRoot);
  const pkg = readJson(join(root, "package.json"));
  let declared = "";
  if (pkg) {
    for (const field of ["dependencies", "devDependencies", "peerDependencies"]) {
      const bag = pkg[field];
      if (bag && typeof bag === "object" && typeof (bag as Record<string, unknown>).three === "string") {
        declared = String((bag as Record<string, unknown>).three);
      }
    }
  }
  const packageDir = findInstalledThree(root);
  const installed = packageDir ? String(readJson(join(packageDir, "package.json"))?.version ?? "") : "";
  const lockVersion = readLockVersion(root);
  const version = installed || lockVersion || declared.replace(/^[^0-9]*/, "");
  if (!version) return null;
  const source = installed
    ? "node_modules/three/package.json"
    : lockVersion
      ? "lockfile"
      : "package.json";
  return { version, source, packageDir };
}

function findInstalledThree(root: string): string | null {
  let current = root;
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = join(current, "node_modules", "three");
    if (existsSync(join(candidate, "package.json"))) return candidate;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

function readLockVersion(root: string): string {
  const lock = join(root, "package-lock.json");
  if (existsSync(lock)) {
    const parsed = readJson(lock);
    const entry = (parsed?.packages as Record<string, unknown> | undefined)?.["node_modules/three"];
    if (entry && typeof entry === "object" && typeof (entry as Record<string, unknown>).version === "string") {
      return String((entry as Record<string, unknown>).version);
    }
  }
  const bun = join(root, "bun.lock");
  if (existsSync(bun)) {
    const match = readFileSync(bun, "utf8").match(/"three"@([0-9]+\.[0-9]+\.[0-9]+[^",]*)/);
    if (match) return match[1];
  }
  return "";
}

/** Exported identifiers of a built bundle (`export { A, B as C, ... }`). */
export function exportedSymbols(filePath: string): Set<string> {
  const out = new Set<string>();
  if (!existsSync(filePath)) return out;
  const text = readFileSync(filePath, "utf8");
  for (const match of text.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of match[1].split(",")) {
      const clean = part.trim();
      if (!clean) continue;
      const alias = clean.split(/\s+as\s+/);
      out.add((alias[1] ?? alias[0]).trim());
    }
  }
  return out;
}

export function threeExports(packageDir: string): Record<string, Set<string>> {
  const build = join(packageDir, "build");
  return {
    core: new Set([...exportedSymbols(join(build, "three.core.js")), ...exportedSymbols(join(build, "three.module.js"))]),
    webgpu: exportedSymbols(join(build, "three.webgpu.js")),
    tsl: exportedSymbols(join(build, "three.tsl.js"))
  };
}

/** Addon paths present in the installed package (`three/addons/...`). */
export function addonFiles(packageDir: string): string[] {
  const root = join(packageDir, "examples", "jsm");
  if (!existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js")) out.push(`three/addons/${full.slice(root.length + 1).replace(/\\/g, "/")}`);
    }
  };
  walk(root);
  return out.sort();
}

/** Read `@deprecated, rNNN` annotations straight from the installed source. */
export function extractDeprecations(packageDir: string): Deprecation[] {
  const out: Deprecation[] = [];
  const dirs = [join(packageDir, "examples", "jsm"), join(packageDir, "src")];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.name.endsWith(".js")) continue;
      const text = readFileSync(full, "utf8");
      const since = text.match(/@deprecated[,\s]*(r\d+)/i)?.[1] ?? "";
      if (!since) continue;
      const warn = text.match(/console\.warn\(\s*['"`]([^'"`]+)['"`]/)?.[1] ?? "";
      const replacement = warn.match(/(?:use|instead use)\s+([A-Za-z0-9_.]+)/i)?.[1] ?? null;
      out.push({
        file: full.slice(packageDir.length + 1).replace(/\\/g, "/"),
        deprecatedSince: since,
        message: warn,
        replacement
      });
    }
  };
  for (const dir of dirs) walk(dir);
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

/** Locate the Novahiz-authored router skill in the chosen harness roots. */
export function locateThreeSkill(spec: Spec): string | null {
  for (const root of spec.config.skillRoots) {
    // `./skills` is relative to the Novahiz home, never to the caller's cwd.
    const expanded = expandHome(root);
    const base = isAbsolute(expanded) ? expanded : join(spec.root, expanded);
    const candidate = join(base, "novahiz-threejs", "SKILL.md");
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Read the version currently written into the router skill. */
export function readLayerMeta(skillPath: string): { version: string; generatedAt: string } | null {
  if (!existsSync(skillPath)) return null;
  const text = readFileSync(skillPath, "utf8");
  const start = text.indexOf(VERSION_BEGIN);
  const end = text.indexOf(VERSION_END);
  if (start < 0 || end < 0 || end <= start) return null;
  const block = text.slice(start, end);
  const version = block.match(/version:\s*([0-9]+\.[0-9]+\.[0-9]+[^\s]*)/)?.[1] ?? "";
  const generatedAt = block.match(/generatedAt:\s*(\S+)/)?.[1] ?? "";
  return version ? { version, generatedAt } : null;
}

/**
 * Build and verify the version layer from the installed package.
 * Fail-closed: a missing package or an empty export table is an error, never
 * an empty layer that would silently pass as verified.
 */
export function buildVersionLayer(projectRoot: string): LayerReport {
  const found = detectThreeVersion(projectRoot);
  if (!found?.packageDir) {
    return {
      ok: false,
      version: found?.version ?? "unknown",
      packageDir: "",
      exportsChecked: 0,
      addonsChecked: 0,
      deprecations: [],
      errors: ["no installed three package found under the project (install three first)"],
      layer: ""
    };
  }
  const pkgDir = found.packageDir;
  const exports = threeExports(pkgDir);
  const addons = addonFiles(pkgDir);
  const deprecations = extractDeprecations(pkgDir);
  const errors: string[] = [];
  if (exports.core.size === 0) errors.push("no core exports found in three build files");
  if (addons.length === 0) errors.push("no addon modules found in three/examples/jsm");

  // API families this doctrine relies on, checked against the real source:
  // core/webgpu exports and addon files. A family absent from this version is
  // reported as absent, never assumed from another release.
  const addonSet = new Set(addons);
  const families: { label: string; symbols?: string[]; addonPaths?: string[]; scope?: "core" | "webgpu" }[] = [
    { label: "Animation timer (core)", symbols: ["Timer", "Clock"], scope: "core" },
    {
      label: "HDR environment loaders (addons)",
      addonPaths: [
        "three/addons/loaders/HDRLoader.js",
        "three/addons/loaders/RGBELoader.js",
        "three/addons/loaders/EXRLoader.js"
      ]
    },
    { label: "glTF loaders (addons)", addonPaths: ["three/addons/loaders/GLTFLoader.js"] },
    { label: "WebGPU renderer", symbols: ["WebGPURenderer"], scope: "webgpu" },
    { label: "Node pipeline", symbols: ["RenderPipeline", "PostProcessing"], scope: "webgpu" },
    { label: "Light probe grid", symbols: ["LightProbeGridWebGL"], scope: "webgpu" },
    { label: "Cube render target", symbols: ["CubeRenderTarget", "WebGLCubeRenderTarget"], scope: "webgpu" },
    { label: "Render targets (core)", symbols: ["WebGLRenderTarget"], scope: "core" }
  ];
  const lines: string[] = [
    `version: ${found.version}`,
    `generatedAt: ${new Date().toISOString()}`,
    `source: ${found.source} (paquet three installé)`,
    "",
    `## Version vérifiée : three@${found.version}`,
    "",
    "Cette section est générée mécaniquement depuis le paquet installé. Toute API",
    "citée ci-dessous existe effectivement dans cette version ; une entrée absente",
    "ne doit pas être utilisée.",
    "",
    "### Familles d'API confirmées",
    ""
  ];
  for (const family of families) {
    const present = [
      ...(family.symbols ?? []).filter((name) =>
        family.scope === "webgpu" ? exports.webgpu.has(name) || exports.core.has(name) : exports.core.has(name)
      ),
      ...(family.addonPaths ?? []).filter((path) => addonSet.has(path))
    ];
    lines.push(`- ${family.label} : ${present.length > 0 ? present.join(", ") : "absent de cette version"}`);
  }
  lines.push(
    "",
    `Exports confirmés : ${exports.core.size} (core), ${exports.webgpu.size} (webgpu), ${exports.tsl.size} (tsl).`,
    `Modules addons présents : ${addons.length}.`,
    "",
    "### Dépréciations déclarées par le paquet"
  );
  if (deprecations.length === 0) {
    lines.push("", "Aucune annotation `@deprecated` trouvée dans les sources installées.");
  } else {
    lines.push("");
    for (const dep of deprecations.slice(0, 40)) {
      const fix = dep.replacement ? ` → ${dep.replacement}` : "";
      lines.push(`- \`${dep.file}\` (${dep.deprecatedSince}) : ${dep.message || "déprécié"}${fix}`);
    }
    if (deprecations.length > 40) lines.push(`- … et ${deprecations.length - 40} autre(s) annotation(s) dans le paquet.`);
  }
  lines.push(
    "",
    "### Chemins d'import vérifiés",
    "",
    "- Noyau : `three` ; WebGPU : `three/webgpu` ; TSL : `three/tsl` ; addons : `three/addons/<chemin>`.",
    "- Avant d'écrire un import `three/addons/...`, confirmer que le fichier figure dans les modules présents ci-dessus.",
    "",
    "Aucun exemple de code n'est copié d'un pack tiers. Pour les notes de migration",
    "entre versions, consulter le guide officiel de la version cible et citer sa source."
  );

  return {
    ok: errors.length === 0,
    version: found.version,
    packageDir: pkgDir,
    exportsChecked: exports.core.size + exports.webgpu.size + exports.tsl.size,
    addonsChecked: addons.length,
    deprecations,
    errors,
    layer: lines.join("\n")
  };
}

/** Write the verified layer between the markers of the router skill. */
export function syncThreeLayer(projectRoot: string, spec: Spec, force = false): LayerReport & { target: string | null; state: string } {
  const report = buildVersionLayer(projectRoot);
  const target = locateThreeSkill(spec);
  if (!target) {
    return { ...report, ok: false, target: null, state: "skill-absent", errors: [...report.errors, "novahiz-threejs/SKILL.md absent from skillRoots"] };
  }
  const meta = readLayerMeta(target);
  if (!force && report.ok && meta?.version === report.version) {
    return { ...report, target, state: "inchange" };
  }
  if (!report.ok) return { ...report, target, state: "verification-failed" };
  const text = readFileSync(target, "utf8");
  const start = text.indexOf(VERSION_BEGIN);
  const end = text.indexOf(VERSION_END);
  if (start < 0 || end < 0 || end <= start) {
    return { ...report, target, state: "markers-absent", ok: false, errors: [...report.errors, "version markers missing from SKILL.md"] };
  }
  const next = `${text.slice(0, start + VERSION_BEGIN.length)}\n${report.layer}\n${text.slice(end)}`;
  writeFileSync(target, next, "utf8");
  return { ...report, target, state: "corrige" };
}

/** Status shown by `novahiz_threejs_status` without writing anything. */
export function threeLayerStatus(projectRoot: string, spec: Spec) {
  const found = detectThreeVersion(projectRoot);
  const target = locateThreeSkill(spec);
  const meta = target ? readLayerMeta(target) : null;
  return {
    projectRoot: resolve(projectRoot),
    detectedVersion: found?.version ?? null,
    versionSource: found?.source ?? null,
    packageDir: found?.packageDir ?? null,
    skillPath: target,
    layerVersion: meta?.version ?? null,
    generatedAt: meta?.generatedAt ?? null,
    upToDate: Boolean(found?.version && meta?.version === found.version)
  };
}
