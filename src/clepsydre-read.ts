// Lecture seule de l'état clepsydre pour `novahiz doctor`.
//
//Historique : doctor.ts importait `mcp/clepsydre/src/store.ts`, ce qui sortait
//du `rootDir: src` de tsconfig.build.json et cassait `npm run prepare`
//(TS6059). Le build n'était donc plus régénéré depuis novembre. Ce module
//reproduit uniquement les deux helpers read-only dont doctor a besoin ; le
//serveur clepsydre garde son store complet et ses verrous d'écriture.
//
// Si la logique de lecture de tasks.json change côté clepsydre, ce fichier
//doit suivre : un test de parité est disponible dans tests/clepsydre-store-concurrency.test.ts.

import { existsSync, readFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface ClepsydreTask {
  id: string;
  name: string;
  enabled: boolean;
  lastStatus: "completed" | "failed" | "skipped" | null;
  [key: string]: unknown;
}

export function homeDir(): string {
  const override = process.env.CLEPSYDRE_HOME;
  if (override !== undefined && override.trim().length > 0) return override.trim();
  return join(homedir(), ".novahiz", "clepsydre");
}

export function tasksPath(dir = homeDir()): string {
  return join(dir, "tasks.json");
}

/** Lecture tolérante, identique à mcp/clepsydre/src/store.ts. */
export function loadTasks(dir = homeDir()): { tasks: ClepsydreTask[]; warning?: string } {
  const path = tasksPath(dir);
  if (!existsSync(path)) return { tasks: [] };
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (error) {
    return { tasks: [], warning: `tasks.json illisible : ${(error as Error).message}` };
  }
  try {
    const parsed = JSON.parse(raw) as { tasks?: unknown };
    const tasks = Array.isArray(parsed.tasks) ? (parsed.tasks as ClepsydreTask[]) : [];
    return { tasks: tasks.filter((task) => task && typeof task.id === "string") };
  } catch (error) {
    const aside = `${path}.corrupt-${Date.now()}`;
    try {
      renameSync(path, aside);
    } catch {
      // Déjà déplacé ou verrouillé : le message d'erreur reste le plus utile.
    }
    return { tasks: [], warning: `tasks.json corrompu (${(error as Error).message}), déplacé vers ${aside}` };
  }
}
