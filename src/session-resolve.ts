/**
 * One session identifier, resolved the same way everywhere.
 *
 * Incident (P2): `novahiz_skills_commit` accepted a commit under the literal
 * session "default" while the gate expected `ses_dacfba…`. The commit was
 * valid but invisible to the gate, so every requirement stayed in place. A
 * second commit with the real id worked. Two components, two defaults.
 *
 * Resolution order, identical for the tools, the MCP gate and the CLI gate:
 *   1. an explicit `session` argument;
 *   2. `OPENCODE_SESSION_ID`;
 *   3. the session the gate observed most recently for this project
 *      (`project_sessions`, unique within the live window);
 *   4. the literal "default".
 *
 * The resolver never guesses between two live sessions: `defaultSessionForProject`
 * returns null when it cannot attribute, and step 4 applies.
 */

import type { DatabaseSync } from "./db.ts";
import { defaultSessionForProject } from "./sessions.ts";

export type SessionSource =
  "argument" | "env" | "default-for-project" | "default";

export type ResolvedSession = { session: string; source: SessionSource };

export function resolveSessionId(
  explicit?: unknown,
  options?: {
    db?: DatabaseSync | null;
    projectRoot?: string;
    env?: NodeJS.ProcessEnv;
  },
): ResolvedSession {
  const argument = typeof explicit === "string" ? explicit.trim() : "";
  if (argument.length > 0) return { session: argument, source: "argument" };

  const environment = options?.env ?? process.env;
  const fromEnv = (environment.OPENCODE_SESSION_ID ?? "").trim();
  if (fromEnv.length > 0) return { session: fromEnv, source: "env" };

  if (options?.db) {
    try {
      const resolved = defaultSessionForProject(options.db, {
        projectRoot: options.projectRoot ?? process.cwd(),
      });
      if (resolved.session)
        return { session: resolved.session, source: "default-for-project" };
    } catch {
      // A ledger that cannot be read is not a reason to invent an id.
    }
  }

  return { session: "default", source: "default" };
}
