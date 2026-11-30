# clepsydre — planificateur local

Le serveur MCP `novahiz-scheduler` (`mcp/clepsydre`) expose les outils `clepsydre_*`.
Les tâches sont persistées dans `~/.novahiz/clepsydre/tasks.json` (atomique).

## Mode daemon (autonome)

```
node --experimental-strip-types mcp/clepsydre/index.mjs --daemon
```

Le daemon garde l'ordonnanceur en vie sans stdin MCP, avec un verrou
`daemon.lock` (PID + détection de verrou périmé) et un heartbeat journalisé.
Sous Windows, `scripts/clepsydre-daemon.ps1` lance le daemon avec journal
`~/.novahiz/clepsydre/daemon.log` (rotation à 5 Mo). Le raccourci
`clepsydre-daemon.vbs` du dossier Démarrage le relance à chaque logon :
les crons tournent même quand OpenCode est fermé.

Les outils MCP restent le panneau de contrôle : ajout, activation, exécution
immédiate, historique. Le serveur MCP est déclaré avec `--no-sched` dans
`~/.config/opencode/opencode.jsonc` : il ne planifie plus, il pilote le daemon.
Un verrou par tâche (`task-*.lock`) empêche deux processus (MCP, daemon,
sessions multiples) d'exécuter la même tâche en parallèle.

## Fiabilité

- `catchUp`: `skip` (défaut), `run-once`, `run-all` pour les déclenchements manqués.
- `retryDelayMs` et `retries` (0 à 10) : nouvelle tentative avec backoff
  exponentiel plafonné à 30 s. Le champ `timeoutMs` reste indépendant.
- `novahiz doctor --deep` signale les tâches actives dont le dernier statut
  est `failed` (check `Taches planifiees en echec`).

## Alerte d'échec

Définir `CLEPSYDRE_ALERT_WEBHOOK` dans l'environnement du daemon. En cas
d'échec final, clepsydre envoie un POST JSON `{source, taskId, taskName,
status, error, finishedAt, output}` avec un timeout de 5 s. Une alerte en
échec ne modifie jamais le statut de la tâche et l'URL n'est pas journalisée.

## Limites

Les actions `prompt` dépendent d'une session OpenCode : le daemon peut les
planifier, mais il ne peut pas les faire exécuter sans agent connecté. Les
tâches `shell` et `http` sont réellement autonomes.
