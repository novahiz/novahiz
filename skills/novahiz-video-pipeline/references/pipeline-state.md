# Schéma de `video-project.json`

```json
{
  "version": 1,
  "topic": "sujet validé",
  "createdAt": "2026-12-04T00:00:00Z",
  "currentStage": "writer",
  "stages": {
    "topic": { "status": "completed", "artifact": "materials/topic.md" },
    "research": { "status": "completed", "artifact": "outline.md" },
    "writing": { "status": "in_progress" },
    "storyboard": { "status": "pending" },
    "voice": { "status": "pending" },
    "visuals": { "status": "pending" },
    "handoff": { "status": "pending" },
    "editing": { "status": "pending" },
    "publishing": { "status": "pending" }
  },
  "checkpoints": {
    "topic": false,
    "outline": true,
    "script": false,
    "storyboard": false,
    "handoff": false,
    "preview": false
  },
  "artifacts": {},
  "audit": []
}
```

## Règles

- `status` ∈ `pending`, `in_progress`, `completed`, `skipped`, `blocked`. Un `skipped` exige une raison dans `audit`.
- `currentStage` est toujours la première étape non `completed` dans l'ordre du tableau.
- Un checkpoint `true` est une décision humaine explicite ; il n'est jamais déduit d'un fichier produit.
- Chaque entrée de `audit` porte `at`, `stage`, `action`, `actor`, `reason` éventuel.
- Un champ `artifact` pointe vers un chemin relatif au dossier du projet. Un chemin absolu machine est interdit.

## Transitions autorisées

```
pending -> in_progress -> completed
pending -> skipped (avec raison)
in_progress -> blocked (avec raison) -> in_progress
```

Aucune transition directe `pending -> completed`. C'est ce qui rend la reprise fiable : une étape interrompue est `in_progress`, pas silencieusement terminée.

## Vérification

`scripts/pipeline-state.mjs validate <dir>` contrôle :

1. le schéma et les valeurs autorisées ;
2. qu'aucune étape postérieure n'est `completed` alors qu'une antérieure est `in_progress` ou `pending` ;
3. que les checkpoints requis par une étape terminée sont approuvés ;
4. que les chemins d'artefacts restent relatifs et existent s'ils sont déclarés `completed`.

Un échec affiche la liste des violations avec le champ concerné et renvoie un code non nul. Le script ne répare rien automatiquement : la décision appartient à l'agent principal.
