# clepsydre — planificateur local

Le serveur MCP `novahiz-scheduler` (`mcp/clepsydre`) expose les outils `clepsydre_*`.
Les tâches sont persistées dans `~/.novahiz/clepsydre/tasks.json`.

## Frontière avec les automations OpenCode

Deux planificateurs coexistent volontairement, avec des rôles séparés :

| Besoin | Outil |
|---|---|
| Commande `shell` ou webhook `http` planifié, machine allumée, OpenCode fermé | clepsydre (daemon) |
| Tout ce qui demande un agent, une session, un prompt ou un sous-agent | automations OpenCode |

Les tâches de type `prompt` ont été retirées de clepsydre : sans agent connecté
le daemon ne pouvait rien en faire, et OpenCode le fait mieux, avec une interface.
`clepsydre_add_prompt_task` n'existe plus ; utiliser une automation.

## Mode daemon (autonome)

```
node --experimental-strip-types mcp/clepsydre/index.mjs --daemon
```

Le daemon garde l'ordonnanceur en vie sans stdin MCP, avec un verrou
`daemon.lock` (PID + détection de verrou périmé), un heartbeat horaire et un
`wake()` toutes les 60 s qui relit `tasks.json`.
`scripts/clepsydre-daemon-detached.mjs` le lance détaché (stdio sur
`daemon.log`, rotation à 5 Mo) ; `clepsydre-daemon.vbs` du dossier Démarrage
l'exécute à chaque logon : les crons tournent même quand OpenCode est fermé.

Les outils MCP restent le panneau de contrôle : ajout, activation, exécution
immédiate, historique. Le serveur MCP est déclaré avec `--no-sched` dans
`~/.config/opencode/opencode.jsonc` : il ne planifie plus, il pilote le daemon.

## Écriture concurrente

Le daemon et le serveur MCP écrivent le même `tasks.json`. Toute écriture passe
par `mutateTasks`, qui prend un verrou `tasks-write.lock` puis **relit le
fichier sous verrou** avant d'appliquer la mutation : sans cela, le dernier
écrivain écrasait l'ajout de l'autre (perte de tâche). Le test
`tests/clepsydre-store-concurrency.test.ts` le vérifie avec deux processus
réels ; il échoue (`EPERM` sur le rename) si le verrou est retiré.
Si le verrou reste indisponible après 2 s, l'écriture a lieu quand même et le
cas est signalé sur stderr.

## Fiabilité

- `catchUp`: `skip` (défaut), `run-once`, `run-all` pour les déclenchements manqués.
- `retryDelayMs` et `retries` (0 à 10) : nouvelle tentative avec backoff
  exponentiel plafonné à 30 s. Le champ `timeoutMs` reste indépendant.
- Un verrou par tâche (`task-*.lock`) empêche deux processus d'exécuter la
  même tâche en parallèle.
- `novahiz doctor --deep` signale les tâches actives dont le dernier statut
  est `failed` (check `Taches planifiees en echec`).

## Alerte d'échec

Définir `CLEPSYDRE_ALERT_WEBHOOK` dans l'environnement du daemon. En cas
d'échec final, clepsydre envoie un POST JSON `{source, taskId, taskName,
status, error, finishedAt, output}` avec un timeout de 5 s. Une alerte en
échec ne modifie jamais le statut de la tâche et l'URL n'est pas journalisée.

## Surface d'exécution

Le daemon exécute des commandes enregistrées, hors des demandes de permission
d'OpenCode : `tasks.json` est un point de persistance. Il vit dans le profil
utilisateur (`~/.novahiz/clepsydre`), ne doit pas être partagé, et chaque
exécution est journalisée dans `executions.jsonl`.
