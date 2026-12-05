# Novahiz : la boîte à outils de gouvernance des agents

> **Couche d'application sans dépendance pour les agents de code IA** — classe les prompts, attribue des roadmaps d'exécution, bloque les éditions non sûres tant que les bonnes skills ne sont pas chargées, et persiste les décisions d'une session à l'autre — tout cela de façon déterministe, sans appel de modèle.

39 catégories, 115 skills installées, 39 règles de gate, 10 serveurs MCP — tout déterministe, tout local, tout JSON. Ces chiffres évoluent : `novahiz check` affiche les comptages courants (relevé du 03/12/2026).

### Technologies couvertes par une skill propriétaire

| Domaine | Skills |
|---------|--------|
| Back-end PHP / JS | `novahiz-laravel`, `novahiz-php`, `novahiz-node` |
| Données | `novahiz-data` (Supabase, Prisma), `novahiz-postgres`, `novahiz-supabase` |
| Langages | `novahiz-python`, `novahiz-rust`, `novahiz-go`, `novahiz-dotnet` |
| Frameworks back-end | `novahiz-django`, `novahiz-fastapi`, `novahiz-rails` |
| Front-end | `novahiz-angular`, `novahiz-react` (Vite), `novahiz-nextjs`, `novahiz-svelte` |
| Bureau | `novahiz-desktop` — Windows, macOS et Linux (UIA / AX / AT-SPI) |

> **Version 0.16.3** — une seule commande installe tout : skills officiels et serveur Playwright MCP fournis dans le paquet, outils système (uv, Dart, adb) installés automatiquement dans le dossier de l'utilisateur, sans sudo. `novahiz update --all` rafraîchit ensuite l'ensemble. Un seul agent primaire (`novahiz`) réunit classification, exécution et orchestration ; `lea` couvre l'e-commerce / dropshipping.

```
┌──────────────────────────────────────────────────────────────────────────┐
│                                                                          │
│   PROMPT UTIL.  ──▶  CLASSIF.  ──▶  GATE  ──▶  SORTIE SÛRE              │
│                                                                          │
│   « Corrige le    3 catégories   2 skills       Édition bloquée          │
│     bug d'auth »  détectées      manquantes     tant que les            │
│                   exigées        skills ne sont pas chargées            │
│                                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## Comment se déroule une session

1. **Classifier** — chaque prompt est noté contre 39 catégories (mots-clés pondérés, aucun appel de modèle). Le résultat porte jusqu'à trois catégories, une principale, un niveau de confiance, un **tier** (`trivial` / `lite` / `full`), et les skills que le gate attendra.
2. **Roadmap** — la catégorie principale sélectionne une roadmap ordonnée, et le plugin injecte sa checklist dans la session : l'agent suit plan → clarify → tasks → analyse → implement → converge au lieu d'improviser un ordre.
3. **Gate sur chaque écriture** — les appels `edit` / `write` / `patch` / `bash` / `shell` sont vérifiés selon la classe de fichier, les règles actives, les skills de roadmap et le contenu (tokens de placeholder) : **allow** ou **block**, en local, sans appel de modèle dans le chemin de décision.
4. **Gate reload, pas une impasse** — un blocage nomme exactement les skills manquantes et la règle de retry : charger chacune, rejouer l'appel une seule fois. Une skill absente de l'index installé est signalée et reste **exigée** (fail-closed) depuis le correctif du 03/12/2026. `NOVAHIZ_GATE=off` est la seule soupape, et elle est bruyante.
5. **Vérifier et converger** — les roadmaps se terminent par des étapes `verify` qui exigent une preuve ; `novahiz-converge` note le code face à la demande d'origine et transforme chaque reste en étape traçable du ledger.
6. **Persister** — décisions, causes racines et prochaines étapes survivent à la session via la couche mémoire (ci-dessous), et `novahiz report` boucle la boucle avec un résumé de session.

```
 PROMPT ─▶ CLASSIFIER ─▶ ROADMAP ─▶ travail ─▶ GATE ─▶ allow ─▶ VERIFY ─▶ MEMORY
                 │                     ▲         │
                 └─ tier, skills ──────│         └─ block : charger les skills nommées, retry une fois
