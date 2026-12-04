# Contrat de template vidéo

Le template est l'unité reviewée une fois, réutilisée pour toutes les vidéos d'une série. Il n'est pas un script : c'est une structure avec des champs mesurés.

## Schéma minimal

```json
{
  "version": 1,
  "name": "short-conference",
  "format": "9:16",
  "requiredFields": ["hook", "proof", "takeaway", "captions"],
  "duration": { "source": "measured", "seconds": 58, "tolerance": 0.5 },
  "safeZone": { "widthPct": 90, "heightPct": 90, "captionMaxChars": 25 },
  "assets": [
    { "id": "proof", "kind": "visual", "license": "generated" }
  ],
  "deterministic": true,
  "review": { "templateApprovedAt": "2026-12-04T00:00:00Z", "posterFrames": ["hook", "proof"] }
}
```

## Règles

- `duration.seconds` doit venir d'une mesure (`source: "measured"`). Une durée estimée est refusée.
- `requiredFields` liste les champs dont l'absence bloque la génération. Un champ vide n'est pas un champ présent.
- `assets[].license` est obligatoire : `generated`, `provided`, ou licence explicite avec URL.
- `deterministic: true` interdit toute horloge locale, aléa ou URL supposée dans la composition.
- `review.templateApprovedAt` est une approbation humaine datée. Sans elle, aucune génération en série.
- `posterFrames` nomme les moments où une image doit être vérifiée avant rendu final.

## Ce que `template-check` vérifie

1. schéma et version ;
2. présence non vide de chaque `requiredFields` dans lemanifest de données fourni ;
3. durée mesurée et cohérente avec l'EDL ;
4. licence de chaque actif ;
5. drapeau déterministe et approbation datée ;
6. au moins une image de contrôle.

Aucune valeur n'est réparée automatiquement : le script rapporte et l'agent principal décide.
