// novahiz-studio (mcp/novahiz-studio): store, job queue, verification inputs
// and catalogue. The live render (real hyperframes CLI) is covered by the
// manual smoke run; these tests cover the deterministic contract that must not
// drift: atomic commits, the revision lock, restore-as-new-version, one active
// job per project, a cancelled job never overwritten, orphan reconciliation,
// composition expectation parsing and the imported guide catalogue.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { claudeCodeAgentMarkdown } from "../install/lib.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const studioDir = join(here, "..", "mcp", "novahiz-studio");
const serverSource = readFileSync(join(studioDir, "index.mjs"), "utf8");

// The studio libs are plain .mjs without declarations: load them through a
// computed URL so the test exercises the shipped module, typed locally.
const load = (rel: string): Promise<any> => import(pathToFileURL(join(studioDir, rel)).href);

const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const roots: string[] = [];
function tempRoot(): string {
  const root = mkdtempSync(join(os.tmpdir(), "novahiz-studio-"));
  roots.push(root);
  return root;
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate: () => boolean, label: string, timeoutMs = 5000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await sleep(15);
  }
  assert.fail(`timeout waiting for ${label}`);
}

const codeOf = (code: string) => (error: unknown) => (error as { code?: string }).code === code;

describe("novahiz-studio: store versionne", () => {
  test("createProject cree la v1, la composition par defaut et materialise files/", async () => {
    const store = await load("lib/store.mjs");
    const root = tempRoot();
    const created = store.createProject(root, { projectId: "demo", title: "Demo", ratio: "16:9", fps: 30, duration: 4 });
    assert.equal(created.versionId, "v1");
    assert.equal(created.versionNumber, 1);
    assert.equal(created.unchanged, false);

    const filesDir = join(root, ".novahiz", "studio", "demo", "files");
    for (const rel of ["index.html", "compositions/main.css", "compositions/main.js", "hyperframes.json", "assets/.gitkeep"]) {
      assert.ok(existsSync(join(filesDir, rel)), `${rel} doit exister dans files/`);
    }
    const html = readFileSync(join(filesDir, "index.html"), "utf8");
    assert.match(html, /data-width="1920"/);
    assert.match(html, /data-height="1080"/);
    assert.match(html, /data-fps="30"/);
    assert.match(html, /data-duration="4"/);

    const listed = store.listProjects(root);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].projectId, "demo");
    assert.equal(listed[0].revision, created.revision);

    assert.throws(
      () => store.createProject(root, { projectId: "demo", title: "Encore" }),
      codeOf("PROJECT_EXISTS"),
      "un projet existant ne doit pas etre ecrase"
    );
    assert.throws(() => store.createProject(root, { projectId: "Bad Id", title: "x" }), codeOf("INVALID_PROJECT_ID"));
  });

  test("commitOps, verrou expectRevision, diff et atomicite d'un lot en echec", async () => {
    const store = await load("lib/store.mjs");
    const root = tempRoot();
    const created = store.createProject(root, { projectId: "demo", title: "Demo", duration: 4 });
    const v1Html = readProjectText(store, root, "demo", "index.html");
    const insertAt = v1Html.indexOf("</h1>");

    const v2 = store.commitOps(root, "demo", {
      ops: [
        { op: "write", path: "compositions/extra.css", content: ".extra{opacity:1}\n" },
        { op: "splice", path: "index.html", splices: [[insertAt, 0, " !"]] }
      ],
      expectRevision: created.revision,
      summary: "Add css and suffix"
    });
    assert.equal(v2.versionId, "v2");
    assert.equal(v2.versionNumber, 2);
    assert.ok(readProjectText(store, root, "demo", "index.html").includes("Demo !"));
    assert.ok(store.readProjectFile(root, "demo", "compositions/extra.css").content.includes(".extra"));

    // Rien n'a change : pas de nouvelle version.
    const same = store.commitOps(root, "demo", {
      ops: [{ op: "write", path: "compositions/extra.css", content: ".extra{opacity:1}\n" }],
      expectRevision: v2.revision
    });
    assert.equal(same.unchanged, true);
    assert.equal(same.versionId, "v2");

    // expectRevision perime : conflit, et aucune ecriture.
    assert.throws(
      () =>
        store.commitOps(root, "demo", {
          ops: [{ op: "write", path: "compositions/late.css", content: ".late{}\n" }],
          expectRevision: created.revision
        }),
      codeOf("REVISION_CONFLICT")
    );

    // Lot mixte dont la 2e op echoue : la 1re ne doit pas etre commitee.
    assert.throws(
      () =>
        store.commitOps(root, "demo", {
          ops: [
            { op: "write", path: "compositions/partial.css", content: ".partial{}\n" },
            { op: "delete", path: "compositions/absent.css" }
          ],
          expectRevision: v2.revision
        }),
      codeOf("FILE_NOT_FOUND")
    );
    const meta = store.loadProject(root, "demo").meta;
    assert.equal(meta.versions.length, 2, "le lot en echec ne cree aucune version");
    assert.equal(meta.versions.at(-1).versionId, "v2");
    assert.ok(
      !existsSync(join(root, ".novahiz", "studio", "demo", "files", "compositions", "partial.css")),
      "le fichier de la 1re op ne doit pas apparaitre dans files/"
    );
    assert.throws(() => store.readProjectFile(root, "demo", "compositions/partial.css"), codeOf("FILE_NOT_FOUND"));

    const diff = store.diffVersions(root, "demo", "v1");
    assert.deepEqual(diff.from, { versionId: "v1", revision: created.revision });
    assert.deepEqual(diff.to, { versionId: "v2", revision: v2.revision });
    assert.deepEqual(diff.added, ["compositions/extra.css"]);
    assert.deepEqual(diff.changed, ["index.html"]);
    assert.deepEqual(diff.removed, []);
  });

  test("restoreVersion cree une nouvelle version sans effacer l'historique", async () => {
    const store = await load("lib/store.mjs");
    const root = tempRoot();
    const created = store.createProject(root, { projectId: "demo", title: "Demo" });
    const v1Html = readProjectText(store, root, "demo", "index.html");
    const v2 = store.commitOps(root, "demo", {
      ops: [{ op: "write", path: "index.html", content: "<html><body>casse</body></html>\n" }],
      expectRevision: created.revision
    });
    assert.equal(v2.versionId, "v2");

    const restored = store.restoreVersion(root, "demo", "v1", { expectRevision: v2.revision });
    assert.equal(restored.versionId, "v3");
    assert.equal(restored.versionNumber, 3);
    assert.equal(restored.restoredFrom, "v1");
    assert.equal(restored.revision, created.revision, "la revision revient a celle de v1");
    assert.equal(readProjectText(store, root, "demo", "index.html"), v1Html);

    const versions = store.loadProject(root, "demo").meta.versions;
    assert.deepEqual(
      versions.map((version: { versionId: string }) => version.versionId),
      ["v1", "v2", "v3"]
    );
    assert.equal(readProjectText(store, root, "demo", "index.html", "v2"), "<html><body>casse</body></html>\n");
    const diff = store.diffVersions(root, "demo", "v2", "v3");
    assert.deepEqual(diff.changed, ["index.html"]);
    assert.throws(() => store.restoreVersion(root, "demo", "v9"), codeOf("VERSION_NOT_FOUND"));
  });

  test("chemins et splices sont valides avant toute ecriture", async () => {
    const store = await load("lib/store.mjs");
    for (const bad of ["../escape.txt", "a/../../escape.txt", "/abs/path.txt", "C:\\abs\\path.txt", ""]) {
      assert.throws(() => store.normalizeRelPath(bad), codeOf("INVALID_PATH"), `chemin refuse: ${bad}`);
    }
    assert.equal(store.normalizeRelPath("compositions\\main.css"), "compositions/main.css");
    assert.equal(store.normalizeRelPath("a/./b.txt"), "a/b.txt");

    const buffer = Buffer.from("é", "utf8"); // 2 octets : C3 A9
    assert.throws(() => store.applySplices(buffer, [[1, 0, "x"]]), codeOf("INVALID_OP"), "couper un caractere UTF-8");
    assert.throws(() => store.applySplices(Buffer.from("abcd"), [[2, 0, "x"], [1, 0, "y"]]), codeOf("INVALID_OP"), "offsets decroissants");
    assert.throws(() => store.applySplices(Buffer.from("abcd"), [[3, 5, ""]]), codeOf("INVALID_OP"), "hors bornes");
    assert.throws(() => store.applySplices(Buffer.from("abcd"), []), codeOf("INVALID_OP"), "aucun splice");
    assert.equal(store.applySplices(Buffer.from("abcd"), [[1, 2, "XY"]]).toString("utf8"), "aXYd");
  });

  test("importAsset valide le MIME, ne commite pas un faux PNG, et lit un binaire en base64", async () => {
    const store = await load("lib/store.mjs");
    const assets = await load("lib/assets.mjs");
    const root = tempRoot();
    const created = store.createProject(root, { projectId: "demo", title: "Demo" });

    assert.throws(
      () =>
        assets.importAsset(root, "demo", {
          path: "faux.png",
          contentBase64: Buffer.from("ceci n'est pas un png", "utf8").toString("base64"),
          expectRevision: created.revision
        }),
      codeOf("MIME_MISMATCH")
    );
    assert.equal(store.loadProject(root, "demo").meta.versions.length, 1, "un import refuse ne cree aucune version");

    const imported = assets.importAsset(root, "demo", {
      path: "dot.png",
      contentBase64: PNG_1X1_BASE64,
      expectRevision: created.revision
    });
    assert.equal(imported.path, "assets/dot.png");
    assert.equal(imported.versionId, "v2");
    const read = store.readProjectFile(root, "demo", "assets/dot.png");
    assert.equal(read.encoding, "base64");
    assert.equal(read.content, PNG_1X1_BASE64);
    const listed = assets.listAssets(root, "demo");
    assert.ok(listed.some((item: { path: string }) => item.path === "assets/dot.png"));
  });
});

