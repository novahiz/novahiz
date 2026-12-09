/**
 * Bail d'utilisation du profil Playwright (LOT 1, 2026-12-09).
 *
 * Un profil Chromium/Edge ne peut être tenu que par un processus : le second
 * démarrage échoue avec un verrou, et la session entière se retrouve sans
 * navigateur, des heures durant. Ce module attribue donc un profil par
 * occupant : le profil de base pour la première session (persistance normale),
 * puis des profils frères `playwright-profile-1`, `-2`... chacun persistant,
 * pour les sessions parallèles. Un bail périmé (processus mort) est récupéré au
 * passage suivant au lieu de bloquer pour toujours.
 *
 * Toute la logique d'état vit ici, testable sans lancer de navigateur ; le
 * lanceur `scripts/playwright-launch.mjs` ne fait que l'appeler et spawner.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Lease = {
  slot: number;
  profile: string;
  pid: number;
  startedAt: string;
  label: string;
};

export type Inventory = {
  active: Lease[];
  stale: Lease[];
};

/** Plafond volontairement bas : au-delà, c'est un incident, pas une file d'attente. */
export const MAX_SLOTS = 8;

/** Dossier des baux : à côté du profil, jamais dans le paquet. */
export function leaseDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.NOVAHIZ_PLAYWRIGHT_LEASES;
  if (typeof override === "string" && override.length > 0) return override;
  return join(homedir(), ".opencode", "playwright-leases");
}

/** Le profil d'un slot : le dossier de base pour 0, puis des frères numérotés. */
export function profileForSlot(baseProfile: string, slot: number): string {
  return slot === 0 ? baseProfile : `${baseProfile}-${slot}`;
}

/**
 * Un pid est vivant s'il accepte le signal 0. `EPERM` signifie vivant sans
 * droit de le signer : c'est le cas d'un processus d'un autre utilisateur, il
 * doit compter comme vivant, sinon on volerait son profil.
 */
export function processAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Lit les baux du dossier ; un fichier illisible est ignoré, jamais fatal. */
export function readLeases(dir: string): Lease[] {
  if (!existsSync(dir)) return [];
  const leases: Lease[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith("slot-") || !name.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(readFileSync(join(dir, name), "utf8")) as Partial<Lease>;
      if (typeof parsed.slot === "number" && typeof parsed.pid === "number" && typeof parsed.profile === "string") {
        leases.push({
          slot: parsed.slot,
          profile: parsed.profile,
          pid: parsed.pid,
          startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : "",
          label: typeof parsed.label === "string" ? parsed.label : ""
        });
      }
    } catch {
      // Un bail corrompu ne doit pas bloquer : il est retire et le slot rendu.
      rmSync(join(dir, name), { force: true });
    }
  }
  return leases.sort((a, b) => a.slot - b.slot);
}

/** Sépare les baux vivants des baux périmés, sans rien effacer. */
export function reclaimStale(leases: readonly Lease[], alive: (pid: number) => boolean = processAlive): Inventory {
  const active: Lease[] = [];
  const stale: Lease[] = [];
  for (const lease of leases) (alive(lease.pid) ? active : stale).push(lease);
  return { active, stale };
}

/** Efface les fichiers des baux périmés. Rend leurs slots. */
export function purgeStale(dir: string, stale: readonly Lease[]): number {
  let removed = 0;
  for (const lease of stale) {
    try {
      rmSync(join(dir, `slot-${lease.slot}.json`), { force: true });
      removed += 1;
    } catch {
      // déjà parti
    }
  }
  return removed;
}

/**
 * Un profil est verrouillé quand Chromium y a posé son verrou de singleton.
 * Vérifié en plus du bail : un Edge lancé hors Novahiz peut tenir le dossier
 * sans qu'aucun bail n'existe.
 */
export function profileLocked(profile: string): boolean {
  return existsSync(join(profile, "SingletonLock"));
}

/**
 * Choisit le premier slot libre : ni tenu par un bail vivant, ni verrouillé
 * sur disque. Rend null quand tous les slots sont pris.
 */
export function pickSlot(
  active: readonly Lease[],
  locked: (slot: number) => boolean,
  maxSlots: number = MAX_SLOTS
): number | null {
  const held = new Set(active.map((lease) => lease.slot));
  for (let slot = 0; slot < maxSlots; slot += 1) {
    if (!held.has(slot) && !locked(slot)) return slot;
  }
  return null;
}

/** Prend un bail pour ce pid. Rend null quand aucun slot n'est libre. */
export function acquire(
  dir: string,
  baseProfile: string,
  pid: number,
  now: Date = new Date(),
  alive: (pid: number) => boolean = processAlive,
  locked: (profile: string) => boolean = profileLocked,
  label = ""
): Lease | null {
  mkdirSync(dir, { recursive: true });
  const { active, stale } = reclaimStale(readLeases(dir), alive);
  purgeStale(dir, stale);
  const slot = pickSlot(active, (candidate) => locked(profileForSlot(baseProfile, candidate)));
  if (slot === null) return null;
  const lease: Lease = {
    slot,
    profile: profileForSlot(baseProfile, slot),
    pid,
    startedAt: now.toISOString(),
    label
  };
  writeFileSync(join(dir, `slot-${slot}.json`), `${JSON.stringify(lease, null, 2)}\n`, "utf8");
  return lease;
}

/** Rend un bail, seulement s'il appartient encore à ce pid. */
export function release(dir: string, slot: number, pid: number): boolean {
  const file = join(dir, `slot-${slot}.json`);
  try {
    const lease = JSON.parse(readFileSync(file, "utf8")) as Partial<Lease>;
    if (lease.pid !== pid) return false;
    rmSync(file, { force: true });
    return true;
  } catch {
    return false;
  }
}

/** Inventaire pour l'humain : qui tient quel profil, depuis quand. */
export function inventory(dir: string = leaseDir(), alive: (pid: number) => boolean = processAlive): Inventory {
  return reclaimStale(readLeases(dir), alive);
}
