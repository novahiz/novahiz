/**
 * What actually happened in one session, read from the ledger.
 *
 * Incident (P17): after a long session the only way to know what the gate had
 * decided was to run `novahiz report`, which mixes every session ever recorded.
 * The per-session facts (calls, blocks, skills that kept missing, skills loaded,
 * roadmap progress, tasks, evidence, claims) were all in the database and none
 * of them was legible.
 *
 * Read-only: the function only runs SELECTs.
 */
import type { DatabaseSync } from "./db.ts";

export type SessionStats = {
  session: string;
  found: boolean;
  gateCalls: number;
  allowed: number;
  blocked: number;
  byTool: Array<{ tool: string; n: number }>;
  topMissing: Array<{ skill: string; n: number }>;
  skillsLoaded: string[];
  roadmapDone: number;
  tasks: Array<{ id: string; title: string; status: string; done: number; open: number }>;
  evidence: number;
  evidenceFailed: number;
  claims: number;
  firstAt: string | null;
  lastAt: string | null;
};

export function sessionStats(db: DatabaseSync, session: string): SessionStats {
  const count = (sql: string, ...params: Array<string | number | null>): number => {
    const row = db.prepare(sql).get(...params) as { n?: number } | undefined;
    return Number(row?.n ?? 0);
  };

  const gateCalls = count("SELECT COUNT(*) AS n FROM enforcement_log WHERE session_id = ?", session);
  const allowed = count(
    "SELECT COUNT(*) AS n FROM enforcement_log WHERE session_id = ? AND decision = 'allow'",
    session
  );
  const blocked = count(
    "SELECT COUNT(*) AS n FROM enforcement_log WHERE session_id = ? AND decision = 'block'",
    session
  );
  const byTool = db
    .prepare(
      "SELECT tool, COUNT(*) AS n FROM enforcement_log WHERE session_id = ? GROUP BY tool ORDER BY n DESC, tool"
    )
    .all(session) as Array<{ tool: string; n: number }>;

  const missingRows = db
    .prepare("SELECT missing FROM enforcement_log WHERE session_id = ?")
    .all(session) as Array<{ missing: string }>;
  const missingCounts = new Map<string, number>();
  for (const row of missingRows) {
    let list: unknown = [];
    try {
      list = JSON.parse(row.missing);
    } catch {
      list = [];
    }
    if (!Array.isArray(list)) continue;
    for (const skill of list) {
      if (typeof skill !== "string") continue;
      missingCounts.set(skill, (missingCounts.get(skill) ?? 0) + 1);
    }
  }
  const topMissing = [...missingCounts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 10)
    .map(([skill, n]) => ({ skill, n }));

  const skillsLoaded = (
    db
      .prepare("SELECT skill FROM skill_invocations WHERE session_id = ? ORDER BY invoked_at, skill")
      .all(session) as Array<{ skill: string }>
  ).map((row) => row.skill);

  const roadmapDone = count("SELECT COUNT(*) AS n FROM roadmap_progress WHERE session_id = ?", session);

  const tasks = (
    db
      .prepare(
        `SELECT t.id AS id, t.title AS title, t.status AS status,
                SUM(CASE WHEN td.status = 'done' THEN 1 ELSE 0 END) AS done,
                SUM(CASE WHEN td.status <> 'done' THEN 1 ELSE 0 END) AS open
           FROM tasks t LEFT JOIN todos td ON td.task_id = t.id
          WHERE t.session_id = ?
          GROUP BY t.id
          ORDER BY t.updated_at DESC`
      )
      .all(session) as Array<{ id: string; title: string; status: string; done: number | null; open: number | null }>
  ).map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
    done: Number(row.done ?? 0),
    open: Number(row.open ?? 0)
  }));

  const evidence = count("SELECT COUNT(*) AS n FROM evidence WHERE session_id = ?", session);
  const evidenceFailed = count("SELECT COUNT(*) AS n FROM evidence WHERE session_id = ? AND ok = 0", session);
  const claims = count("SELECT COUNT(*) AS n FROM file_claims WHERE session_id = ?", session);

  const span = db
    .prepare("SELECT MIN(logged_at) AS first, MAX(logged_at) AS last FROM enforcement_log WHERE session_id = ?")
    .get(session) as { first: string | null; last: string | null } | undefined;

  return {
    session,
    found: gateCalls > 0 || skillsLoaded.length > 0 || tasks.length > 0 || evidence > 0,
    gateCalls,
    allowed,
    blocked,
    byTool: byTool.map((row) => ({ tool: String(row.tool), n: Number(row.n) })),
    topMissing,
    skillsLoaded,
    roadmapDone,
    tasks,
    evidence,
    evidenceFailed,
    claims,
    firstAt: span?.first ?? null,
    lastAt: span?.last ?? null
  };
}