```

**39 catégories**, **115 skills installées**, **39 règles de gate**, **10 serveurs MCP** — dont R41–R43 qui imposent Prettier, ESLint et les formateurs par langue. Tout déterministe, tout local, tout JSON.

---

## Démarrage rapide

### Option 1 — npm (recommandé)

Un seul installateur, une seule commande : il détecte le système (`process.platform`, et `/etc/os-release` sous Linux) et adapte les chemins, le shell, le navigateur de vérification et les commandes système. Le CLI officiel OpenCode installé dans `~/.opencode/bin` est détecté même quand le shell courant ne l'a pas dans son `PATH` (cas typique sous WSL).

#### Windows

```bash
npm install -g novahiz
novahiz setup
novahiz doctor
```

#### Linux (Kali, Debian, Ubuntu, Fedora, Arch, Alpine) et macOS

```bash
npm install -g novahiz
novahiz setup
novahiz doctor
```

`npm install -g` pose le CLI. Le premier `novahiz` lancé termine le reste, en deux passes : le **core** (skills, plugin, agents, commands, config, catalogue — local, sans réseau ni sudo), puis les **extras** (providers et toolchain, MCP globaux dont Playwright, vault Obsidian, rafraîchissement npm). Une seule fois.

**Pourquoi au premier lancement et pas dans le postinstall ?** npm 11.16+ ne lance un script de lifecycle que si le paquet y est explicitement autorisé, et une installation globale n'a pas de `package.json` où l'inscrire : npm avertit (`npm warn allow-scripts novahiz`) et saute le script. Le CLI fait donc le même travail à son premier appel, ce qui fonctionne quelle que soit la version de npm. Pour que tout se passe pendant le `npm install` :

```bash
npm install -g --allow-scripts=novahiz novahiz
```

Variantes :

```bash
NOVAHIZ_NO_EXTRAS=1 novahiz doctor     # core seulement, aucun accès réseau
NOVAHIZ_AUTOINSTALL=0 novahiz doctor   # ni core ni extras
novahiz-install --extras               # rejouer les extras plus tard
```

> Piège : `npm install -g --allow-scripts=novahiz` **sans** le nom du paquet installe le dossier courant et échoue avec `ENOENT: package.json`. Le nom du paquet est obligatoire : `npm install -g --allow-scripts=novahiz novahiz`.

> **Dépendances système** : `uv`, le SDK Dart et `adb` sont téléchargés depuis des URLs épinglées, extraits dans `~/.local/lib/novahiz-tools` (ou `%LOCALAPPDATA%\Novahiz\tools` sous Windows), puis leurs exécutables sont copiés dans un dossier `bin` utilisateur ajouté au `PATH`. Aucun `sudo` et aucune modification du système : ces étapes sont automatiques et identiques sur Windows, Linux et macOS.

> **Navigateur** : Edge (`--browser=msedge`) sous Windows ; repli non-Chromium (`--browser=webkit`) sous Linux et macOS, avec un profil `--user-data-dir` persistant. Si WebKit ne démarre pas sur Linux, installer ses dépendances : `npx playwright install-deps webkit` (sudo requis sur Debian/Ubuntu). Le `doctor` valide le navigateur attendu selon la plateforme.

> **Node sans support TypeScript** : certains Node 24 (Kali WSL) sont compilés sans stripping de types. Le lanceur `novahiz` utilise toujours `dist/cli.js`, produit par `prepare`, sur les trois systèmes — aucun `--experimental-strip-types` n'est nécessaire.

Puis vérifiez :

```bash
novahiz doctor   # Santé : 17 checks (22 avec --deep)
novahiz classify "fix the auth bug"
```

### Option 2 — Depuis les sources

```bash
git clone https://github.com/novahiz/novahiz.git
cd novahiz
npm install            # `prepare` typecheck et build dist/
node ./install/install.mjs   # ajouter --yes pour accepter les valeurs détectées

# Vérifier
node ./dist/cli.js doctor
```

> Nécessite **Node.js >= 22.18**. L'installeur installe automatiquement le CLI d'opencode (`opencode-ai`) s'il est entièrement absent de la machine, sans bloquer.

---

## Une seule commande, tout installé

L'installateur 0.15.0 supprime les étapes manuelles et les téléchargements implicites au premier usage :

| Élément | Livraison | Mise à jour |
|---|---|---|
| 45 skills upstream (dart, flutter, expo, impeccable) | copiés depuis `skills/` du paquet, sans réseau | `novahiz update --all` |
| Serveur Playwright MCP 0.0.83 | `vendor/mcp/playwright/cli.js` dans le home, plus de paquet global | `novahiz update --all` |
| MCP locaux (search, docs, scheduler, gate, scan, git) | fichiers du paquet, aucun npm | avec le paquet |
| `uv`, SDK Dart, `adb` | téléchargement épinglé vers un dossier utilisateur, `PATH` persisté | `novahiz update --all` (forcer) |

`novahiz setup` (ou le premier `novahiz` après `npm install -g novahiz`) suffit. Sur Linux et macOS, le navigateur WebKit et ses bibliothèques sont installés depuis la copie locale de Playwright ; l'installation des bibliothèques peut demander un mot de passe système si votre distribution l'exige. `novahiz update --all` enchaîne la mise à jour du paquet npm, la resynchronisation du home, le rafraîchissement des skills et l'installation forcée des outils.

---

## Agents livrés

Deux agents sont fournis pour opencode :

| Agent | Rôle |
|-------|------|
| `novahiz` | Agent primaire unique : classification, skills, gate et délégation aux trois workers sanctionnés. |
| `lea` | E-commerce et dropshipping en français : recherche produit, marges, fournisseurs, fiches et campagnes. |

Configuration, permissions et règles de comportement : [docs/AGENTS.md](docs/AGENTS.md).

---

## Le classifier

Chaque prompt utilisateur passe par le classifier. Il note les mots-clés pondérés contre 39 catégories et retient les meilleurs matchs. Un nom de framework pèse 4, ce qui évite qu'un mot générique comme « composant » fasse passer une tâche React pour du design.

```mermaid
flowchart LR
    A[Prompt utilisateur] --> B[Folding du texte<br/>minuscules + suppression des accents]
    B --> C{Scoring pondéré<br/>poids par mot-clé<br/>framework=4, tech=2-3}
    C --> D[Classement par score + priorité]
    D --> E[Top 3 des catégories]
    E --> F[Catégorie principale<br/>détermine la roadmap]
    F --> G[Skills requises<br/>union de toutes les catégories]
    F --> H[Skills appliquées<br/>principale seulement — le gate bloque si absente]
