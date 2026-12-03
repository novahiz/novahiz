# Taxonomie Herald — du finding au remède

| Famille Herald | Remède Novahiz | Lot |
|---|---|---|
| Lignes trop longues | Prettier (`novahiz format`) | 0 — automatique |
| Import inutilisé | Suppression de l'import ; vérifier qu'il n'est pas ré-exporté | 1 — sûr |
| Variable inutilisée | Suppression ou préfixe `_` si le paramètre est requis par une interface | 1 — sûr |
| `==` / `!=` | `===` / `!==`, sauf comparaison avec `null` documentée | 1 — sûr |
| `catch {}` vide | Journaliser ou lever ; ne jamais avaler silencieusement | 1 — sûr |
| `return true/false` redondant | Retourner directement le booléen | 1 — sûr |
| Objet littéral dupliqué | Constante partagée ou fonction factory | 1 — sûr |
| Clé React absente | Clé stable issue de l'identifiant métier, pas l'index du tableau | 1 — sûr |
| Composant trop long | Extraction de sous-composants nommés d'après une responsabilité | 2 — structurel |
| Complexité cyclomatique | Early returns, extraction de predicate, table de dispatch | 2 — structurel |
| Requête N+1 | Jointure, `include`, batch loading ou agrégation | 2 — structurel |
| Fichier trop long | Découpage par domaine, barrel file explicite | 2 — structurel |
| Dépendance inconnue | Vérifier licence et version avant ajout ; mettre à jour le lock | 2 — structurel |

## Règle de priorité

Un finding de sécurité reste prioritaire sur un finding de style. Le rapport Herald d'opticstore (03/12/2026) ne contenait aucune faille de sécurité : le travail porte donc sur la qualité, mais la vérification `novahiz doctor --deep` reste obligatoire avant livraison.
