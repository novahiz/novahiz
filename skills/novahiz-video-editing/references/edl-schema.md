# Schéma de l'EDL

```json
{
  "version": 1,
  "source": "take-01.mp4",
  "targetDuration": 58,
  "beats": [
    { "start": 0, "end": 3.2, "action": "hook", "reason": "accroche en 3 secondes", "audioLead": 0 },
    { "start": 3.2, "end": 18.5, "action": "keep", "reason": "argument principal", "audioLead": 0.3, "sourceHeadroom": 0.3 },
    { "start": 18.5, "end": 20.1, "action": "cut", "reason": "hésitation" },
    { "start": 20.1, "end": 58, "action": "keep", "reason": "démonstration" }
  ],
  "captions": [
    { "start": 0.2, "end": 3.1, "text": "..." }
  ],
  "inserts": [
    { "at": 24, "file": "visuals/shot-07.png", "license": "generated" }
  ]
}
```

## Contraintes

- `beats` est ordonné par `start` croissant.
- Aucun chevauchement : `beats[i].end <= beats[i+1].start`.
- `targetDuration` correspond à `beats[dernière].end` à 0,5 s près.
- Toute action `cut` ou `replace` porte une `reason` non vide.
- `inserts[].file` est un chemin relatif existant.
- `captions` sont triées et ne dépassent pas `targetDuration`.
- `audioLead` est le décalage du son par rapport à l'image pour un split edit : positif = J-cut (son entrant avant l'image), négatif = L-cut (son sortant prolongé). Valeur par défaut 0. Le premier beat doit avoir `audioLead = 0`.
- Un `audioLead` non nul exige `sourceHeadroom` ≥ `|audioLead|` : la source doit contenir le son emprunté au plan voisin. Sans réserve, le split edit est une invention et l'EDL est refusée.
- Le `beat snap` s'applique à la timeline de sortie : reporter les temps cumulés après découpe, pas réutiliser les timestamps source.

## Pourquoi une EDL

La vidéo est le résultat, l'EDL est la décision. Une EDL parseable permet de relire le montage, de le reprendre après interruption et de prouver qu'aucune coupe n'a été faite sans raison. C'est l'équivalent du ledger Novahiz appliqué au montage.