```

**Exemple :**

| Prompt | Catégorie principale | Confiance | Skills requises |
|--------|----------------------|-----------|-----------------|
| "fix the auth bug" | `debug` | 0.60 | novahiz-plan, novahiz-analyse, novahiz-implement, novahiz-converge |
| "add a landing page" | `design-ui` | 0.50 | novahiz-humanizer, ui-slop-remover |
| "create supabase migration" | `database-supabase` | 0.60 | novahiz-supabase, novahiz-postgres, novahiz-plan, novahiz-implement |

---

## Le gate

Le gate est le mécanisme d'application. Il inspecte chaque édition de fichier et décide : **allow** ou **block**.

```mermaid
flowchart TD
    A[Appel outil : edit / write / patch] --> B[Détection de la classe de fichier]
    B --> C{Correspondance des règles}
    
    C --> D[R13/R14 : prompt design-ui ou fichier style ?<br/>exiger humanizer + ui-slop + ui-craft + impeccable]
    C --> F[R3 : prompt ou chemin Supabase ?<br/>exiger novahiz-supabase + postgres]
    C --> G[R4 : prompt navigateur ?<br/>exiger novahiz-browser]
    C --> H[R20 : vérification d'app de bureau ?<br/>exiger novahiz-desktop]
    C --> P[R21..R35 : langage ou framework nommé<br/>exiger sa skill propriétaire]
    
    D --> I{Application de la roadmap<br/>étapes non optionnelles}
    F --> I
    G --> I
    H --> I
    P --> I
    
    I --> J{Détection de placeholder<br/>tokens TODO / FIXME / placeholder}
    
    J --> K["Vérif. des skills installées<br/>(manquante → signalée, non bloquée)"]
    J --> L["Vérif. des skills chargées<br/>(manquante → BLOQUÉE)"]
    
    K --> M{Toutes chargées ?}
    L --> M
    
    M -->|Oui| N[✅ Édition autorisée]
    M -->|Non| O[❌ Édition bloquée<br/>liste des skills manquantes]
```

### Classes de fichiers

| Classe | Extensions |
|--------|-----------|
| `code` | `.ts`, `.tsx`, `.js`, `.jsx`, `.py`, `.go`, `.rs`, `.java`, `.kt`, `.swift`, `.php`, `.dart`, `.rb` |
| `design` | `.css`, `.scss`, `.html`, `.vue`, `.svelte`, `.astro` |
| `text` | `.md`, `.txt`, `.rst` |
| `config` | `.json`, `.yaml`, `.yml`, `.toml` |
| `data` | `.csv`, `.sql`, `.db` |

### Règles du gate

| Règle | Se déclenche sur | Exige |
|-------|------------------|-------|
| R3-supabase | Un chemin Supabase ou un prompt Supabase | novahiz-supabase, novahiz-postgres |
| R4-playwright | Une catégorie prompt navigateur, ou un chemin de test navigateur (`**/*.spec.ts`, `**/e2e/**`, `**/playwright/**`, …) | novahiz-browser |
| R7-assessment | Un prompt d'assessment | novahiz-assess-intake, -research, -define, -shape, -decide |
| R8-docs | Une édition sous `novahiz-docs/**/*.md` | novahiz-docs |
| R9-code-review | Un prompt de review ou un fichier de code en review | novahiz-code-review |
| R11-accessibility | Un prompt design-ui | novahiz-wcag-audit |
| R12-web-extract | Un prompt de recherche | novahiz-web-extract |
| R13-design-craft | Un prompt design-ui ou un fichier style (css/scss/less/html) | novahiz-humanizer, ui-slop-remover, ui-craft-rules |
| R14-impeccable | Un prompt design-ui ou un fichier style (css/scss/less/html) | impeccable |
| R19-web-performance | Un prompt de performance (lenteur, Lighthouse, Core Web Vitals) | novahiz-webperf-audit |
| R20-desktop | Une vérification d'application de bureau (Electron, TUI, fenêtre native) | novahiz-desktop |
| R21-laravel … R24-data | Laravel, PHP, Node/Express, Prisma/Supabase côté données | novahiz-laravel, novahiz-php, novahiz-node, novahiz-data |
| R25-python … R28-go | Python, Django, Rust, Go | novahiz-python, novahiz-django, novahiz-rust, novahiz-go |
| R29-angular … R35-fastapi | Angular, React/Vite, Next.js, Svelte, .NET, Rails, FastAPI | la skill propriétaire correspondante |

Les noms de framework pèsent 4 dans le scoring : « ajoute un composant react pour le dashboard » classe `react`, pas `design-ui`. Un audit du 2026-11-30 a vérifié l'absence de doublon de skill et corrigé ce cas précis.

`novahiz-humanizer` et `ui-slop-remover` ne sont exigées que sur les tâches de design frontend (R13) ; `impeccable` se charge de la même façon (R14) pour garder les playbooks shape, critique, audit, harden et polish accessibles, et la roadmap design-ui porte une étape de vérification `impeccable detect` déterministe avant ship. `novahiz init` et `novahiz doctor` affichent les fichiers de contexte `PRODUCT.md` / `DESIGN.md` d'impeccable en lignes advisory.

Le pipeline (plan, clarify, analyse, implement, converge) n'est plus une règle : il vient des étapes non optionnelles de la roadmap de la catégorie principale, quel que soit leur `kind` (`skill`, `edit`, `verify`, `advisory`). Une seule source de vérité, donc le bloc affiché et le gate ne peuvent plus diverger sur ce point.

Les commandes shell prouvées en lecture seule (`git status`, `git log`, `git diff`, `ls`, `Get-ChildItem`, `Get-Content`, `rg`, `Select-String`, …) sont exemptées avant toute règle ou roadmap. Dès qu'une commande chaîne, redirige, substitue ou porte un flag d'écriture, l'exemption tombe et le gate s'applique normalement.

### Gate reload

Un blocage n'est jamais une impasse. Le refus embarque une recette GATE RELOAD : charger chaque skill nommée via le loader, puis rejouer l'appel exact une fois — aucun outil alternatif, aucune écriture shell, aucun contournement d'édition. Si les mêmes skills sont de nouveau signalées manquantes, le chargement n'a pas été enregistré : exécuter `novahiz doctor`, signaler honnêtement, et s'arrêter. La seule dérogation sanctionnée est `NOVAHIZ_GATE=off` (voir Configuration), déclarée à voix haute.

Une skill requise absente de l'index installé n'est jamais appliquée silencieusement : le gate ajoute `required skill not in index, not enforced — run novahiz sync to realign` à ses raisons au lieu de bloquer pour toujours. Un index illisible rend le gate plus strict, jamais plus laxiste.

---

## Roadmaps

Chaque catégorie possède une roadmap d'exécution ordonnée. Le gate applique les étapes `skill` non optionnelles.

### Le pipeline en six étapes

Huit catégories (`code`, `debug`, `browser`, `design-ui`, `database-supabase`, `planning`, `devops`, `data`) partagent un pipeline — et les étapes 1 à 4 n'écrivent aucun fichier d'application : elles produisent un plan et des décisions :

| # | Étape | Skill | Produit |
|---|-------|-------|---------|
| 1 | Plan | `novahiz-plan` | direction, périmètre, ordre des dépendances, stratégie de découpe, risques |
| 2 | Clarify | `novahiz-clarify` | les questions ouvertes, répondues, et les décisions qu'elles figent |
| 3 | Tasks | `novahiz-task` | des tâches atomiques, chacune avec critères d'acceptation et preuve |
| 4 | Analyse | `novahiz-analyse` | les fichiers et symboles qui portent la logique, et les inconnues |
| 5 | Implement | `novahiz-implement` | des incréments qui laissent le système fonctionnel |
| 6 | Converge | `novahiz-converge` | l'écart entre intention et code, en tâches restantes traçables |

Clarify renvoie le travail au plan quand une réponse change l'architecture ; converge le renvoie aux tâches quand il trouve un écart. `flutter` et `expo` gardent les six mêmes étapes et insèrent leurs skills qualité autour d'implement. Le **tier** du classifier filtre la suite : `trivial` n'exécute presque rien, `lite` garde implement et converge, `full` parcourt toute la roadmap. Référence complète : [docs/ROADMAPS.md](docs/ROADMAPS.md).

La roadmap `design-ui` porte en plus la couverture totale du playbook Impeccable : 23 étapes `skill` optionnelles couvrant l'intégralité des commandes officielles (`init`, `document`, `shape`, `critique`, ciblées `layout` → `generate`, `audit`, `harden`, `polish`, boucle `detect → verify`), avec les libellés des descriptions publiées sur [impeccable.style/cheatsheet](https://impeccable.style/cheatsheet). Elles forment une checklist pour l'agent ; l'application des règles design reste portée par `R14-impeccable`. `impeccable-live` est volontairement hors roadmap (session navigateur en direct, pas un chemin de code).

```mermaid
flowchart LR
    subgraph "Fonctionnalité (code)"
        A1[advisory: Comprendre] --> A2[skill: Plan]
        A2 --> A3[skill: Analyse]
        A3 --> A4[skill: Implement]
        A4 --> A5[skill: Converge]
        A5 --> A6[verify: Vérifier]
    end
    
    subgraph "Correctif (debug)"
        B1[advisory: Reproduire] --> B2[advisory: Isoler]
        B2 --> B3[skill: Plan]
        B3 --> B4[skill: Analyse]
        B4 --> B5[skill: Implement]
        B5 --> B6[skill: Converge]
        B6 --> B7[advisory: Prévenir]
    end
    
    subgraph "Schéma (database-supabase)"
        C1[skill: Plan] --> C2[skill: Clarify]
        C2 --> C3[skill: Inspecter]
        C3 --> C4[skill: Charger supabase]
        C4 --> C5[skill: Implement]
        C5 --> C6[skill: Security]
        C6 --> C7[skill: Converge]
    end

    subgraph "Stacks propriétaires (langages et frameworks)"
        D1[skill: Lire les versions réelles] --> D2[advisory: Implémenter]
        D2 --> D3[verify: Exécuter la commande de preuve]
    end
```

| Type d'étape | Ce que ça veut dire | Comportement du gate |
|--------------|---------------------|----------------------|
| `skill` | Charger une skill avant de continuer | **Bloque** si la skill n'est pas chargée |
| `edit` | Modifier le code | Autorisé |
| `verify` | Vérifier que le travail est correct | **Bloque** si l'étape porte une skill requise, sinon advisory |
| `advisory` | Informatif | Ne bloque jamais |

---

## Ledger de tâches

Pour un travail qui dépasse quelques étapes, le ledger conserve le plan dans SQLite plutôt que dans la conversation.

```mermaid
flowchart TD
    A["task new 'Ajouter export CSV'"] --> B[Créer tâche + todos depuis la roadmap]
    B --> C[Dispatch des work packets]
    C --> D[Chaque packet = un todo<br/>propriété exclusive de fichiers]
    D --> E[L'agent travaille les todos]
    E --> F{Cadence de review<br/>tous les N éditions}
    F -->|N atteint| G[Forcer une étape de review<br/>réconcilier le plan]
    F -->|N pas atteint| E
    G --> E
    E --> H[Tous les todos faits]
    H --> I[Tâche terminée]
```

- **Propriété exclusive des fichiers** — deux work packets ne peuvent pas éditer le même fichier
- **Budget d'itération** — chaque todo a un max (par défaut : 12) avant escalade
- **Cadence de review** — review forcée après 3 éditions de fichiers détenus par un todo ou 2 todos complétés (les éditions hors du projet de la tâche ou hors du périmètre d'un todo ne comptent pas)
- **Preuve obligatoire** — les étapes verify exigent une évidence avant complétion
- **Snapshots** — chaque écriture du ledger laisse un point de restauration ; `novahiz snap list / diff / restore` et les tools MCP `snap_log`, `snap_status`, `snap_diff`, `snap_restore` les lisent ou les rétablissent en place, sans jamais remplacer le fichier

---

## Mémoire

La mémoire de session est un système à deux couches : un espace de travail borné et lisible par la machine, et un carnet lisible par l'humain écrit en double.

| Couche | Où | Comportement |
|--------|----|--------------|
| Slots de session | `project-memory/` sous la racine du projet | `index.json` + slots de taille fixe, compact → archive → rotation |
| Carnet | `MEMORY.md` + page Obsidian | double écriture en fin de tâche ; le dossier du vault vient de `_meta/routing.md` |

### Slots de session — `project-memory/`

- Vit sous la racine du projet : `index.json` plus `slots/`, et `novahiz init` le sème avec un slot de base. La racine est résolue une seule fois (`resolveMemoryDir`) : on peut passer la racine du projet **ou** le dossier mémoire lui-même, l'ancien layout (`index.json` + `slots/`) est accepté tel quel, un chemin hors du projet **dégrade** vers la mémoire du projet (`degraded: true`, jamais d'écriture hors workspace) — et chaque réponse `memory_*` écho le `root` réellement utilisé. Verrou pris trop longtemps → mise en file `.pending` rejouée au prochain appel ; slot illisible → exclu avec `warnings`. La mémoire ne bloque jamais la session.
- Slots de taille fixe (**8000 caractères / 200 lignes**) : un slot plein est compacté, archivé, remplacé — mais jamais à l'aveugle : la copie complète part d'abord dans `slots/archive/<id>-precompact-<ts>.md` (réponse `archivedTo`) et les titres `## ` du fold sont démotés en puces pour que le reparse n'avale rien. La mémoire reste bornée **et** intacte quelle que soit la durée du projet.
- Les outils MCP l'opèrent : `memory_init`, `memory_list`, `memory_get` (trace `last_read`, donnée d'entrée du decay), `memory_search` (shortlist via l'index SQLite FTS5 de `novahiz.sqlite` — index **dérivé**, `engine: "fts"`, repli automatique sur le scan fichiers en `engine: "files"` — puis classement IDF existant, scores 0..1 inchangés), `memory_write` (append et rotation), `memory_update`, `memory_archive`, `memory_rebuild` (réindexe depuis le markdown, hors archives, **et** régénère l'index FTS5).
- Hygiène par la CLI, **dry-run par défaut** (`--apply` exécute, GC = archiver, jamais détruire) : `novahiz memory status | clean | prune` — verrous périmés, échecs `.pending`, fragments `.tmp`, doublons inter-slots (Resume + Détails identiques → le plus récent archivé), orphelins/fantômes, archives au-delà de `--retention` (déplacées vers `slots/archive/retention/`, contenu intact) et slots **jamais lus** depuis `--decay` jours ; `--days` compte la dernière *utilisation* (une lecture récente prolonge la vie). Le banc `npm run bench` mesure le chemin : fold sans cache → fold+cache → FTS+cache.
- C'est ici que vont décisions, causes racines et prochaines étapes quand une tâche complexe se termine.
- `novahiz doctor` vérifie à la fois la racine mémoire et les outils mémoire.

### Identifiants — `novahiz credentials`

Les clés API et les identifiants du client sont répartis sur deux supports, et c'est volontaire : le contenu d'un slot mémoire part dans le prompt à chaque session.

| Couche | Où | Contenu |
|--------|----|---------|
| Index | slot mémoire tagué `credentials` | provider, nom des champs, variable d'environnement, compte, date — **jamais de valeur** |
| Coffre | `project-memory/.credentials.vault.json` | valeurs chiffrées AES-256-GCM, clé maître `~/.novahiz/credential-key` (0600) |

- `novahiz credentials set <provider> <champ>` enregistre une valeur : `--value`, `--stdin`, ou saisie masquée dans le terminal. L'index mémoire est réécrit dans la foulée.
- L'index se maintient seul : `novahiz init` crée le slot même sans coffre, `list`/`get`/`doctor` le resynchronisent à la lecture, et le hook de prompt compare le corps du slot au sceau du coffre (`Coffre: <horodatage>`) pour ne relancer `credentials index` que si les deux divergent. Aucune commande à taper.
- `list` et `get` n'affichent qu'un aperçu masqué. La valeur en clair exige `--reveal`, et chaque révélation côté agent est tracée dans `project-memory/.credentials-audit.log`.
- Le plugin injecte le bloc `[Novahiz credentials]` à chaque prompt, tant qu'un slot tagué existe : l'agent sait ce qui est déjà disponible avant de demander quoi que ce soit. La valeur ne quitte le coffre que par `credentials_reveal` (`confirm: true`).
- `export` écrit un `.env.local` que l'application lit ; `doctor` contrôle la clé, le déchiffrement, la fraîcheur de l'index et la présence de `project-memory/` dans `.gitignore`. `destroy --force` supprime le coffre.
- Ce que le chiffrement protège : une fuite par git, par prompt, par grep, par sauvegarde du workspace. Ce qu'il ne protège pas : un attaquant qui exécute déjà du code sous ton compte, puisque la clé est à côté du coffre. Ce compromis est écrit dans `src/credentials.ts`.

### Double écriture — `MEMORY.md` + vault

La skill `novahiz-memory` écrit l'état de clôture d'une tâche à deux endroits à la fois :

| Support | Destination |
|---------|-------------|
| Projet | `MEMORY.md` à la racine — ce qui marche maintenant, ce qui a changé, ce qui reste ouvert |
| Vault | une page Obsidian — dossier choisi **uniquement** par la table de routage `_meta/routing.md` |

Règles : frontmatter obligatoire (title, category, tags, sources, created, updated, summary), `[[wikilinks]]` depuis la taxonomie, et enrichir la page existante au lieu d'en créer une seconde. Routage ambigu → demander, jamais deviner.

### Mémoire globale du harnais — `~/.config/opencode/memory/`

Trois mémoires, trois racines : `project-memory/` porte le code d'un dépôt, le vault Obsidian porte les notes durables, et cette dernière porte **l'utilisateur lui-même** — qui il est, ce qu'il demande, comment il travaille. C'est la seule qui suive d'un projet à l'autre, donc celle qui évite de redemander les mêmes préférences dans chaque dépôt.

- **Fichiers** : `profile.md`, `preferences.md`, `projects.md`, `journal.md`, plus `index.md` **généré**. Racine résolue dans l'ordre `NOVAHIZ_GLOBAL_MEMORY`, `OPENCODE_CONFIG_DIR/memory`, `XDG_CONFIG_HOME/opencode/memory`, `~/.config/opencode/memory` — même precedence que `opencodeConfigDir()`, pour que la CLI et l'installateur ne créent jamais deux dossiers.
- **Commande** : `novahiz memory global <init|status|write|rotate|index>`. Écriture en append seul, entrées de journal horodatées, `status` signale `journalNeedsRotation`, `rotate` déplace le débord vers `journal-archive/` **sans jamais supprimer** et conserve l'en-tête du journal.
- **Injection à coût constant** : `index.md` est listé dans le tableau `instructions` de `opencode.jsonc`, donc chaque session de chaque projet le charge et le recharge automatiquement à chaque écriture. Le sommaire est déterministe et **plafonné à 60 lignes** — la mémoire s'enrichit sans faire grossir le contexte.
- **Survit aux mises à jour** : `reconcileGlobalMemory()` ajoute `memory/index.md` à `instructions` sur une config déjà installée, sans réécrire le reste ni toucher à un fichier commenté en JSONC, et l'installateur seme le dossier via `memory global init` (idempotent : une mémoire nourrie n'est jamais écrasée).
- **Limiter** : ni jeton, ni mot de passe — c'est le coffre d'identifiants chiffrés qui s'en charge.

