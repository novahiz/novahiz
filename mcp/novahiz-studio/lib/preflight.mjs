// Pre-render checks for a Novahiz Studio project.
//
// A finished render only proves that HyperFrames wrote a file. These checks
// catch the failures that make that file wrong before the render starts:
// root attributes that disagree with project metadata, missing assets, and a
// 3D scene whose Novahiz Three.js version layer has not been verified.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadProject, workingTree } from "./store.mjs";

const ATTR = {
  width: /data-width\s*=\s*["'](\d+)["']/i,
  height: /data-height\s*=\s*["'](\d+)["']/i,
  fps: /data-fps\s*=\s*["'](\d+(?:\.\d+)?)["']/i,
  duration: /data-duration\s*=\s*["'](\d+(?:\.\d+)?)["']/i
};

const RATIO = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5 };

export function studioPreflight(projectRoot, projectId, threeStatus = null) {
  const { meta } = loadProject(projectRoot, projectId);
  const { dir, tree } = workingTree(projectRoot, projectId);
  const checks = [];
  const add = (id, status, detail) => checks.push({ id, status, detail });

  const index = tree["index.html"] ? readFileSync(join(dir, "files", "index.html"), "utf8") : "";
  if (!index) {
    add("index", "error", "index.html missing from the committed tree");
  } else {
    const found = Object.fromEntries(Object.entries(ATTR).map(([key, pattern]) => [key, index.match(pattern)?.[1] ?? null]));
    const missing = Object.entries(found).filter(([, value]) => value === null).map(([key]) => key);
    if (missing.length > 0) {
      add("root-attributes", "error", `missing data-* attributes on the composition root: ${missing.join(", ")}`);
    } else {
      add("root-attributes", "ok", `width=${found.width} height=${found.height} fps=${found.fps} duration=${found.duration}`);
    }
    if (found.fps !== null && Number(found.fps) !== Number(meta.fps)) {
      add("fps-match", "error", `index.html data-fps=${found.fps} disagrees with project fps=${meta.fps}`);
    } else {
      add("fps-match", "ok", `fps=${meta.fps}`);
    }
    if (found.duration !== null && Number(found.duration) !== Number(meta.duration)) {
      add("duration-match", "error", `index.html data-duration=${found.duration} disagrees with project duration=${meta.duration}`);
    } else {
      add("duration-match", "ok", `duration=${meta.duration}`);
    }
    if (found.width && found.height && RATIO[meta.ratio]) {
      const actual = Number(found.width) / Number(found.height);
      if (Math.abs(actual - RATIO[meta.ratio]) > 0.01) {
        add("ratio-match", "error", `index.html ratio ${found.width}x${found.height} disagrees with project ratio ${meta.ratio}`);
      } else {
        add("ratio-match", "ok", `ratio=${meta.ratio}`);
      }
    }
  }

  // Every asset reference in the committed text files must exist in the tree.
  const assetRefs = new Set();
  for (const path of Object.keys(tree)) {
    if (!/\.(html|css|js|mjs|json)$/i.test(path)) continue;
    const text = readFileSync(join(dir, "files", path), "utf8");
    for (const match of text.matchAll(/(?:src|href)\s*=\s*["'](assets\/[^"']+)["']|url\(["']?(assets\/[^"')]+)["']?\)/gi)) {
      assetRefs.add((match[1] ?? match[2]).replace(/^\.\//, "").replace(/\\/g, "/"));
    }
  }
  const missingAssets = [...assetRefs].filter((ref) => !tree[ref]);
  if (missingAssets.length > 0) {
    add("assets", "error", `referenced assets absent from the committed tree: ${missingAssets.join(", ")}`);
  } else {
    add("assets", "ok", `${assetRefs.size} asset reference(s) resolved`);
  }

  // A 3D composition needs the Novahiz Three.js doctrine and its version layer.
  const is3D = Object.keys(tree).some((path) => /\.(glsl|glb|gltf|hdr)$/i.test(path)) ||
    Object.entries(tree).some(([path]) => {
      if (!/\.(html|css|js|mjs|json)$/i.test(path)) return false;
      const text = readFileSync(join(dir, "files", path), "utf8");
      return /\bthree\b|webgl|webgpu|react three fiber|\br3f\b/i.test(text);
    });
  if (is3D) {
    add("threejs-doctrine", "warning", "3D composition: load novahiz-threejs before editing it");
    if (threeStatus) {
      if (!threeStatus.detectedVersion) {
        add("threejs-version", "warning", "no three version detected in the target project");
      } else if (!threeStatus.upToDate) {
        add("threejs-version", "warning", `version layer is not aligned with three@${threeStatus.detectedVersion}; call novahiz_threejs_sync`);
      } else {
        add("threejs-version", "ok", `version layer aligned with three@${threeStatus.detectedVersion}`);
      }
    }
  }

  const errors = checks.filter((entry) => entry.status === "error");
  const warnings = checks.filter((entry) => entry.status === "warning");
  return { ok: errors.length === 0, errors, warnings, checks, revision: meta.revision ?? null };
}
