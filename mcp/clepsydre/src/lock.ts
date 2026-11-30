import { mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface ProcessLock {
  release(): void;
}

/** Fenêtre pendant laquelle un verrou vide est considéré comme en cours d'écriture. */
const EMPTY_LOCK_GRACE_MS = 2_000;

/**
 * Verrou de processus exclusif entre plusieurs instances de clepsydre
 * (MCP dans une session, daemon, autres sessions).
 *
 * L'acquisition est synchrone : l'ordonnanceur garde ses garanties de verrou
 * immédiat, sans étape supplémentaire entre le contrôle et le lancement.
 *
 * Le PID est écrit en une seule opération (`flag: "wx"`), jamais en deux temps :
 * avec `openSync` puis `writeFileSync`, un second processus pouvait lire le
 * fichier entre les deux et voir un contenu vide, qu'il interprétait comme un
 * verrou périmé. Il supprimait alors un verrou vivant et deux écrivains
 * avançaient ensemble (perte de tâches constatée par
 * tests/clepsydre-store-concurrency.test.ts). Un verrou vide reste donc
 * périmé seulement au-delà de EMPTY_LOCK_GRACE_MS, cas d'un crash entre
 * création et écriture.
 */
export function acquireProcessLockSync(dir: string, name: string): ProcessLock | null {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.lock`);

  const isStale = (): boolean => {
    let raw: string;
    try {
      raw = readFileSync(file, "utf8").trim();
    } catch {
      return true; // fichier disparu entre-temps
    }
    if (raw.length === 0) {
      try {
        return Date.now() - statSync(file).mtimeMs > EMPTY_LOCK_GRACE_MS;
      } catch {
        return true;
      }
    }
    const pid = Number(raw);
    if (!Number.isInteger(pid) || pid <= 0) return true;
    try {
      process.kill(pid, 0);
      return false;
    } catch {
      return true;
    }
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(file, String(process.pid), { flag: "wx" });
      return {
        release: () => {
          try {
            // Ne supprimer que notre propre verrou.
            if (readFileSync(file, "utf8").trim() === String(process.pid)) unlinkSync(file);
          } catch {
            /* déjà supprimé */
          }
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!isStale()) return null;
      try {
        unlinkSync(file);
      } catch {
        /* concurrent : la prochaine tentative dira si le verrou est libre */
      }
    }
  }
  return null;
}

/** Variante asynchrone pour les appelants déjà async (daemon, scripts). */
export async function acquireProcessLock(dir: string, name: string): Promise<ProcessLock | null> {
  return acquireProcessLockSync(dir, name);
}