---

## Économie de tokens

Deux pièces complémentaires : la session consomme moins sans perdre en puissance.

**Skill `token-economy`** — les règles côté agent : lire le plus petit extrait qui répond (`grep`/`glob` avant `read`, `offset`/`limit`), grouper les appels indépendants, déléguer l'exploration à un sous-agent, répondre en chemins plutôt qu'en recopies. Garde-fou écrit dans la skill : on n'économise jamais sur les preuves, les tests, les messages d'erreur qu'on débogue, ni sur le code qu'on doit éditer exactement.

**Plugin `novahiz-token-economy`** — le côté harness, **opt-in** : tant que `NOVAHIZ_TOKEN_ECONOMY=1` n'est pas posé, il ne fait rien.

- tronque la tête des sorties d'outils de logs (`shell`, `grep`, `webfetch`, ...) au-delà de 120 lignes / 16 Ko — `NOVAHIZ_TE_MAX_LINES`, `NOVAHIZ_TE_MAX_BYTES`, `NOVAHIZ_TE_TOOLS` ;
- écrit la sortie complète dans `<NOVAHIZ_HOME>/tmp/tool-output/` et termine par le chemin à relire, pour que le modèle greppe le fichier au lieu de relancer la commande ;
- `read`, `edit`, `write`, `skill` et les outils de mémoire ne sont jamais touchés, et la moindre erreur du plugin laisse passer le résultat (`fail-open`).

