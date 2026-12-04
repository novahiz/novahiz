# Liste de contrôle qualité d'un export

Tous les contrôles sont des mesures. Aucun ne doit être déduit du nom de fichier.

| Contrôle | Méthode | Seuil |
|---|---|---|
| Durée | `ffprobe` | écart ≤ 0,5 s avec `targetDuration` |
| Flux vidéo | `ffprobe` | exactement un flux vidéo décodable |
| Flux audio | `ffprobe` | présent, non silencieux |
| Résolution | `ffprobe` | correspond au format cible |
| Sous-titres | lecture du fichier | synchrones avec la transcription |
| Plage audio | mesure LUFS ou équivalent | dans la plage déclarée par le projet |
| Noir superflu | détection de plans noirs | aucun plan > 1 s hors ouverture volontaire |
| Écrasement | comparaison du fichier précédent | aucun export remplacé sans `--force` |

## Rapport

```json
{
  "ok": true,
  "file": "out/short-final-2026-12-04.mp4",
  "checks": [
    { "name": "duration", "observed": "58.2", "expected": "58 +/- 0.5", "pass": true }
  ],
  "NOT_VERIFIED": []
}
```

Un contrôle impossible est listé dans `NOT_VERIFIED` avec la raison. Il n'est jamais compté comme réussi.

## Règle de livraison

Ne pas annoncer « vidéo prête » tant que `ok` n'est pas vrai ou que `NOT_VERIFIED` contient un contrôle bloquant (durée, flux vidéo, flux audio). Les préférences esthétiques restent à l'utilisateur.
