# Liste de contrôle de remise au montage

La remise est le point où les sorties audio et visuelles deviennent les entrées du montage. Elle est mécanique : aucun jugement esthétique, seulement des faits vérifiables.

## Contrôles obligatoires

| # | Contrôle | Critère |
|---:|---|---|
| 1 | Fichier audio présent | chemin déclaré, non vide, extension audio reconnue |
| 2 | Sous-titres présents | fichier `.srt` non vide |
| 3 | Timeline visuelle valide | JSON parseable, tableau de plans non vide |
| 4 | Chaque plan non différé a un fichier | le chemin relatif existe dans `visuals/` |
| 5 | Nommage cohérent | le numéro de plan du fichier correspond à la timeline |
| 6 | Durée cohérente | écart audio / durée cumulée de la timeline ≤ 15 % |

Les contrôles 1 à 5 sont bloquants. Le contrôle 6 produit un avertissement si l'écart est entre 10 % et 15 %, un blocage au-delà.

## Rapport produit

```json
{
  "ok": true,
  "checkedAt": "2026-12-04T00:00:00Z",
  "missing": [],
  "warnings": [],
  "counts": { "shots": 42, "visuals": 42, "audioSeconds": 184 }
}
```

## Règle d'or

Ne jamais lancer un montage avec un dossier incomplet. Un fichier manquant se signale, il ne se remplace pas par un placeholder silencieux. Le monteur doit pouvoir rejouer la remise et obtenir le même résultat.
