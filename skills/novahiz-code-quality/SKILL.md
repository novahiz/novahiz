---
name: novahiz-code-quality
description: Audit et corrige la qualité de code à partir d'un rapport Herald ou d'une revue : imports et variables inutilisés, erreurs ==, catch vides, booléens redondants, clés React, N+1, complexité et fichiers trop longs. Use when a quality report lists code smells, when a project has never been audited, when R42 or R43 blocks an edit, or when refactoring for maintainability.
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: 1.0.0
---

# Novahiz Code Quality — remédiation vérifiable

Cette skill transforme un rapport de qualité en lots de corrections vérifiables. Elle est exigée par R42-quality-eslint et R43-quality-stack.

## Ordre d'intervention

1. **Réutilisation d'abord** : avant toute réécriture, suivre l'échelle de `novahiz-implement` — le besoin existe-t-il, la solution est-elle déjà dans le dépôt, la bibliothèque standard, la plateforme ou une dépendance installée suffisent-elles ? Un finding qui disparaît par réutilisation vaut mieux qu'une correction locale.
2. **Formatage ensuite** : `novahiz format` puis `novahiz format:check`. Cela supprime mécaniquement les milliers de findings de lignes longues et rend le diff lisible.
3. **Corrections automatiques sûres** : imports inutilisés, variables non utilisées, `==` → `===`, `return true/false` redondants, `catch {}` vides, clés React absentes, objets littéraux dupliqués.
4. **Corrections structurelles** : requêtes N+1, complexité cyclomatique, fichiers trop longs, classes de composants.
5. **Vérification après chaque lot** : `npm run build`, `novahiz format:check`, puis nouveau scan Herald.

Ne jamais mélanger un lot de formatage et un lot de logique dans le même commit.

## Lire un rapport Herald

Un rapport Herald donne un identifiant de règle par finding. `scripts/herald-summary.mjs <fichier.md>` produit un compteur par règle et un plan de lots. Toujours commencer par ce résumé : il évite de traiter 11 029 lignes comme un bloc indifférencié.

Taxonomie et remèdes : `references/herald-taxonomy.md`.
Playbook des refactorisations : `references/refactor-playbook.md`.

## Règles strictes

- Aucune correction sans vérification : build ou test après chaque lot.
- Aucune suppression de code « pour faire taire un finding » : un import inutilisé se supprime, une requête N+1 se réécrit, un catch vide se documente ou se lève.
- Aucune modification de dépendance sans raison explicite et mise à jour du lockfile.
- Un finding non corrigé reste documenté avec sa raison ; il n'est pas escamoté.
- Un raccourci assumé porte `shortcut: <limite>, <quand migrer>` ; `novahiz shortcuts` le collecte et le compte dans la clôture. Un raccourci non daté est une dette invisible.

## Langues et outils

| Stack | Outil | Règle de gate |
|---|---|---|
| JS/TS/React | Prettier + ESLint (JS/MJS) + oxlint (TS/TSX) + TypeScript strict | R41, R42, R44 |
| JSON/CSS/MD/YAML | Prettier | R41 |
| PHP | PHP-CS-Fixer | R43 |
| Rust | rustfmt | R43 |
| Ruby | RuboCop | R43 |
| Go | gofmt | R43 |
| Python | Ruff | R43 |
| Dart | dart format | R43 |
| Kotlin | ktlint | R43 |

`novahiz quality check` indique ce qui manque ; `novahiz quality init --install` installe sur projet neuf, la commande affichée sert sur projet existant.

`novahiz lint` exécute oxlint avec `.oxlintrc.json` ; `novahiz lint --fix` applique les corrections automatiques sûres. oxlint est fourni avec Novahiz (1.96.0, MIT) et couvre les fichiers TypeScript 7 qu'`typescript-eslint` ne peut pas analyser. Ne pas contourner R44 en supprimant la règle : installer oxlint.
