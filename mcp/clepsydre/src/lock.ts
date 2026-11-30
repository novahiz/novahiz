import { mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync, closeSync } from "node:fs";
import path from "node:path";

export interface ProcessLock {
  release(): void;
}

/**
 * Verrou de processus exclusif entre plusieurs instances de clepsydre
 * (MCP dans une session, daemon, autres sessions). L'acquisition est
 * synchrone : l'ordonnanceur garde exactement ses garanties de verrou
 * immediat, sans etape supplementaire entre le controle et le lancement.
 * Un verrou dont le PID n'existe plus est considere comme perime.
 */
export function acquireProcessLockSync(dir: string, name: string): ProcessLock | null {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.lock`);

  const stale = (): boolean => {
    try {
      const pid = Number(readFileSync(file, "utf8").trim());
      if (!Number.isInteger(pid) || pid <= 0) return true;
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    } catch {
      return true;
    }
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(file, "wx");
      try {
        writeFileSync(fd, String(process.pid));
      } finally {
        closeSync(fd);
      }
      return {
        release: () => {
          try {
            unlinkSync(file);
          } catch {
            /* deja supprime */
          }
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!stale()) return null;
      try {
        unlinkSync(file);
      } catch {
        /* concurrent : la prochaine tentative dira si le verrou est libre */
      }
    }
  }
  return null;
}

/** Variante asynchrone pour les appelants deja async (daemon, scripts). */
export async function acquireProcessLock(dir: string, name: string): Promise<ProcessLock | null> {
  return acquireProcessLockSync(dir, name);
}
