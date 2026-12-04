---
name: novahiz-video-pipeline
description: Orchestrates a multi-role video production project with a durable state file, explicit human checkpoints and a verified handoff before editing. Use when the user asks to start a video project, choose a topic, resume a video project, inspect its status, or coordinate research, script, storyboard, voice, visuals, editing and publishing. Produces a state file and a checkpoint report, never a finished video by itself.
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: 1.0.0
---

# Novahiz Video Pipeline — orchestration vérifiable

Cette skill coordonne une production vidéo en rôles séparés. Elle ne génère ni le script, ni les images, ni la vidéo : elle fixe le contrat entre les étapes, impose les validations humaines et prouve que le projet peut reprendre après interruption.

Inspirée de patterns observés dans deux dépôts publics de skills vidéo, entièrement réécrite pour Novahiz. Aucun contenu ni script de ces dépôts n'est recopié.

## Déclencheurs

- « lance un projet vidéo », « crée une vidéo sur … », « choisis un sujet »
- « reprends le projet vidéo », « statut du projet vidéo »
- coordination de recherche, script, storyboard, voix, visuels, montage, publication

## Règles non négociables

1. Un seul fichier d'état `video-project.json` à la racine du projet : il est la source de vérité, pas la conversation.
2. Aucune étape ne démarre avant que l'étape précédente soit `completed` et que son checkpoints requis soit approuvé.
3. Les points de validation humaine sont bloquants. Une approbation implicite n'existe pas.
4. Le dossier de remise au monteur est vérifié avant tout rendu : Un fichier manquant = arrêt et liste des manques.
5. Aucun secret (clé TTS, API, compte) n'est écrit dans l'état ou dans un rapport.
6. Chaque transition d'état est datée et donc auditable.

## Cycle de production

| Ordre | Rôle | Entrée | Sortie | Point de contrôle |
|---:|---|---|---|---|
| 0 | choix du sujet / operator | intention utilisateur | recommandation de sujet | choix utilisateur |
| 1 | researcher | sujet validé | plan de recherche | **approbation du plan** |
| 2 | writer | plan approuvé | script et notes de voix | **approbation du script** |
| 3 | storyboard | script approuvé | plan de plans structuré | **approbation du storyboard** |
| 4a | voice | script + direction | audio et sous-titres | — |
| 4b | visuals | storyboard | visuels + timeline | — |
| 5 | handoff | sorties 4a/4b | rapport de conformité | **remise vérifiée** |
| 6 | editing | dossier conforme | projet de montage | **aperçu approuvé** |
| 7 | publishing | montage + métadonnées | plan de publication | accord final |

Les étapes 4a et 4b sont parallèles. Les autres sont séquentielles.

## Protocole

1. `scripts/pipeline-state.mjs init <dir> --topic "..."` crée l'état avec toutes les étapes `pending`.
2. Pour chaque étape : `start <id>`, produire la sortie, `complete <id> --artifact <chemin>`, puis demander l'approbation du checkpoint associé.
3. `scripts/pipeline-state.mjs validate <dir>` vérifie la suite des dépendances avant chaque démarrage. Un code non nul interdit l'étape suivante.
4. Avant le montage : `scripts/pipeline-state.mjs handoff <dir> --audio <f> --srt <f> --visuals <dir>` contrôle la présence et la cohérence des fichiers, puis écrit `handoff-report.json`.
5. Reprise : lire l'état, reprendre à la première étape non `completed`, reposer uniquement les checkpoints non approuvés.
6. Livrer un rapport final avec : état du projet, artefacts produits, checkpoints approuvés, étapes sautées et raisons.

## Formats de sortie

- État : JSON stable, schéma décrit dans `references/pipeline-state.md`.
- Rapport de checkpoints : liste `<étape>: <approuvé|en attente|refusé>`.
- Rapport de remise : JSON avec `ok`, `missing[]`, `warnings[]`.

## Limites

Cette skill ne remplace pas un moteur de rendu, un service de voix ou un éditeur. Elle ne garantit pas la qualité artistique : elle garantit que le processus est complet, auditable et resumable. Les formats de fichiers vidéo et les réglages de rendu appartiennent à `novahiz-video-editing`.

Références : `references/pipeline-state.md`, `references/handoff-checklist.md`.
Script : `scripts/pipeline-state.mjs` (`--help` intégré).
