---
name: novahiz-format
description: Applique et fait respecter Prettier dans tout projet, neuf ou existant. Use when editing source code, when a quality report mentions long lines or formatting, when Prettier is missing from a project, when initializing a project with Novahiz, or when setting up format:check in CI. Blocks work until Prettier is installed and configured.
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: 1.0.0
---

# Novahiz Format — politique Prettier stricte

Cette skill rend le formatage **obligatoire**, pas recommandé. La règle R41-quality-prettier du gate bloque toute édition dans un projet où Prettier n'est pas installé et configuré.

## Décision rapide

| Situation | Action |
|---|---|
| Projet neuf | `novahiz init` puis `novahiz quality init --install` |
| Projet existant, Prettier absent | `novahiz quality init` (écrit la config), puis la commande d'install affichée, puis `novahiz format` |
| Prettier présent, code non formaté | `novahiz format` puis `novahiz format:check` |
| CI | `novahiz format:check` ; tout code non formaté fait échouer la pipeline |
| Urgence sans réseau | `NOVAHIZ_GATE_REPAIR=1` uniquement pour installer, jamais pour éditer du code non formaté |

## Initialisation

`novahiz quality init` détecte la stack (JS, TS, React, JSON, CSS, Markdown, YAML, PHP, Rust, Ruby, Go, Python, Dart, Kotlin) et écrit :

- `.prettierrc.json` : largeur 100, guillemets simples, virgule finale, 2 espaces, LF, `arrowParens: always` ;
- `.prettierignore` : `node_modules`, `dist`, `build`, `.next`, `coverage`, `vendor`, lockfiles, `*.min.js`, `*.map`, `generated` ;
- `.editorconfig` : UTF-8, LF, newline finale, 2 espaces, espaces en fin de ligne supprimés ;
- `.novahiz/quality.json` : manifeste des outils requis et de la politique stricte.

Sur un projet neuf, ajouter `--install` exécute immédiatement les commandes d'installation. Sur un projet existant, l'installation est volontairement explicite : la commande est affichée, puis le gate exige qu'elle soit exécutée.

## Vérification et formatage

```bash
novahiz quality check                 # état de chaque outil, code 1 si manquant
novahiz quality init --install        # config + installation
novahiz format                        # écrit le formatage
novahiz format:check                  # vérifie sans écrire, code 1 si écart
novahiz quality tool prettier         # état détaillé d'un outil
```

`novahiz format` accepte des fichiers ou dossiers en arguments : `novahiz format app components lib`. Sans argument, il formate tout le projet sauf `.prettierignore`.

## Règles d'or

1. Ne jamais désactiver Prettier pour contourner un gate : corriger le code ou installer l'outil.
2. Ne jamais formater un fichier généré, un lockfile ou un bundle ; ils sont dans `.prettierignore`.
3. Toujours relancer `format:check` après une édition manuelle.
4. Toujours vérifier le build après un formatage massif : Prettier change le layout, pas la sémantique, mais un fichier déjà invalide reste invalide.
5. Un commit de formatage est séparé d'un commit de logique : cela rend la revue lisible.

## Intégration continue

Ajouter `format:check` avant le build dans la CI. Un projet dont la CI ne vérifie pas le formatage n'est pas conforme à la politique Novahiz. Le script npm `format:check` doit appeler `novahiz format:check`, pas une copie locale de Prettier, pour que tout le monde utilise la même version épinglée.

## Dépannage

- « Prettier introuvable » : le binaire local est absent ; lancer `novahiz quality init --install`.
- « configuration manquante » : un `.prettierrc.*` existe peut-être dans un parent ; Novahiz exige une configuration à la racine du projet pour éviter les surprises.
- Conflit avec ESLint : utiliser `eslint-config-prettier` en dernier dans la chaîne de règles ; ESLint ne doit jamais contredire Prettier.
- Fichiers ignorés à tort : vérifier `.prettierignore` avant de modifier la configuration.

Référence : `references/prettier-config.md`.
