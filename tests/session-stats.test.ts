// P17 — statistiques d'une session, lues dans le ledger.
//
// Incident : après une longue session, `novahiz report` mélangeait toutes les
// sessions enregistrées. Les faits propres à une session (appels, blocages,
// skills manquantes, skills chargées, tâches, preuves, claims) étaient en base
// et aucun n'était lisible.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openDb } from "../src/db.ts";
import { sessionStats } from "../src/session-stats.ts";

function seed() {
  const dir = mkdtempSync(join(tmpdir(), "novahiz-stats-"));
  const db = openDb(join(dir, "ledger.sqlite"));
  const stamp = "2026-12-10T10:00:00.000Z";
  db.prepare("INSERT INTO sessions (id, updated_at) VALUES (?, ?)").run("ses_stats", stamp);
  const log = db.prepare(
    "INSERT INTO enforcement_log (session_id, tool, file_path, file_class, decision, missing, matched_rules, logged_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  );
  log.run("ses_stats", "edit", "src/a.ts", "code", "block", '["novahiz-implement","novahiz-converge"]', "[]", "2026-12-10T10:01:00.000Z");
  log.run("ses_stats", "edit", "src/a.ts", "code", "allow", "[]", "[]", "2026-12-10T10:02:00.000Z");
  log.run("ses_stats", "bash", "", "other", "block", '["novahiz-implement"]', "[]", "2026-12-10T10:03:00.000Z");
  // Une autre session ne doit pas compter.
  log.run("ses_autre", "edit", "src/b.ts", "code", "block", '["novahiz-other"]', "[]", "2026-12-10T10:04:00.000Z");

  const invoke = db.prepare("INSERT INTO skill_invocations (session_id, skill, invoked_at) VALUES (?, ?, ?)");
  invoke.run("ses_stats", "novahiz-gate", stamp);
  invoke.run("ses_stats", "novahiz-plan", stamp);

  db.prepare(
    "INSERT INTO tasks (id, title, status, session_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run("tsk_1", "Tâche en cours", "active", "ses_stats", stamp, stamp);
  const todo = db.prepare(
    "INSERT INTO todos (id, task_id, label, status, updated_at) VALUES (?, ?, ?, ?, ?)"
  );
  todo.run("td_1", "tsk_1", "faite", "done", stamp);
  todo.run("td_2", "tsk_1", "ouverte", "pending", stamp);

  const evidence = db.prepare(
    "INSERT INTO evidence (id, session_id, project_root, name, command, exit_code, ok, output_tail, hash, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  evidence.run("ev_1", "ses_stats", ".", "tests", "npm test", 0, 1, "", "h1", 10, stamp);
  evidence.run("ev_2", "ses_stats", ".", "typecheck", "tsc", 1, 0, "err", "h2", 20, stamp);

  db.prepare(
    "INSERT INTO file_claims (path_key, path, session_id, claimed_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  ).run("src/a.ts", "src/a.ts", "ses_stats", stamp, "2099-01-01T00:00:00.000Z");
  return { dir, db };
}

describe("P17: session stats", () => {
  test("agrège une session et ignore les autres", () => {
    const { dir, db } = seed();
    try {
      const stats = sessionStats(db, "ses_stats");
      assert.equal(stats.found, true);
      assert.equal(stats.gateCalls, 3);
      assert.equal(stats.allowed, 1);
      assert.equal(stats.blocked, 2);
      assert.deepEqual(stats.byTool, [
        { tool: "edit", n: 2 },
        { tool: "bash", n: 1 }
      ]);
      assert.deepEqual(stats.topMissing, [
        { skill: "novahiz-implement", n: 2 },
        { skill: "novahiz-converge", n: 1 }
      ]);
      assert.deepEqual(stats.skillsLoaded, ["novahiz-gate", "novahiz-plan"]);
      assert.equal(stats.tasks.length, 1);
      assert.deepEqual(
        { done: stats.tasks[0].done, open: stats.tasks[0].open, status: stats.tasks[0].status },
        { done: 1, open: 1, status: "active" }
      );
      assert.equal(stats.evidence, 2);
      assert.equal(stats.evidenceFailed, 1);
      assert.equal(stats.claims, 1);
      assert.equal(stats.firstAt, "2026-12-10T10:01:00.000Z");
      assert.equal(stats.lastAt, "2026-12-10T10:03:00.000Z");
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("une session inconnue est déclarée absente, pas vide par erreur", () => {
    const { dir, db } = seed();
    try {
      const stats = sessionStats(db, "ses_inconnue");
      assert.equal(stats.found, false);
      assert.equal(stats.gateCalls, 0);
      assert.deepEqual(stats.topMissing, []);
      assert.equal(stats.firstAt, null);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