`/novahiz-tokens` affiche dans la session les octets et tokens économisés, sans appel modèle. `novahiz tokens` donne l'autre compteur (économies du gate et de la mémoire, base locale). Détail : [docs/TOKENS.md](docs/TOKENS.md).

---

## Skills installées

Novahiz livre 115 skills installées au total — le cœur du dépôt, plus les packs officiels installés par défaut au setup :

| Catégorie | Skills | Objectif |
|-----------|--------|----------|
| `code` | novahiz-code-review, code-standards, openapi-mcp-server, ... | Qualité du code, patterns, architecture |
| `debug` | novahiz-analyse, ... | Analyse de cause racine |
| `review` | novahiz-code-review, novahiz-delta-review, ... | Review structurée, rayon d'impact |
| `database-supabase` | novahiz-postgres, novahiz-supabase, ... | Schéma, RLS, migrations, optimisation |
| `design-ui` | novahiz-humanizer, ui-slop-remover, ui-craft-rules, apple-ui-audit, ... | UI/UX, hiérarchie visuelle, feel natif |
| `docs-writing` | ... | Prose, copy marketing, dé-IA du texte |
| `browser` | novahiz-browser, browser-session, novahiz-web-extract, ... | Automatisation web, captures, extraction |
| `performance` | novahiz-webperf-audit, ... | 31 règles de vitesse, classement par rentabilité, mesure avant/après |
| `audit` | novahiz-security, package-risk-audit, llm-threat-review, ... | Sécurité, conformité, vulnérabilités |
| `expo` | expo-overview, expo-router, expo-module, expo-dev-client, ... | Expo / React Native : routes, modules natifs, builds |
| `devops` | novahiz-release, novahiz-init, ... | Releases versionnées, onboarding, installation |

