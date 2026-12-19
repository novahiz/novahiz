/**
 * Politique du serveur agent-desktop, vérifiée sur la commande réellement
 * configurée.
 *
 * agent-desktop est le CLI de Vercel Labs qui lit l'arbre d'accessibilité d'une
 * application de bureau (AX sur macOS, UI Automation sur Windows, AT-SPI sur
 * Linux) et rend un `ref` par élément actionnable. Le mode par défaut est
 * headless : les actions par `ref` passent par l'API d'accessibilité, sans
 * déplacer le curseur. Certaines commandes exigent en revanche l'entrée
 * physique (`--headed`) : ouverture d'une surface système comme le menu
 * Démarrer, frappe au clavier, clic souris. Sans le drapeau, elles échouent avec
 * un refus explicite, au milieu du parcours.
 *
 * Mesuré sur ce poste le 2026-11-30 : `open-system-surface`, `type` et `press`
 * ont été refusés en headless. Novahiz livre donc `--headed`, et cette fonction
 * est la garde qui empêche la configuration de repartir en arrière.
 */
export function commandeAgentDesktop(commande: unknown): string[] | null {
  if (!Array.isArray(commande)) return null;
  const jetons = commande.filter((jeton): jeton is string => typeof jeton === "string");
  return jetons.length > 0 ? jetons : null;
}

export function verifierPolitiqueAgentDesktop(commande: string[] | null): string[] {
  if (commande === null) {
    return ["agent-desktop: entrée mcp.agent-desktop absente — l'agent de bureau n'est pas configuré"];
  }
  const problemes: string[] = [];
  if (!commande.includes("--headed")) {
    problemes.push(
      "agent-desktop: --headed absent — menu Démarrer, frappe et clic seront refusés ; ajouter le drapeau à mcp.agent-desktop.command"
    );
  }
  if (commande.includes("--headless")) {
    problemes.push("agent-desktop: --headless contredit la politique Novahiz, retirer le drapeau");
  }
  return problemes;
}