describe("novahiz-studio: file de jobs", () => {
  test("un seul job actif par projet, log et resultat conserves", async () => {
    const store = await load("lib/store.mjs");
    const jobs = await load("lib/jobs.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "demo", title: "Demo" });

    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = jobs.startJob(root, "demo", {
      kind: "test",
      execute: async (ctx: any) => {
        ctx.log("hello\n");
        ctx.setProgress({ percent: 50 });
        await gate;
        return { ok: true };
      }
    });
    assert.equal(started.state, "queued");
    assert.throws(
      () => jobs.startJob(root, "demo", { kind: "test", execute: async () => ({}) }),
      codeOf("JOB_IN_PROGRESS"),
      "un second job ne doit pas demarrer tant que le premier vit"
    );

    await waitFor(() => jobs.readJob(root, "demo", started.jobId).state === "running", "job running");
    assert.equal(jobs.activeJob(root, "demo")?.jobId, started.jobId);
    release();
    await waitFor(() => jobs.readJob(root, "demo", started.jobId).state === "completed", "job completed");

    const done = jobs.readJob(root, "demo", started.jobId);
    assert.deepEqual(done.output, { ok: true });
    assert.equal(done.error, null);
    assert.ok(done.endedAt);
    assert.equal(jobs.readLog(root, "demo", started.jobId), "hello\n");
    assert.equal(jobs.activeJob(root, "demo"), null);
  });

  test("annuler un job n'est jamais ecrase par sa cloture tardive", async () => {
    const store = await load("lib/store.mjs");
    const jobs = await load("lib/jobs.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "demo", title: "Demo" });

    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = jobs.startJob(root, "demo", {
      kind: "test",
      execute: async () => {
        await gate;
        return { late: true };
      }
    });
    await waitFor(() => jobs.readJob(root, "demo", started.jobId).state === "running", "job running");

    const cancelled = jobs.cancelJob(root, "demo", started.jobId);
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.state, "cancelled");
    release();
    await sleep(60);

    const final = jobs.readJob(root, "demo", started.jobId);
    assert.equal(final.state, "cancelled", "la cloture du job ne doit pas ecraser l'annulation");
    assert.equal(final.error.code, "CANCELLED");
    assert.equal(final.output, null);
    assert.equal(jobs.activeJob(root, "demo"), null);
    assert.equal(jobs.cancelJob(root, "demo", started.jobId).cancelled, false, "annuler un job terminal est un no-op");
    assert.match(jobs.readLog(root, "demo", started.jobId), /\[cancelled\]/);
  });

  test("un job orphelin (process serveur disparu) est reconcilie en failed/JOB_LOST", async () => {
    const store = await load("lib/store.mjs");
    const jobs = await load("lib/jobs.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "demo", title: "Demo" });

    const orphanId = "job_abcdef123456";
    jobs.writeJob(root, "demo", {
      jobId: orphanId,
      kind: "render",
      projectId: "demo",
      payload: {},
      state: "running",
      createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(),
      endedAt: null,
      versionId: null,
      revision: null,
      progress: null,
      output: null,
      error: null,
      pid: 999999
    });
    const read = jobs.readJob(root, "demo", orphanId);
    assert.equal(read.state, "failed");
    assert.equal(read.error.code, "JOB_LOST");
    assert.equal(jobs.activeJob(root, "demo"), null);
    assert.throws(() => jobs.readJob(root, "demo", "job_000000000000"), codeOf("JOB_NOT_FOUND"));
    assert.throws(() => jobs.readJob(root, "demo", "../../x"), codeOf("INVALID_JOB_ID"));
  });
});

describe("novahiz-studio: verification et catalogue", () => {
  test("expectedFromComposition lit data-* sur la racine, sinon null", async () => {
    const store = await load("lib/store.mjs");
    const verify = await load("lib/verify.mjs");
    const root = tempRoot();
    const created = store.createProject(root, { projectId: "portrait", title: "Portrait", ratio: "9:16", fps: 25, duration: 8 });
    assert.deepEqual(verify.expectedFromComposition(root, "portrait"), { width: 1080, height: 1920, fps: 25, duration: 8 });

    store.commitOps(root, "portrait", {
      ops: [{ op: "write", path: "index.html", content: '<div data-composition-id="main"></div>\n' }],
      expectRevision: created.revision
    });
    assert.deepEqual(verify.expectedFromComposition(root, "portrait"), {
      width: null,
      height: null,
      fps: null,
      duration: null
    });
    assert.deepEqual(verify.expectedFromComposition(root, "inconnu"), {
      width: null,
      height: null,
      fps: null,
      duration: null
    });
  });

  test("le catalogue porte les 287 guides importes, filtrables et lisibles", async () => {
    const templates = await load("lib/templates.mjs");
    const catalog = templates.loadCatalog();
    assert.equal(catalog.count, 287);
    assert.equal(catalog.entries.length, 287);

    const all = templates.listTemplates({ limit: 5 });
    assert.equal(all.total, 287);
    assert.equal(all.entries.length, 5);
    for (const entry of all.entries) {
      assert.match(entry.id, /^motion-[a-f0-9-]{36}$/);
      assert.ok(typeof entry.title === "string" && entry.title.length > 0);
    }

    const filtered = templates.listTemplates({ query: "launch", limit: 50 });
    assert.ok(filtered.matched >= 1 && filtered.matched <= 287);
    assert.ok(filtered.matched < 287, "le filtre doit restreindre le catalogue");

    const guide = templates.getTemplate({ id: all.entries[0].id });
    assert.ok(guide.guide.motion.length > 0, "motion.md doit etre lu");
    assert.ok(guide.guide.template.length > 0, "TEMPLATE.md doit etre lu");
    assert.ok(guide.guide.motion.length <= 60_000);
    assert.throws(() => templates.getTemplate({ id: "../../etc/passwd" }), codeOf("INVALID_TEMPLATE_ID"));
    assert.throws(() => templates.getTemplate({ id: "motion-00000000-0000-0000-0000-000000000000" }), codeOf("TEMPLATE_NOT_FOUND"));
  });

  test("les outils media se resolvent hors du PATH du harnais", async () => {
    const media = await load("lib/media.mjs");
    const root = tempRoot();
    const exe = process.platform === "win32" ? ".exe" : "";
    const fakeFfmpeg = join(root, `ffmpeg${exe}`);
    const fakeFfprobe = join(root, `ffprobe${exe}`);
    writeFileSync(fakeFfmpeg, "");
    writeFileSync(fakeFfprobe, "");
    const saved = {
      PATH: process.env.PATH,
      HYPERFRAMES_FFMPEG_PATH: process.env.HYPERFRAMES_FFMPEG_PATH,
      HYPERFRAMES_FFPROBE_PATH: process.env.HYPERFRAMES_FFPROBE_PATH
    };
    try {
      // The explicit override wins over any PATH entry.
      process.env.HYPERFRAMES_FFMPEG_PATH = fakeFfmpeg;
      process.env.PATH = "";
      assert.deepEqual(media.resolveMediaTool("ffmpeg"), { path: fakeFfmpeg, source: "env" });

      // Without an override, a binary on PATH is found.
      delete process.env.HYPERFRAMES_FFMPEG_PATH;
      process.env.PATH = root;
      assert.deepEqual(media.resolveMediaTool("ffmpeg"), { path: fakeFfmpeg, source: "path" });

      // A stale override is reported as none, never as the stale path.
      process.env.HYPERFRAMES_FFMPEG_PATH = join(root, "absent-ffmpeg");
      assert.deepEqual(media.resolveMediaTool("ffmpeg"), { path: null, source: "none" });

      // The child environment carries both resolved variables and keeps the rest.
      process.env.HYPERFRAMES_FFMPEG_PATH = fakeFfmpeg;
      process.env.HYPERFRAMES_FFPROBE_PATH = fakeFfprobe;
      const { env, tools } = media.withMediaEnv({ PATH: "", GARDE: "1" });
      assert.equal(env.HYPERFRAMES_FFMPEG_PATH, fakeFfmpeg);
      assert.equal(env.HYPERFRAMES_FFPROBE_PATH, fakeFfprobe);
      assert.equal(env.GARDE, "1");
      assert.equal(tools.ffprobe.source, "env");
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test("surface MCP : 23 outils declares, 23 branches, et --call repond en JSON-RPC", async () => {
    const declared = [...serverSource.matchAll(/name:\s*"(novahiz_studio_[a-z_]+)"/g)].map((match) => match[1]);
    const handled = [...serverSource.matchAll(/case\s+"(novahiz_studio_[a-z_]+)":/g)].map((match) => match[1]);
    assert.equal(declared.length, 23, `outils declares: ${declared.join(", ")}`);
    assert.equal(new Set(declared).size, 23, "aucun doublon de nom d'outil");
    assert.deepEqual([...handled].sort(), [...declared].sort(), "chaque outil declare a exactement un branchement");

    const run = spawnSync(
      process.execPath,
      [join(studioDir, "index.mjs"), "--call", "novahiz_studio_template_list"],
      { input: JSON.stringify({ query: "launch", limit: 2 }), encoding: "utf8", timeout: 30_000 }
    );
    assert.equal(run.status, 0, run.stderr);
    const response = JSON.parse(run.stdout.trim().split(/\r?\n/).at(-1) ?? "{}");
    assert.equal(response.id, 1);
    assert.equal(response.result.isError, false);
    const payload = JSON.parse(response.result.content[0].text);
    assert.equal(payload.total, 287);
    assert.equal(payload.entries.length, 2);

    const unknown = spawnSync(process.execPath, [join(studioDir, "index.mjs"), "--call", "novahiz_studio_nope"], {
      input: "{}",
      encoding: "utf8",
      timeout: 30_000
    });
    assert.notEqual(unknown.status, 0, "un outil inconnu doit sortir en erreur");
  });
});

describe("novahiz-studio: brief de production complet et adaptatif", () => {
  test("demarre en production complete avec toutes les questions et leur justification", async () => {
    const store = await load("lib/store.mjs");
    const { startBrief, QUESTIONS, FOLLOW_UPS } = await load("lib/brief.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "brief1", title: "Brief", ratio: "16:9", fps: 30, duration: 6 });
    const brief = startBrief(root, "brief1");
    assert.equal(brief.level, "production-complete");
    assert.ok(QUESTIONS.length >= 25, `production complete: ${QUESTIONS.length} questions`);
    assert.ok(FOLLOW_UPS.length >= 8, `relances: ${FOLLOW_UPS.length}`);
    for (const q of QUESTIONS) {
      assert.ok(q.prompt.length > 20 && q.why.length > 15, `${q.id} est pointe et justifie`);
    }
    assert.equal(brief.missingRequired.length, QUESTIONS.filter((q: any) => q.required).length);
  });

  test("les reponses vagues declenchent des relances pointues et le brief d'une page", async () => {
    const store = await load("lib/store.mjs");
    const { startBrief, answerBrief, QUESTIONS, briefStatus, renderBriefMarkdown } = await load("lib/brief.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "brief2", title: "Brief", ratio: "16:9", fps: 30, duration: 6 });
    startBrief(root, "brief2");

    const vague = answerBrief(root, "brief2", "tone", "moderne et pop");
    assert.ok(vague.pendingFollowUps.includes("vague_to_reference"), "adjectif vague -> demande de reference");
    const multi = answerBrief(root, "brief2", "single_objective", "augmenter les ventes et recruter");
    assert.ok(multi.pendingFollowUps.includes("multiple_objectives"), "objectifs multiples -> arbitrage unique");
    const refs = answerBrief(root, "brief2", "references", "https://example.com/ref.mp4");
    assert.ok(refs.pendingFollowUps.includes("reference_workflow"), "reference -> analyse VIDEO.md");
    answerBrief(root, "brief2", "reference_workflow", "oui, analyser la reference");
    const src = answerBrief(root, "brief2", "reference_source", "fichier local, droits verifies");
    assert.ok(src.answers.reference_source.includes("droits"));

    const invalid = (() => {
      try {
        answerBrief(root, "brief2", "viewing_context", "sur une lune");
        return false;
      } catch {
        return true;
      }
    })();
    assert.equal(invalid, true, "une option invalide est refusee");

    // Answer all remaining required questions, including triggered follow-ups.
    for (const q of QUESTIONS) {
      const status = briefStatus(startBrief(root, "brief2"));
      if (!status.missingRequired.includes(q.id)) continue;
      answerBrief(root, "brief2", q.id, q.type === "single" ? q.options[0] : `reponse precise pour ${q.id}`);
    }
    for (const id of briefStatus(startBrief(root, "brief2")).pendingFollowUps) {
      answerBrief(root, "brief2", id, `precision pour ${id}`);
    }
    const final = briefStatus(startBrief(root, "brief2"));
    assert.equal(final.ready, true, `reste: ${[...final.missingRequired, ...final.pendingFollowUps].join(", ")}`);
    const md = renderBriefMarkdown(startBrief(root, "brief2"));
    assert.match(md, /Brief creatif/);
    assert.match(md, /Signature client/);
    assert.match(md, /reponse precise pour one_sentence/);
  });

  test("le serveur expose les 3 outils de brief", () => {
    assert.match(serverSource, /name: "novahiz_studio_brief_start"/);
    assert.match(serverSource, /name: "novahiz_studio_brief_answer"/);
    assert.match(serverSource, /name: "novahiz_studio_brief_get"/);
  });
});

describe("novahiz-studio: reference video et style proprietaire", () => {
  test("extrait entre 20 et 30 captures horodatees et ecrit VIDEO.md sur une vraie video", async (t) => {
    const probe = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
    if (probe.error || probe.status !== 0) {
      t.skip("ffmpeg absent de cette machine");
      return;
    }
    const store = await load("lib/store.mjs");
    const { extractReferenceFrames } = await load("lib/reference.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "ref1", title: "Ref", ratio: "16:9", fps: 30, duration: 6 });
    const source = join(root, "sample.mp4");
    const make = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=duration=12:size=160x90:rate=10", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", source], { encoding: "utf8", timeout: 60000 });
    assert.equal(make.status, 0, make.stderr);

    const report = extractReferenceFrames(root, "ref1", { sourcePath: source, refId: "sample" });
    assert.ok(report.frameCount >= 20 && report.frameCount <= 30, `frameCount=${report.frameCount}`);
    assert.equal(report.frameCount, report.frames.length);
    assert.equal(existsSync(report.videoMdPath), true);
    const md = readFileSync(report.videoMdPath, "utf8");
    assert.match(md, /## Captures horodatees/);
    assert.match(md, /### Implementation technique/);
    assert.match(md, /observe.*infer/s);
    assert.ok(existsSync(report.frames[0].path));
    assert.equal(existsSync(join(root, ".novahiz", "studio", "ref1", "files", "references", "sample", "VIDEO.md")), false, "hors arbre de composition");
  });

  test("refuse une URL tant que les droits ne sont pas confirmes", async () => {
    const store = await load("lib/store.mjs");
    const { extractReferenceFrames } = await load("lib/reference.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "ref2", title: "Ref" });
    assert.throws(
      () => extractReferenceFrames(root, "ref2", { sourceUrl: "https://example.com/v.mp4" }),
      /RIGHTS_NOT_CONFIRMED/
    );
  });

  test("cree un skill de style proprietaire dans le projet", async () => {
    const store = await load("lib/store.mjs");
    const { saveStyleSkill } = await load("lib/reference.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "ref3", title: "Ref" });
    const saved = saveStyleSkill(root, "ref3", {
      styleName: "Charcoal Editorial",
      palette: ["charcoal #18181b", "warm paper #f4f0e8", "signal amber #e0a458"],
      typography: "grotesque + serif",
      camera: "mouvement continu lent",
      motion: "ease-out decelere",
      sound: "voix possee, effets discrets",
      mustHaves: ["logo en fin de plan"],
      mustAvoids: ["degrade violet", "stock photos"]
    });
    assert.equal(saved.styleName, "charcoal-editorial");
    const text = readFileSync(saved.skillPath, "utf8");
    assert.match(text, /^name: novahiz-style-charcoal-editorial/m);
    assert.match(text, /Aucun plan, aucune musique, aucun texte tiers/);
    assert.match(text, /degrade violet/);
  });

  test("le sous-agent creative-director existe et est convertible", () => {
    const agent = readFileSync(join(here, "..", "adapters", "opencode", "agent", "creative-director.md"), "utf8");
    assert.match(agent, /description: Novahiz Creative Director/);
    assert.match(agent, /20 to 30 extracted frames/);
    const converted = claudeCodeAgentMarkdown(agent, "creative-director");
    assert.ok(converted);
    assert.match(converted, /^name: creative-director/m);
    assert.match(converted, /^subagent: true$/m);
  });
});

describe("novahiz-studio: preflight avant rendu", () => {
  test("un projet sain passe, un desaccord de metadonnees bloque, un asset absent bloque", async () => {
    const store = await load("lib/store.mjs");
    const { studioPreflight } = await load("lib/preflight.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "demo", title: "Demo", ratio: "16:9", fps: 30, duration: 4 });

    const clean = studioPreflight(root, "demo");
    assert.equal(clean.ok, true, JSON.stringify(clean.errors));
    assert.ok(clean.checks.some((c: any) => c.id === "fps-match" && c.status === "ok"));
    assert.ok(clean.checks.some((c: any) => c.id === "root-attributes" && c.status === "ok"));

    // Break root fps and reference a missing asset in one atomic commit.
    const html = readProjectText(store, root, "demo", "index.html", null);
    const revision = store.loadProject(root, "demo").meta.revision;
    store.commitOps(root, "demo", {
      expectRevision: revision,
      summary: "introduce drift",
      ops: [
        { op: "write", path: "index.html", content: html.replace('data-fps="30"', 'data-fps="24"').replace("</head>", '<img src="assets/absent.png"></head>') }
      ]
    });
    const broken = studioPreflight(root, "demo");
    assert.equal(broken.ok, false);
    assert.ok(broken.errors.some((e: any) => e.id === "fps-match"));
    assert.ok(broken.errors.some((e: any) => e.id === "assets"));
  });

  test("une composition 3D signale la doctrine novahiz-threejs", async () => {
    const store = await load("lib/store.mjs");
    const { studioPreflight } = await load("lib/preflight.mjs");
    const root = tempRoot();
    store.createProject(root, { projectId: "demo3d", title: "3D", ratio: "16:9", fps: 30, duration: 4 });
    const js = readProjectText(store, root, "demo3d", "compositions/main.js", null);
    const revision = store.loadProject(root, "demo3d").meta.revision;
    store.commitOps(root, "demo3d", {
      expectRevision: revision,
      summary: "add three scene",
      ops: [{ op: "write", path: "compositions/main.js", content: `${js}\nimport * as THREE from "three";` }]
    });
    const report = studioPreflight(root, "demo3d", { detectedVersion: "0.188.0", upToDate: false });
    assert.equal(report.ok, true, "3D doctrine is a warning, not a render blocker");
    assert.ok(report.warnings.some((w: any) => w.id === "threejs-doctrine"));
    assert.ok(report.warnings.some((w: any) => w.id === "threejs-version" && w.detail.includes("0.188.0")));
  });

  test("render_start expose preflight et l'outil est declare dans le serveur", () => {
    assert.match(serverSource, /name: "novahiz_studio_preflight"/);
    assert.match(serverSource, /throw new StudioError\(\s*"PREFLIGHT_FAILED"/);
  });
});

function readProjectText(store: any, root: string, projectId: string, path: string, versionId: string | null = null): string {
  const read = store.readProjectFile(root, projectId, path, versionId);
  assert.equal(read.encoding, "utf8");
  return read.content;
}