Le décompte exact se relit à tout moment : `novahiz sync` (index) et `novahiz doctor` (ligne `Referenced skills`). `npx novahiz skills --all` donne la liste complète.

> Les skills `eas-*` (workflows, stores, hosting, observe, update) sont des packs **payants** upstream : elles ne sont pas installées par défaut et `novahiz doctor` les exclut de `Referenced skills` par conception.

---

## Providers

Novahiz auto-enregistre les serveurs MCP externes selon la catégorie du prompt :

| Provider | Package | Licence | Catégories |
|----------|---------|---------|------------|
| novahiz-docs | `mcp/novahiz-docs/index.mjs` (local) | Apache-2.0 | code |
| novahiz-search | `mcp/lodestone/index.mjs` (local, zéro dépendance) | Apache-2.0 | code, review |
| novahiz-core | local (`mcp/novahiz-tools`) | Apache-2.0 | code, planning |
| novahiz-gate | local (`mcp/novahiz-gate`) | Apache-2.0 | code, planning |
| novahiz-scan | `mcp/argus/src/cli.mjs` (local) | MIT | audit |
| playwright | `@playwright/mcp` | Apache-2.0 | browser, design-ui |
| novahiz-scheduler | `mcp/clepsydre/index.mjs` (local, zéro dépendance) | Apache-2.0 | devops |
| dart | `dart mcp-server` (Dart SDK) | BSD-3-Clause | code, debug, design-ui, flutter |

