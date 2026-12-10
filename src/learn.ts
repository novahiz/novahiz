/**
 * End-of-task learning loop: turn a finished session into durable lessons.
 *
 * The loop is deliberately read-only. A lesson that is auto-written is noise:
 * it goes into memory unread, and memory is what the next session trusts. So
 * this module derives a short draft from what the ledger actually recorded
 * (repeated missing skills, failed evidence, open tasks, held claims) and hands
 * it back with the exact command that would persist it. The human or the agent
 * decides what is durable.
 */
import type { SessionStats } from "./session-stats.ts";

export type LessonDraft = {
  session: string;
  /** One sentence worth keeping, or null when the session taught nothing durable. */
  headline: string | null;
  /** Ordered, each with the fact that justifies it. */
  lessons: string[];
  /** Equivalent one-shot command, when a headline exists. */
  persistCommand: string | null;
};

export function buildLessonDraft(stats: SessionStats): LessonDraft {
  const lessons: string[] = [];

  const worstMissing = stats.topMissing[0];
  if (worstMissing && worstMissing.n >= 2) {
    lessons.push(
      `La skill ${worstMissing.skill} a manqué ${worstMissing.n} fois : la charger dès le départ (ou l'ajouter aux étapes obligatoires de la roadmap).`
    );
  }
  if (stats.evidenceFailed > 0) {
    lessons.push(
      `${stats.evidenceFailed} preuve(s) en échec sur ${stats.evidence} : ce qui a échoué doit être corrigé ou déclaré, pas retenté à l'identique.`
    );
  }
  const openTasks = stats.tasks.filter((task) => task.open > 0);
  if (openTasks.length > 0) {
    lessons.push(
      `Tâche(s) laissée(s) ouverte(s) : ${openTasks.map((task) => `${task.id} « ${task.title} » (${task.open} todo(s))`).join(", ")}.`
    );
  }
  if (stats.blocked > stats.allowed && stats.blocked >= 3) {
    lessons.push(
      `${stats.blocked} blocages pour ${stats.allowed} autorisation(s) : la roadmap de la session était mal calibrée par rapport à la tâche réelle.`
    );
  }
  if (stats.claims > 0) {
    lessons.push(`${stats.claims} claim(s) encore posé(s) : les libérer si le travail est terminé.`);
  }

  const headline = worstMissing && worstMissing.n >= 2
    ? `${worstMissing.skill} manque de façon récurrente (${worstMissing.n} blocages) : à prévoir avant de commencer.`
    : stats.evidenceFailed > 0
      ? `Une preuve en échec doit être traitée avant de déclarer la tâche finie.`
      : null;

  return {
    session: stats.session,
    headline,
    lessons,
    persistCommand: headline ? `novahiz memory global write --section journal --text "${headline}"` : null
  };
}
