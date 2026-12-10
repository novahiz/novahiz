// P2 — un seul identifiant de session, résolu de la même façon partout.
//
// Incident : `novahiz_skills_commit` a accepté un commit sous la session
// littérale "default" alors que le gate cherchait `ses_dacfba…`. Le commit
// était valide mais invisible, donc toutes les exigences restaient en place.
// Ces tests verrouillent l'ordre de résolution et l'alignement outils / gate.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openDb } from "../src/db.ts";
import { fingerprintOf, readCommit, writeCommit } from "../src/skill-commit.ts";
import { recordProjectSession } from "../src/sessions.ts";
import { resolveSessionId } from "../src/session-resolve.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CORE = join(repoRoot, "mcp", "novahiz-tools", "index.mjs");
const GATE = join(repoRoot, "mcp", "novahiz-gate", "index.mjs");

type Json = Record<string, any>;

const init = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18" },
});

function callMcp(
  server: string,
  tool: string,
  input: Json,
  env: Record<string, string>,
): Json {
  const line = JSON.stringify({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: tool, arguments: input },
  });
  const childEnv: Record<string, string> = {
    ...(process.env as Record<string, string>),
    ...env,
  };
  delete childEnv.NOVAHIZ_GATE;
  delete childEnv.OPENCODE_SESSION_ID;
  Object.assign(childEnv, env);
  const run = spawnSync(process.execPath, [server], {
    cwd: repoRoot,
    encoding: "utf8",
    input: `${init}\n${line}\n`,
    env: childEnv,
    timeout: 60_000,
  });
  assert.equal(run.status, 0, run.stderr);
  const responses = run.stdout
    .trim()
    .split("\n")
    .map((entry) => JSON.parse(entry) as Json);
  const last = responses[responses.length - 1];
  const text = ((last.result as Json).content as { text: string }[])[0].text;
  return JSON.parse(text) as Json;
}

function withDb<T>(fn: (db: ReturnType<typeof openDb>, dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-p2-"));
  const db = openDb(join(dir, "novahiz.sqlite"));
  try {
    return fn(db, dir);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("P2: resolution de session unique", () => {
  test("un identifiant explicite gagne sur l'environnement et sur le projet", () => {
    withDb((db, dir) => {
      recordProjectSession(db, dir, "ses_from_project");
      const resolved = resolveSessionId("ses_explicit", {
        db,
        projectRoot: dir,
        env: { OPENCODE_SESSION_ID: "ses_from_env" } as NodeJS.ProcessEnv,
      });
      assert.deepEqual(resolved, {
        session: "ses_explicit",
        source: "argument",
      });
    });
  });

  test("OPENCODE_SESSION_ID est utilise quand aucun argument n'est fourni", () => {
    withDb((db, dir) => {
      recordProjectSession(db, dir, "ses_from_project");
      const resolved = resolveSessionId(undefined, {
        db,
        projectRoot: dir,
        env: { OPENCODE_SESSION_ID: "ses_from_env" } as NodeJS.ProcessEnv,
      });
      assert.deepEqual(resolved, { session: "ses_from_env", source: "env" });
    });
  });

  test("la session projet est reprise quand ni argument ni environnement n'existent", () => {
    withDb((db, dir) => {
      recordProjectSession(db, dir, "ses_from_project");
      const resolved = resolveSessionId(undefined, {
        db,
        projectRoot: dir,
        env: {} as NodeJS.ProcessEnv,
      });
      assert.deepEqual(resolved, {
        session: "ses_from_project",
        source: "default-for-project",
      });
    });
  });

  test("deux sessions vivantes sur le projet ne sont pas devinees", () => {
    withDb((db, dir) => {
      recordProjectSession(db, dir, "ses_one");
      recordProjectSession(db, dir, "ses_two");
      const resolved = resolveSessionId(undefined, {
        db,
        projectRoot: dir,
        env: {} as NodeJS.ProcessEnv,
      });
      assert.deepEqual(resolved, { session: "default", source: "default" });
    });
  });

  test("un commit ecrit avec la session resolue est relu avec la meme session", () => {
    withDb((db, dir) => {
      const home = join(dir, "home");
      const fingerprint = fingerprintOf("implémenter un bouton de connexion");
      recordProjectSession(db, dir, "ses_roundtrip");
      const writer = resolveSessionId(undefined, {
        db,
        projectRoot: dir,
        env: {} as NodeJS.ProcessEnv,
      });
      writeCommit(home, {
        session: writer.session,
        fingerprint,
        selected: ["novahiz-react"],
        dropped: [
          { skill: "novahiz-plan", reason: "étape sans rapport avec ce test" },
        ],
      });
      // Le gate résout séparément, puis lit le store : même identifiant, donc
      // le commit est visible. C'est exactement ce qui échouait avant P2.
      const reader = resolveSessionId(undefined, {
        db,
        projectRoot: dir,
        env: {} as NodeJS.ProcessEnv,
      });
      const entry = readCommit(home, reader.session, fingerprint);
      assert.ok(
        entry,
        "le commit doit etre visible pour la session resolue par le gate",
      );
      assert.equal(entry?.session, "ses_roundtrip");
    });
  });

  test("bout en bout MCP : commit sans session explicite puis verdict, meme identifiant", () => {
    const home = mkdtempSync(join(tmpdir(), "novahiz-p2-home-"));
    const env = { OPENCODE_SESSION_ID: "ses_p2_env", NOVAHIZ_HOME: home };
    try {
      const prompt =
        "prompt réécrit P2 pour verifier l'alignement des sessions";
      const status = callMcp(
        CORE,
        "novahiz_skills_status",
        { prompt, category: "general", home },
        env,
      );
      const fingerprint = String(status.fingerprint);
      assert.match(fingerprint, /^[0-9a-f]{20}$/);

      const commit = callMcp(
        CORE,
        "novahiz_skills_commit",
        {
          fingerprint,
          home,
          selected: ["novahiz-react"],
          dropped: [
            "novahiz-plan",
            "novahiz-clarify",
            "novahiz-implement",
            "novahiz-converge",
          ].map((skill) => ({
            skill,
            reason: "étape sans rapport avec ce test",
          })),
          categories: ["general"],
        },
        env,
      );
      assert.equal(commit.ok, true, JSON.stringify(commit));
      assert.equal(commit.session, "ses_p2_env");
      assert.equal(commit.sessionSource, "env");

      const verdict = callMcp(
        GATE,
        "novahiz_gate",
        {
          file: "src/App.tsx",
          tool: "edit",
          content: "x".repeat(600),
          categories: ["general"],
          prompt,
        },
        env,
      );
      assert.equal(
        verdict.session,
        "ses_p2_env",
        `session du gate: ${JSON.stringify(verdict.session)}`,
      );
      assert.equal(verdict.sessionSource, "env");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