Packs de skills (maintenant **vendorés** dans `skills/` et copiés au setup sans réseau ; `novahiz update --all` les rafraîchit depuis l'amont) : [`flutter/skills`](https://github.com/flutter/skills) (10 skills), `dart-lang/skills` (15 skills), `expo/skills` (19 skills, le groupe `expo-*` seulement ; les services payants `eas-*` exclus), `pbakaus/impeccable` (1 skill). Provenance et licences : [skills/UPSTREAM-NOTICE.md](skills/UPSTREAM-NOTICE.md).

**`git` est requis** par le CLI officiel des skills : sans lui, l'installation des packs échoue silencieusement et les skills manquent au premier lancement. `novahiz doctor` le nomme (ligne `git (skill packs)`).

### Installer, puis mettre à jour : deux étapes distinctes

`deps --install` ne **remplit que les trous**. Dès qu'un pack est présent, sa commande d'installation est écartée (marqueur `installedWhen` satisfait) — sinon une seconde passe réinstallerait inutilement 45 skills. Conséquence directe : **cette même commande ne peut jamais rafraîchir un pack déjà installé.**

```
novahiz deps --install          # installe ce qui manque (packs absents)
novahiz deps --install --update # rafraîchit tout depuis upstream
```

`--update` exécute la commande `update` déclarée par chaque provider — pour le CLI des skills, la sous-commande officielle `skills update -g -y`, qui parcourt les quatre sources (dart, flutter, expo, impeccable) en une passe. Contrairement à l'installation, **elle n'est jamais écartée** : rafraîchir un pack à jour est exactement le travail demandé.

`/novahiz-skills-update` enchaîne les deux. Chaque plan porte `step: "update"` et, quand une même commande couvre plusieurs packs, la liste `covers` — on ne peut donc pas confondre un pack écarté et un pack mis à jour. Voir [docs/PROVIDERS.md](docs/PROVIDERS.md).

Dépôts upstream et provenance complète des providers MCP et plugins opencode : [docs/PROVIDERS.md](docs/PROVIDERS.md), [docs/HARNESSES.md](docs/HARNESSES.md), [NOTICE.md](NOTICE.md).

> Note : les fichiers de `docs/` restent en anglais.

---

## Configuration

```bash
# Désactiver le gate (soupape d'urgence)
NOVAHIZ_GATE=off npx opencode

# Surcharger le répertoire home
NOVAHIZ_HOME=/path/to/novahiz npx novahiz doctor

# Forcer la version de node
NOVAHIZ_NODE=/usr/local/bin/node npx novahiz doctor
```

Voir [docs/CONFIGURATION.md](docs/CONFIGURATION.md) pour toutes les options.

---

## Commandes

| Commande | Objectif |
|----------|----------|
| `novahiz init` | Installation en une passe |
| `novahiz doctor` | Diagnostic de santé (21 contrôles, 26 avec `--deep`) |
| `novahiz status` | Classification + état du gate actuels |
| `novahiz classify <text>` | Classer un prompt |
| `novahiz gate` | Vérifier si une édition est autorisée |
| `novahiz task new <title>` | Démarrer une tâche suivie |
| `novahiz task status` | Avancement de la tâche |
| `novahiz task done <id>` | Marquer un todo complété |
| `novahiz resume --session <id>` | Recharger l'état réel après un redémarrage : skills, classification, tâche, claims, preuves |
| `novahiz verify <nom>` | Exécuter une commande déclarée dans `.novahiz/verify.json` et enregistrer la preuve (code, sortie, empreinte) |
| `novahiz skillpack --category <id>` | Carte compacte d'une catégorie (une ligne par skill) avant de payer leur chargement |
| `novahiz dev doctor` | Environnement de dev : ports qui écoutent sans répondre, cache `.next`, accès aux polices |
| `novahiz secrets scan` | Chercher des identifiants fuités dans `tmp/`, `logs/` et les preuves — sortie masquée |
| `novahiz credentials <sub>` | Coffre chiffré des identifiants (`init` / `set` / `list` / `get` / `remove` / `index` / `export` / `doctor`) — `--reveal` pour afficher une valeur |
| `novahiz render --url <url>` | Faits vérifiables du HTML servi : titres, `alt` manquants, labels, `tabindex`, ids dupliqués |
| `novahiz backup <sub>` | Snapshots SHA-256 de la maison (`create` / `list` / `verify` / `restore`) |
| `novahiz evolution <sub>` | Registre append-only des changements, chaîné par hash (`append` / `list` / `verify`) |
| `novahiz manifest <sub>` | Empreintes de référence des fichiers du système (`sync` / `diff`) |
| `novahiz improve <sub>` | Propositions mesurées, jamais appliquées seules (`scan` / `list` / `show` / `dismiss` / `apply`) |
| `novahiz repair [--apply]` | Réparations sur liste blanche (index, sessions périmées, baseline), revérifiées après coup |
| `novahiz commit <message> --files a,b` | Commiter uniquement ces chemins, et vérifier que rien d'autre n'est entré |
| `novahiz snap <sub>` | Snapshots versionnés du ledger (`save` / `list` / `diff` / `restore`) |
| `novahiz graph <sub>` | Graphe de code du workspace (`build` / `find` / `trace` / `api` / `map` / `fresh`) — le nôtre, en processus, sans binaire externe ([docs/GRAPH.md](docs/GRAPH.md)) |
| `novahiz memory <sub>` | Hygiène de la mémoire projet (`status` / `clean` / `prune`) — dry-run par défaut, `--apply` pour exécuter ; `prune` archive, rien n'est supprimé |
| `novahiz memory global <sub>` | Mémoire globale du harnais (`init` / `status` / `write` / `rotate` / `index`) — append seul, rotation plafonnée vers `journal-archive/`, `index` régénère le sommaire injecté |
| `novahiz shortcuts` | Ledger des raccourcis `shortcut: <limite>, <quand migrer>` — `--format json`, `--apply` écrit `.novahiz/shortcuts.json`, `--include-tests` réintègre les fixtures ; capturé automatiquement à chaque clôture de todo |
| `novahiz report` | Rapport de session |
| `novahiz skills` | Lister les skills chargées ou disponibles |
| `novahiz catalog <query>` | Chercher dans le catalogue de skills |
| `novahiz roadmap` | Afficher la roadmap d'exécution |
| `novahiz dispatch` | Générer des work packets |
| `novahiz sync` | Reconstruire l'index des skills installées |
| `novahiz deps --install [--update]` | Installer les packs de skills manquants, ou les rafraîchir tous avec `--update` (voir [Providers](#providers)) |
| `novahiz clean` | Supprimer les vieux logs |
| `novahiz upgrade` | Mise à jour du paquet uniquement |
| `novahiz update --all` | Paquet + skills + MCP + outils système, en une commande |
| `novahiz version` | Afficher la version |

Voir [docs/CLI.md](docs/CLI.md) pour la référence complète — commandes, flags, fichiers lus et codes de sortie — et `novahiz --help` pour la liste du jour.

---

## Documentation

| Fichier | Sujet |
|---------|-------|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Design système, composants, flux de données |
| [docs/CLASSIFICATION.md](docs/CLASSIFICATION.md) | Fonctionnement du classifier |
| [docs/GATE.md](docs/GATE.md) | Règles du gate, classes de fichiers, application |
| [docs/CATALOG.md](docs/CATALOG.md) | Catégories, règles, providers, overrides |
| [docs/PLUGIN.md](docs/PLUGIN.md) | Cycle de vie du plugin opencode |
| [docs/CLI.md](docs/CLI.md) | Référence des commandes CLI |
| [docs/CONFIGURATION.md](docs/CONFIGURATION.md) | Fichiers de config et variables d'env |
| [docs/EXECUTION.md](docs/EXECUTION.md) | Ledger de tâches, todos, dispatch |
| [docs/PROVIDERS.md](docs/PROVIDERS.md) | Serveurs MCP et packs de skills |
| [docs/INSTALL.md](docs/INSTALL.md) | Installation et configuration |
| [docs/ROADMAPS.md](docs/ROADMAPS.md) | Roadmaps d'exécution |
| [docs/RULES.md](docs/RULES.md) | Référence des règles du gate |
| [docs/CONSTITUTION.md](docs/CONSTITUTION.md) | Principes du projet |
| [docs/HARNESSES.md](docs/HARNESSES.md) | Guide des adaptateurs de harness |
| [docs/AGENTS.md](docs/AGENTS.md) | Agents livrés : configuration et comportement |
| [docs/TOKENS.md](docs/TOKENS.md) | Diagnostics de tokens |

---

## Philosophie

Novahiz traite les skills comme des **serrures** et le prompt comme une **clé**. Le classifier détermine quelles serrures existent. Le gate vérifie que vous avez les bonnes clés chargées. Pas de clé, pas d'édition.

Tout est local, déterministe et JSON. Aucun appel cloud. Aucune inférence de modèle dans le chemin de décision. Même prompt + même config = même résultat, à chaque fois.

---

## Vérification et preuve

Une affirmation se prouve avec une commande, pas avec une phrase.

- `novahiz verify <nom> [--expect "texte"]` exécute une commande déclarée dans `.novahiz/verify.json` et enregistre ce qui s'est réellement passé : code de sortie, extrait de sortie, durée, empreinte. Le nom seul ne suffit pas à inventer un shell.
- `novahiz docs verify` rejoue les affirmations marquées `<!-- verify: <nom> -->` dans `PRODUCT.md`, `DESIGN.md`, `SOURCES.md`, `README.md` et `novahiz-docs/`. Verdicts : `ok`, `failed`, `unknown`.
- **Convention de code de sortie** : `3` signifie **mesure impossible** (service injoignable, réseau coupé). Le verdict devient `unknown`, jamais `failed`. Rouge veut dire « le document est faux », pas « le réseau a clignoté ». `2` reste réservé à une erreur d'usage du script.

```json
{ "commands": { "tests": "npm test", "typecheck": "npx tsc --noEmit" } }
```

---

## Licence

Apache-2.0
