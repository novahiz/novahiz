# Playbook des refactorisations structurelles

## N+1

1. Localiser la boucle qui appelle une requête ou un client HTTP.
2. Remplacer par une seule requête avec jointure/`include`, ou par un batch (`WHERE id IN (...)`).
3. Conserver l'ordre de résultat attendu par l'appelant.
4. Vérifier avec le build et, si possible, un test qui compte les requêtes.

## Complexité

1. Extraire les gardes en early returns.
2. Remplacer les chaînes de `if/else` sur une même valeur par une table de dispatch.
3. Nommer les prédicats extraits d'après la décision métier, pas d'après leur implémentation.
4. Ne pas réduire la complexité en déplaçant le problème dans un fichier plus long.

## Fichiers longs

1. Regrouper par responsabilité, pas par type de déclaration.
2. Extraire un sous-composant quand un bloc a son propre état ou ses propres effets.
3. Garder un seul point d'entrée explicite (barrel) pour ne pas casser les imports existants.

## Catch vides

Un `catch {}` est acceptable uniquement si l'échec est attendu et sans conséquence (ex. sonde facultative). Dans tous les autres cas : journaliser avec contexte ou lever une erreur typée. Un catch vide qui masque une erreur réelle est une régression de sécurité.

## Vérification

Après chaque lot : `npm run build`, `novahiz format:check`, puis nouveau scan Herald. Un lot qui casse le build est annulé avant de passer au suivant.
