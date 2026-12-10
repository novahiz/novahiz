---
name: novahiz-gate
description: |
  novahiz-gate vu côté agent : pourquoi une édition est refusée, quelles skills la
  débloquent, comment lire le message de blocage. Implémenté dans src/gate.ts, il combine
  catalog/rules.json et les étapes de roadmap de type skill non optionnelles dans
  catalog/categories.json.
  Use when an edit is refused, before a significant action, or to know which skill to load.
  Triggers on: "le gate bloque", "missing skill", requiredSkills, enforcement, novahiz_GATE,
  "pourquoi mon edition est refusee".
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: "2.0.0"
---

# novahiz-gate

Le gate pose une seule question : les skills exigées par le contexte sont-elles chargées ? Tant que la réponse est non, l'édition est refusée.

## Deux sources d'exigence

**Les règles** (`catalog/rules.json`, 39 règles actives ; audit du 03/12/2026). Elles se déclenchent sur le chemin, la classe de fichier, la catégorie active, le contenu ou l'état de qualité du projet (`when.projectToolsMissing`). La description courte ci-dessous est celle du catalogue, qui fait foi :

| Règle | Rôle |
|---|---|
| R3-supabase | charger les skills Supabase sur toute tâche Supabase |
| R4-playwright | charger `novahiz-browser` sur toute tâche Playwright ou test navigateur |
| R7-assessment | charger le pipeline Idea Assessment |
| R8-docs | charger `novahiz-docs` sur l'édition de documentation (docs/, README, CHANGELOG ou prompt docs-writing) |
| R9-code-review | charger `novahiz-code-review` sur une revue ou un edit de 200+ caractères |
| R11-accessibility | charger `novahiz-wcag-audit` en design-ui, quand l'accessibilité est dans le périmètre |
| R12-web-extract | charger `novahiz-web-extract` avant une extraction web |
| R13-design-craft | charger `novahiz-humanizer`, `ui-slop-remover`, `ui-craft-rules` sur design frontend uniquement |
| R14-impeccable | charger `impeccable` sur les mêmes sélecteurs que R13 |
| R15-token-economy | charger `token-economy` quand on modifie la fonctionnalité elle-même |
| R16-stitch-fidelity | charger `novahiz-stitch-fidelity` avant toute UI d'un projet qui porte `stitch/**` |
| R17-wireframe | charger `novahiz-wireframe` sur toute tâche design-ui ou fichier screen/view/component |
| R18-skill-craft | charger `novahiz-skill-craft` avant création ou modification d'un SKILL.md |
| R19-web-performance | charger `novahiz-webperf-audit` sur toute tâche de performance web |
| R20-desktop | charger `novahiz-desktop` sur toute tâche d'UI native ou Electron |
| R21-laravel | charger `novahiz-laravel` (Eloquent, artisan, migrations, files d'attente) |
| R22-php | charger `novahiz-php` hors framework |
| R23-node | charger `novahiz-node` sur Node/Express |
| R24-data | charger `novahiz-data` sur schéma Prisma/Supabase (RLS, index, migrations destructives) |
| R25-python | charger `novahiz-python` hors Django |
| R26-django | charger `novahiz-django` sur tout projet Django |
| R27-rust | charger `novahiz-rust` sur tout fichier Rust |
| R28-go | charger `novahiz-go` sur tout fichier Go |
| R29-angular | charger `novahiz-angular` sur tout composant Angular |
| R30-react | charger `novahiz-react` sur tout projet React |
| R31-nextjs | charger `novahiz-nextjs` sur App Router |
| R32-svelte | charger `novahiz-svelte` sur tout fichier Svelte |
| R33-dotnet | charger `novahiz-dotnet` sur tout projet .NET |
| R34-rails | charger `novahiz-rails` sur tout projet Rails |
| R35-fastapi | charger `novahiz-fastapi` sur toute API FastAPI |
| R36-migration | charger `novahiz-system-migration` sur toute migration entre systèmes |
| R37-mariadb | charger `novahiz-mariadb-backend` sur MariaDB/MySQL |
| R38-custom-auth | charger `novahiz-secure-auth` sur une authentification maison |
| R39-private-storage | charger `novahiz-private-storage` sur le stockage privé |
| R40-o2switch | charger `novahiz-o2switch-node-backend` sur une tâche O2switch (Passenger, webpack, cPanel) |
| R41-quality-prettier | bloquer toute édition si Prettier n'est pas installé et configuré ; exige `novahiz-format` |
| R42-quality-eslint | bloquer toute édition JS/TS/React sans ESLint configuré ; exige `novahiz-code-quality` |
| R43-quality-stack | bloquer toute édition PHP/Rust/Ruby/Go/Python/Dart/Kotlin sans formateur configuré ; exige `novahiz-code-quality` |
| R44-quality-ts-lint | bloquer toute édition TS/TSX sans oxlint configuré (TypeScript 7 n'est pas couvert par typescript-eslint) ; exige `novahiz-code-quality` |

Identifiants historiques retirés : R1, R2, R5, R6 et R10. Aucun code ne doit encore les citer comme actifs. R3 charge `novahiz-supabase` et `novahiz-postgres`.

Hors design frontend, `novahiz-humanizer` et `ui-slop-remover` ne sont pas exigés par R13. `impeccable` suit la même logique via R14.

**Les étapes de roadmap** (`catalog/categories.json`) : toutes les étapes non optionnelles qui portent `requireSkills` ajoutent leurs skills au gate, quel que soit leur `kind` (`skill`, `edit`, `verify`, `advisory`). Le seul filtre est `optional` — une étape `edit:implement` ou `verify:converge` bloque donc comme une étape `skill`. Les étapes sans `requireSkills` n'ajoutent rien, elles ne servent qu'à la checklist et au rapport.

## Politique de qualité obligatoire (R41–R43)

Une règle peut porter `when.projectToolsMissing: [ids...]`. Le gate vérifie alors, sur la racine du projet déduite du fichier édité, que chaque outil est **installé et configuré** (`src/quality.ts`). Si un outil manque, la règle s'applique et exige sa skill : `novahiz-format` pour Prettier, `novahiz-code-quality` pour ESLint et les outils spécifiques aux langues. Sans racine prouvable, la règle s'applique aussi (fail closed).

Chemin de réparation : `novahiz quality check` → `novahiz quality init` → commande d'install affichée → `novahiz format` → `novahiz format:check`. Sur projet neuf, `novahiz quality init --install` fait tout d'un coup. `NOVAHIZ_GATE_REPAIR=1` ne permet que l'installation, jamais d'éditer du code non formaté.

`novahiz quality init` écrit `.prettierrc.json`, `.prettierignore`, `.oxlintrc.json`, `.editorconfig` et `.novahiz/quality.json`. Les outils couverts sont Prettier, ESLint, oxlint, PHP-CS-Fixer, rustfmt, RuboCop, gofmt, Ruff, dart format et ktlint. oxlint couvre les fichiers `.ts/.tsx` que `typescript-eslint` ne peut pas analyser avec TypeScript 7.

## Sélection advisory par le modèle (correctif du 03/12/2026)

La classification reste déterministe. Le réécriveur de prompt intégré au plugin fournit le texte classifié. Le modèle peut ensuite **écarter une skill de roadmap advisory** si elle est sans rapport avec la tâche, en enregistrant un choix auditable :

1. `novahiz_skills_status({ prompt: <texte réécrit>, category, file, session })` renvoie l'empreinte du prompt, les skills exposées par `novahiz_skillpack`, les skills obligatoires, l'ensemble `proposed` (ce que la cible exige réellement) et la sélection courante.
2. `novahiz_skills_commit({ fingerprint, file, prompt, selected, dropped: [{ skill, reason }], session })` enregistre le choix. `selected` doit être non vide. Une skill exigée par une règle (sécurité, R18, design-craft) ne peut jamais figurer dans `dropped`. Avec `file`, la raison n'est exigée que pour les skills de l'ensemble `proposed` : l'omission silencieuse d'une skill réellement demandée reste refusée, les autres étapes de la roadmap n'ont pas à être justifiées. Sans `file`, la règle stricte s'applique (toute skill advisory omise doit figurer dans `dropped`). Le commit est rejeté s'il est future-daté ou contradictoire.
3. Le gate et le CLI lisent ce commit avec la même empreinte, la même session et les mêmes catégories. Le commit dure 12 heures ; il est ignoré dès que l'empreinte ou les catégories changent, et le verdict le dit (`commitState: expired | categories-changed`). **Sans commit valide, toutes les exigences déterministes restent actives** (fail-closed).

Le verdict porte alors `skill selection applied: N/M required skills kept, K advisory opt-out(s) recorded` dans ses `reasons`. Les skills obligatoires restent exigées même si le modèle les a omises de `selected`. Un commit d'une autre session, d'une autre empreinte ou périmé est ignoré.

`home` est un paramètre optionnel de ces outils et du gate (`skill-commit.json`) ; par défaut il vaut `NOVAHIZ_HOME` ou `~/.config/novahiz`.

## Sémantique de l'index (src/gate.ts, dépendances de `effective`)

```
index disponible ET skill absente de l'index  ->  unmatchedRequired + effective (fail-closed)
sinon                                          ->  effective
```

Trois conséquences à connaître :

1. Skill absente de l'index (`build/installed-skills.json`, écrit au dernier `sync`) : elle reste **exigée** (correctif du 03/12/2026) et le gate ajoute `required skill absent from index, still enforced: <skill> — run "novahiz skills sync" to realign` aux `reasons`. Le CLI l'imprime aussi en warning sur stderr.
2. Skill présente dans l'index mais absente du disque : elle reste exigée et rien ne peut la charger. Blocage jusqu'au prochain `sync`.
3. Index illisible : tout est exigé. Le gate devient plus strict, jamais plus laxiste.

## Lire un blocage

```json
{
  "allow": false,
  "missingSkills": ["novahiz-humanizer", "ui-slop-remover"],
  "indexMissing": false,
  "targets": [{
    "path": "...", "fileClass": "design", "roadmap": "design",
    "matchedRules": ["R13-design-craft"], "reasons": ["missing skill: novahiz-humanizer"]
  }]
}
```

`missingSkills` liste ce qu'il faut charger. `matchedRules` explique pourquoi. `roadmap` indique la catégorie qui a imposé le reste.

## Débloquer

Charger chaque skill manquante avec `skill({id})`. Le chargement est enregistré dans la session et le gate repasse. Une skill requise devenue introuvable signale une divergence index/disque : un `sync` les remet d'accord.

## Contournement

Le seul prévu par le code : `NOVAHIZ_GATE=off` (ou `0`, `false`, `no`, `disabled`) dans l'environnement. Le nom de la variable est codé en dur (le champ `gate.envEscape` de la config ne le redirige pas). L'utilisateur peut aussi demander explicitement de passer outre. Dans les deux cas, la dérogation se dit à voix haute et se rattrape après coup. Le jugement de l'agent n'est pas un contournement valide.

## Anti-patterns

- Charger une skill sans rapport pour faire taire le message.
- Éditer en contournant, puis régulariser plus tard.
- Supposer que l'édition est passée sans regarder `allow`.
- Oublier `sync` après avoir ajouté ou renommé une skill.
- Croire qu'une étape `edit` ou `verify` ne bloque pas : elle bloque dès qu'elle porte `requireSkills` et n'est pas optionnelle.
