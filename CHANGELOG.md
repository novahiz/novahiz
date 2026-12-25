# Changelog

All notable changes to Novahiz are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.32.0] - 2026-12-25

### Added

- **Creative Director** (`creative-director`, sous-agent déployé sur les trois harnais) et doctrine `novahiz-creative-direction` : analyse en six couches d'une vidéo de référence (éclairage, caméra, animation, montage, son, implémentation technique), extraction de **20 à 30 captures horodatées**, `VIDEO.md` en niveaux séparant observations et inférences, création d'un skill de style propriétaire réutilisable, et questions pointues quand les spécifications de rendu manquent.
- **Brief de production complet adaptatif dans Novahiz Studio** : `novahiz_studio_brief_start`, `novahiz_studio_brief_answer`, `novahiz_studio_brief_get`. 30 questions (22 obligatoires) avec justification, 8 relances déclenchées par les réponses (adjectifs vagues, objectifs multiples, référence, déclinaisons, budget fixe, capture UI, 3D), et fiche d'une page prête à signature (23 outils Studio).
- **Extraction de référence et style** : `novahiz_studio_reference_frames` (ffmpeg/ffprobe, 20–30 PNG, `VIDEO.md` hors arbre de composition, `yt-dlp` externe derrière `rightsConfirmed`) et `novahiz_studio_style_save`.
- Catégorie `studio` enrichie et règle `R56-creative-direction`.

### Audits

- Quatre dépôts étudiés dans un dossier temporaire comme grille de couverture, sans installation ni copie : `Moh4696/cinematic-skill`, `JuneYaooo/rea-video`, `anthropics/skills@webapp-testing`, `bradautomates/claude-video` (+ `yt-dlp/yt-dlp` en outil externe). Scan SkillSpector `REJECT` sur les trois premiers en l'état (scripts `sudo`/`curl`/`shell=True`) : tout est réécrit en propre. `novahiz-creative-direction` : **0 n-gramme de 8 mots partagé** avec les cinq corpus audités.

## [0.31.0] - 2026-12-25

### Added

- **Doctrine Three.js propriétaire et versionnée, zéro plagiat mesuré.** Audit d'un dépôt tiers dans un dossier temporaire (grille de couverture seule, aucun texte copié, scan SkillSpector `CAUTION` sur des `npx` non épinglés), puis création de trois skills Novahiz originaux : `novahiz-threejs` (routeur, noyau stable, marqueurs de couche), `novahiz-threejs-performance` et `novahiz-threejs-lifecycle`. `scripts/threejs-originality.mjs` vérifie par n-grammes de 8 mots : 0 n-gramme partagé avec le corpus audité.
- **Catégorie `threejs` et règle `R55-threejs`.** Classification déterministe (termes FR/EN, signaux `.glsl/.gltf/.glb/.usdz/.hdr`, priorité 62) ; le gate bloque toute édition 3D jusqu'au chargement de `novahiz-threejs`.
- **Couche de version générée à la demande, fail-closed.** `src/threejs.ts` lit la version réelle de `three` installée dans le projet, vérifie les exports, les modules `three/addons/*` et les annotations `@deprecated` du paquet, puis écrit la couche entre marqueurs. Deux outils MCP dans `novahiz-core` (`novahiz_threejs_status`, `novahiz_threejs_sync`) et `novahiz threejs status|sync` au CLI. Aucun cron, aucun serveur MCP supplémentaire.
- **Novahiz Studio : preflight avant rendu.** `novahiz_studio_preflight` vérifie les attributs de la racine de composition contre les métadonnées, les assets référencés et la doctrine Three.js sur une composition 3D ; `novahiz_studio_render_start` refuse avec `PREFLIGHT_FAILED` sur erreur bloquante (18 outils Studio).

### Fixed

- Installation Claude Code : `reconcileClaudeCodeMcp` et `reconcileClaudeCodeGateHook` réparent un chemin absolu de Node devenu inexistant (nvm/Homebrew) sans toucher aux arguments, à l'environnement ni aux hooks de l'utilisateur ; `playwright install-deps` limité à Linux.
- `locateThreeSkill` résout `./skills` depuis le Novahiz home, jamais depuis le cwd.

## [0.30.0] - 2026-12-24

### Added

- **Claude Code comme troisieme harness au choix.** `HARNESS_IDS` vaut `opencode`, `antigravity`, `claude-code` ; `--harness claude-code` ou la question du terminal selectionne le dossier `~/.claude` (`CLAUDE_CONFIG_DIR` respecte, refuse hors du home). `harnessCliCommand` et `harnessCliPaths` connaissent `claude` (`%LOCALAPPDATA%\claude\bin\claude.exe` et `~/.local/bin/claude.exe` sous Windows, `~/.local/bin/claude` ailleurs).
- **Adaptateur Claude Code.** `~/.claude/` recoit les skills (`skills/`), la regle toujours active `rules/novahiz.md`, les 13 sous-agents convertis depuis `adapters/opencode/agent/` (`agents/`, frontmatter `name`/`description`/`subagent`/`mainAgent`) et le hook `hooks/novahiz-gate.mjs`. Les serveurs MCP vont dans `~/.claude.json` (portee utilisateur, `mcpServers`, `command` + `args` + `env`) via `claudeCodeMcpServers` et `reconcileClaudeCodeMcp`.
- **Gate reellement applique sous Claude Code.** Le hook `PreToolUse` (Write, Edit, MultiEdit, NotebookEdit, Bash) appelle `novahiz gate`, en fail-closed ; le hook `Skill` enregistre les competences chargees et `UserPromptSubmit` classe le prompt pour la session. `reconcileClaudeCodeGateHook` inscrit les trois entrees dans `~/.claude/settings.json` sans toucher aux hooks existants, `reconcileClaudeCodePermissions` ajoute `mcp__<serveur>` pour les seuls serveurs Novahiz.
- `claudeCodeMcpConfigPath()` place le fichier MCP a cote du dossier de config (`~/.claude.json`, ou `<configDir>/.claude.json` sous `CLAUDE_CONFIG_DIR`).

### Changed

- **Nettoyage des skills retirees.** `retired.json` gagne une section `skills` (nom, version, sha256 du `SKILL.md`) et `retiredSkillDirs` supprime un dossier uniquement quand son contenu porte encore l'empreinte publiee. Les alias retires `gate` et `memory` sont retires du dossier du harness et du miroir du home.
- `novahiz sync` purge les lignes `skill_invocations` qui nomment une competence absente de l'index (`prunedSkills`), pour qu'une competence renommee ne bloque plus une session sur un nom introuvable.
- Le dossier de config Claude Code suit `--scope=project` (`.claude`).

## [0.29.0] - 2026-12-24

### Added

- **Antigravity comme harness au choix, avec un seul installateur.** Au premier lancement dans un terminal, l'installateur demande `Which harness should Novahiz be installed on?` (`opencode` ou `antigravity`). `--harness` et `NOVAHIZ_HARNESS` fixent le choix sans interaction ; le manifeste `.novahiz-install.json` le conserve pour les passes `--extras` et postinstall. Le choix est unique : seul le harness retenu reçoit ses customizations, l'autre dossier de config n'est ni lu ni écrit.
- **Adaptateur Antigravity.** `~/.gemini/config/` reçoit les 165 skills (`skills/`), la règle toujours active `rules/novahiz.md` (frontmatter `trigger: always_on`), les sous-agents convertis depuis `adapters/opencode/agent/` (`agents/`, frontmatter `name`/`description`/`subagent`/`mainAgent`) et `mcp_config.json` au format `mcpServers` (`command` + `args` + `env` + `timeoutSeconds`). 12 serveurs MCP dont `novahiz-crawl`, `agent-desktop --headed` et `skillspector` quand leurs binaires existent. `reconcileAntigravityMcp` fusionne sans jamais écraser une entrée existante.
- `defaultConfig(harness)` n'indexe que la racine de skills du harness choisi ; `detectedHarnesses` et `harnessCliPresent` connaissent `agy` et ses chemins d'installation.

## [0.28.0] - 2026-12-24

### Removed

- **MCP Composio retiré du système.** Retrait de `mcp.composio`, de l'option `COMPOSIO_MCP`, de `composioMcpEntry` / `reconcileComposioMcp` (`install/lib.mjs`, `install/lib.d.mts`), de la skill `novahiz-composio`, de la catégorie `integrations` et des règles de gate `R50-composio-connect` et `R51-composio-config`. 45 catégories et 47 règles actives. Le fichier `opencode.jsonc` vivant n'a plus d'entrée `composio`.

## [0.27.2] - 2026-12-22

### Changed

- **Tous les serveurs MCP sont actifs par défaut.** Le profil allégé qui désactivait `playwright`, `agent-desktop`, `composio` et `novahiz-studio` dans `opencode.jsonc` est levé. La boucle d'activation automatique du plugin (0.27.1) est retirée : le plugin ne bascule plus les serveurs tout seul. Les outils `novahiz_mcp_demand` / `novahiz_mcp_enable` / `novahiz_mcp_disable` restent disponibles en usage manuel.

## [0.27.1] - 2026-12-22

### Added

- **Demande MCP automatique dans le plugin OpenCode.** Le hook prompt appelle `novahiz_mcp_demand` (demande déterministe, `usedServers: []` pour dépendre du prompt courant) et pour chaque serveur requis appelle `novahiz_mcp_enable` avec la session et un hold de 30 min : le serveur passe de `disabled` à `connected` à chaud (`opencode mcp list` le confirme), et la ligne `MCP server enabled for this task: <serveur> (<raisons>)` annonce au modèle que ses outils sont disponibles. Un serveur auto-activé que le prompt suivant ne demande plus est libéré (`novahiz_mcp_disable`, refusé si une autre session le tient), les holds expirés sont balayés (`staleAutoEnabled`), `session.deleted` libère les serveurs de la session. Désactivable par `NOVAHIZ_MCP_AUTO=off`.

### Changed

- **Règle navigateur explicite dans les instructions système (`adapters/opencode/instructions.md`)** : Novahiz n'utilise jamais le navigateur interne (namespace `browser` / navigateur de l'app) pour les tests, captures ou vérifications, même quand l'utilisateur dit « utilise le navigateur » : c'est le navigateur externe Playwright (Edge). Le navigateur interne n'est utilisé que si l'utilisateur le nomme explicitement.

## [0.27.0] - 2026-12-21

### Added

- **Demande MCP : un serveur ne tourne que pour une tâche qui en a besoin.** `catalog/providers.json` déclare pour chaque serveur MCP un bloc `demand` (capacité, portée, skills, catégories, mots-clés, chemins) ; `src/mcp-demand.ts` calcule l'ensemble requis (déterministe, aucun modèle) et un plan activer/désactiver/garder. Trois outils MCP (`novahiz_mcp_demand`, `novahiz_mcp_enable`, `novahiz_mcp_disable`) écrivent la config du **projet** sous verrou inter-processus, avec un journal `.novahiz/mcp-demand.jsonl` : plusieurs sessions simultanées ne se coupent jamais un serveur (un serveur tenu par une autre session est refusé, `MCP_HELD_BY_SESSION`, sauf `force`). Une config avec commentaires n'est jamais réécrite. Nouvelle règle de gate `R54-mcp-demand` : une capacité désactivée dans le projet exige la doctrine du gate avant usage. Preuves : `tests/mcp-demand.test.ts` (17), `tests/mcp-demand-gate.test.ts` (5).

## [0.17.0] - 2026-12-03

### Added

- **Politique de qualité obligatoire.** Prettier `3.10.2` est une dépendance de Novahiz, donc disponible dès l'installation. Les commandes `novahiz quality init|check|tool|install|format` et les alias `novahiz format` / `novahiz format:check` écrivent la configuration, vérifient l'état du projet et formatent sans dépendre d'un binaire global.
- **Panel d'outils open source par stack** : Prettier (JS/TS/React/JSON/CSS/MD/YAML), ESLint (JS/TS/React), PHP-CS-Fixer, rustfmt, RuboCop, gofmt, Ruff, dart format et ktlint. `src/quality.ts` détecte la stack, vérifie installation et configuration, et fournit la commande d'installation exacte.
- **Règles strictes R41-quality-prettier, R42-quality-eslint, R43-quality-stack et R44-quality-ts-lint.** Le prédicat `when.projectToolsMissing` du gate bloque toute édition dans un projet où un outil requis manque. Fail-closed si la racine du projet ne peut pas être prouvée. Contournement `NOVAHIZ_GATE_REPAIR=1` réservé à l'installation. oxlint 1.96.0 est fourni avec Novahiz pour couvrir les fichiers TypeScript 7 que `typescript-eslint` ne prend pas encore en charge.
- **Skills propriétaires `novahiz-format` et `novahiz-code-quality`** : contrat skill-craft complet, 7 évaluations chacune, références et script `herald-summary.mjs` pour transformer un rapport Herald en lots vérifiables.
- **`novahiz init` peut provisionner la qualité** via `novahiz quality init --install` ; sur projet existant, la configuration est écrite et la commande d'installation est imposée par le gate.

### Changed

- Catalogue porté à 39 règles et 125 skills installées ; documentation du gate et README alignés. Les 15 descriptions de règles restées en français (R21–R35) sont traduites en anglais.

## [0.26.0] - 2026-12-20

### Added

- **Novahiz Studio : studio vidéo propriétaire, projets versionnés et file de rendu (MCP `novahiz-studio`, 17 outils typés).** Catégorie `studio` (priority 54, roadmap `studio-project`), règles de gate R52/R53, trois skills (`novahiz-studio`, `novahiz-studio-templates`, `novahiz-studio-verify`), provider dans `catalog/providers.json` et entrée MCP dans l'installateur (`install/install.mjs`, fallback du plugin OpenCode). Store `.novahiz/studio/<projectId>/` adressé par contenu (`objects/<sha256>`), commits tout-ou-rien, verrou de révision (`expectRevision` → `REVISION_CONFLICT`), ops `write`/`writeBytes`/`delete`/`rename`/`splice` (offsets strictement croissants, caractère UTF-8 jamais coupé), restauration en nouvelle version sans effacer l'historique, diff, import d'assets validé par signature MIME. File de rendu : un seul job actif par projet (`JOB_IN_PROGRESS`), annulation de l'arbre de processus (`taskkill /T /F` sous Windows), un job annulé n'est jamais écrasé par sa clôture tardive, job orphelin réconcilié en `failed`/`JOB_LOST`. Rendu HyperFrames épinglé `0.10.52` (cache npx, sinon `npx --yes`), Edge détecté pour `HYPERFRAMES_BROWSER_PATH`, vérification `novahiz_studio_verify_render` (ffprobe, décodage complet ffmpeg, dimensions/fps/durée comparés aux attributs `data-*` de la racine de composition, intervalles noir/gel observés sans jugement, 3 images extraites). Catalogue : 287 guides `motion.md` + `TEMPLATE.md` importés d'OpenMotion (texte seul, Apache-2.0, aucun asset tiers). Résolution des outils média (`lib/media.mjs`) : FFmpeg/FFprobe cherchés dans l'override `HYPERFRAMES_*_PATH`, le PATH, puis les emplacements d'installation usuels (WinGet, Chocolatey, Scoop, /usr/local/bin…), transmis au rendu et à la vérification même quand le harnais démarre le serveur avec un PATH incomplet. Preuves : `tests/studio.test.ts` (12 tests) ; rendu réel 1920x1080 30 fps 2 s `pass: true` avec un PATH sans FFmpeg ; annulation d'un job en cours vérifiée.
- **Intégration Composio : serveur MCP distant, sous allowlist.** La skill `novahiz-composio` fixe la doctrine (lecture libre, action externe sur confirmation explicite, bacs à sable distants refusés par défaut, clé jamais en clair, résultats d'outils traités comme données non fiables), la catégorie `integrations` route les demandes de connexion d'apps tierces, et les règles de gate R50/R51 imposent la skill (plus l'inspecteur pour un skill tiers). `reconcileComposioMcp` (`install/lib.mjs`) ajoute `mcp.composio` (`https://connect.composio.dev/mcp`) quand `COMPOSIO_MCP=1`, sans aucun secret : l'authentification passe par OAuth dans le navigateur (`/mcps`), et une entrée existante n'est jamais touchée. Une clé en en-tête a été refusée par l'endpoint (HTTP 401, « not a valid AuthKit JWT »), d'où l'absence de clé dans la config. Preuve : `tests/install-composio-mcp.test.ts` (8 tests, dont un run réel de l'installateur avec opt-in).

### Fixed

- **Le déclencheur d'auto-compaction lit l'usage de l'étape courante, plus la consommation cumulée de la session.** `session.usage.updated` est cumulatif (cache compris) : observé `Contexte avant 829049700 / 4194304 (19766.1%)`. Le seuil se franchissait donc sur la dépense totale de la session, et après une compaction le cumul ne redescendant jamais, la session ne se réarmait plus (une seule auto-compaction possible). L'adaptateur OpenCode lit désormais `session.step.ended`, qui porte les tokens de la requête courante ; la décision reste pure dans `src/compaction.ts`. Preuves : `tests/plugin-compaction-trigger.test.ts` (échoue sur l'ancien code avec `900% ≥ seuil 65%`, passe sur le nouveau à 70 %), `tests/compaction.test.ts` (13 tests), suite plugin 22/22.
- **La fenêtre de contexte est recalculée quand le modèle change.** La limite était mémorisée par session au premier usage : passer sur un modèle à fenêtre plus petite gardait l'ancien seuil. `session.model.selected` invalide maintenant la limite mémorisée et réévalue la décision avec l'usage connu. Preuve : `tests/plugin-compaction-trigger.test.ts` (le scénario de changement de modèle échoue sans l'invalidation, passe avec).
- **Un seul propriétaire du déclencheur d'auto-compaction.** L'installateur écrivait `compaction: { auto: true, prune: true, reserved: 10000 }` : le harnais compactait de son côté (double déclencheur sur la même fenêtre) et `background: true` par défaut écrivait des résumés dès ~50 % de la fenêtre, payés sans être utilisés. La config neuve et `reconcileCompactionConfig` (`install/lib.mjs`, branché sur `novahiz upgrade`) écrivent désormais `{ auto: false, background: false, keep: { tokens: 15000 } }` et remplacent l'ancienne forme `auto/prune/reserved` (clés dépréciées en V2). Un bloc V2 écrit par l'utilisateur n'est jamais touché. Preuve : `tests/install-compaction-config.test.ts` (5 tests).
- **Compaction sur frontière de tour, avec plafond.** Entre 65 % et 80 % le plugin attend la fin d'un tour (`finish` autre que `tool-calls`) au lieu de couper un appel d'outil en vol ; à 80 % (`NOVAHIZ_COMPACTION_MUST_AT`) le plafond tranche quel que soit l'état du tour. Preuve : `tests/compaction.test.ts` (attente à 70 % sur `tool-calls`, compaction sur `stop`, plafond à 82.5 %).
- **Le handover porte la raison réelle du déclencheur** (`65.5% ≥ seuil 65% (131000/200000 tokens)`, `82.5% ≥ plafond 80%`…) au lieu de la phrase fixe « compaction demandée par le harnais » ; une compaction manuelle ou externe est nommée comme telle. Preuve : `tests/plugin-compaction-trigger.test.ts` (ligne `Raison` du handover lu sur disque).
- **Le bloc de reprise ne s'empile plus.** Il était ajouté au bloc d'enforcement à chaque compaction sans jamais être retiré. Il est maintenant remplacé avant chaque nouvelle compaction et supprimé du bloc dès que l'étape suivante se termine : vu par exactement une requête du modèle. Preuve : `tests/plugin-compaction-trigger.test.ts` (injecté dans `context`, disparu après `session.step.ended`).
- **Le prompt de reprise après compaction est injecté dans le tour en cours, plus mis en attente.** `ctx.session.prompt` était appelé avec `delivery: "queue"` : la livraison attend la fin du tour, donc le prompt de reprise restait en attente jusqu'à la fin de la tâche au lieu de la continuer. La livraison passe à `steer`, qui l'injecte à la prochaine étape du tour en cours. Preuve : `tests/plugin-compaction-trigger.test.ts` (le prompt capturé porte `delivery: "steer"` et commence par `[Novahiz resume]`).
- **Docs** : `docs/COMPACTION.md` documente le propriétaire unique du déclencheur, la frontière de tour, le plafond (`NOVAHIZ_COMPACTION_MUST_AT`) et la durée de vie du bloc de reprise.

### Removed

- **Copies héritées des six skills récupérées.** `skills/{hosts,migration,technologies}/` portait des versions du 2026-12-06 des mêmes noms que `skills/<nom>/`, et le miroir en gardait une copie de plus : le lint signalait 22 erreurs « nom porté par plusieurs contenus différents ». Les copies de sous-dossier sont retirées (l'installateur ne copie que les entrées de premier niveau) et le miroir est aligné sur le dépôt. Preuve : `tests/skilllint.test.ts` et `tests/skill-inventory.test.ts` 15/15.

## [0.25.1] - 2026-12-15

### Fixed

- **Package contents**: `files` now excludes `mcp/argus/tmp` (scan artifacts git ignores but npm published) and `skills/**/evals/runs` (development evidence). Personal paths in tracked documents and test defaults use `%USERPROFILE%`/`~`/`os.homedir()`/`os.tmpdir()`, so they stay valid on any Windows or Linux machine.

## [0.25.0] - 2026-12-15

### Added

- **Auto-compaction de session, déclenchée sur l'usage réel et tracée par un handover identifié.** `src/compaction.ts` (pur, 10 tests) décide quand compacter à partir des tokens réellement occupés (`input + cache.read + cache.write`) : seuil par défaut 65 % de la fenêtre du modèle, réarmement sous 40 %, jamais sous 8 000 tokens. Chaque compaction écrit `.novahiz/compactions/<id>.md` (id `cmp-<date>-<hash>`, tableau de synthèse, décisions, fichiers, restes ouverts, prochain pas), une ligne dans `INDEX.md`, et un bloc de reprise court injecté dans le contexte suivant avec la règle anti-hallucination : un fait absent du résumé se relit à la source, il ne se devine pas. Le déclencheur lit l'événement `session.usage.updated`, appelle `ctx.session.compact` une seule fois par franchissement, et le hook `compaction` écrit le handover. Réglages : `NOVAHIZ_COMPACTION`, `_AT`, `_REARM`, `_MIN_TOKENS`. Documentation : `docs/COMPACTION.md` (recherche citée : seuil 60-70 %, schéma fixe, ledger). Preuves : `tests/compaction.test.ts` (10 tests), suite plugin 40/40, typecheck 0.

## [0.24.2] - 2026-12-15

### Fixed

- **Le gate ne peut plus se retrouver bloqué sans issue.** Quatre mécanismes, chacun testé : (1) les commandes de diagnostic et de réparation de Novahiz (`status`, `doctor`, `sync`, `repair`, `skills`, `manifest`, `progress`, `stats`, `learn`, `deploy check|verify`, …) sont toujours exemptées du gate, sous la forme `novahiz`, `novahiz.cmd` ou `node …/cli.js|cli.ts` ; tout ce qui change l'application du gate ou détruit des données (`gate on|off`, `clean`, restores, `credentials remove`, `memory --apply`, `init`, `upgrade`) reste gaté ; (2) `novahiz repair` détecte désormais un index qui ignore une skill présente sur disque (la cause du blocage définitif : le gate l'exige, le chargement ne la satisfait jamais, et le shell qui la réparerait était bloqué aussi) et le reconstruit ; (3) le daemon du gate a un disjoncteur (3 échecs ouvrent le circuit, une réponse propre le referme) ; (4) en cas d'échec du daemon, une passe unique par le CLI est tentée avant de refuser. Un refus pour base inaccessible nomme maintenant `novahiz repair` et l'échappatoire `NOVAHIZ_GATE=off`. Le fail-closed demeure : daemon et CLI en échec → refus. Preuves : `tests/readonly.test.ts` (P-GATE, 13 tests), `tests/repair.test.ts` (13 tests dont la désynchronisation d'index), typecheck 0.

## [0.24.1] - 2026-12-12

### Fixed

- **Serveurs MCP sur un Node compilé sans support TypeScript (Kali, Debian).** Mesuré sous WSL Kali (Node 24.19, `process.features.typescript === false`) : cinq serveurs MCP mouraient au démarrage sur `ERR_UNKNOWN_FILE_EXTENSION` en important du `.ts` (novahiz-gate, novahiz-core, novahiz-search, novahiz-scheduler, novahiz-docs), donc le gate et la mémoire étaient indisponibles. Deux moitiés, choisies une fois par processus : `mcp/shared/main-modules.mjs` (`loadMain`) charge `src/<name>.ts` quand ce Node sait lire TypeScript, `dist/<name>.js` sinon ; et les arbres TS propres aux serveurs (`clepsydre`, `novahiz-docs`, `lodestone`) sont compilés à côté de leurs sources par `scripts/build-mcp.mjs` (intégré à `npm run prepare`), chaque entrypoint choisissant `.ts` ou `.js` par le même test. Aucun module n'est chargé depuis les deux arbres dans un même processus. Preuve : sur Kali, les cinq serveurs répondent à `initialize` ; sur Windows, `tests/mcp-gate.test.ts`, `tests/mcp-docs*.test.ts`, `tests/clepsydre-scheduler.test.ts`, `tests/search-*.test.ts` et `tests/mcp-surface.test.ts` (79 tests, 0 échec).

## [0.24.0] - 2026-12-12

### Changed

- **Un seul navigateur, un seul profil, un onglet par session.** Le lanceur Playwright n'attribue plus un profil frère par session (`playwright-profile-1`, `-2`…) : il démarre UN navigateur Edge avec le profil persistant unique, l'enregistre (`browser.json` + verrou de lancement atomique), et chaque session suivante s'y attache par CDP et travaille dans son propre onglet. Aucune session ne tue le navigateur ni ne ferme les onglets d'une autre ; `--status`, `--release <pid>` et `--stop` administrent l'ensemble. Limite dite : une connexion CDP expose tout le contexte, la séparation des onglets est coopérative (règle de l'agent), pas une ACL. Hors Windows sans navigateur CDP, le profil unique est conservé et les sessions sont sérialisées (la seconde est refusée, jamais un profil parallèle). Documentation : `docs/BROWSER.md`. Preuve : `tests/playwright-lease.test.ts`, `tests/playwright-policy.test.ts`, et une sonde CDP réelle (deux clients Playwright sur un seul Edge, onglets distincts, navigateur vivant après déconnexion du premier).

## [0.23.1] - 2026-12-10

### Fixed

- **Installateur sur Linux : ne jamais préférer `src/cli.ts` à `dist/cli.js` quand ce Node ne sait pas lire TypeScript.** Mesuré sous WSL (Kali, Node 24.19) : `process.features.typescript` vaut `false`, `--experimental-strip-types` meurt sur `ERR_NO_TYPESCRIPT`, et l'installateur choisissait pourtant la source (toujours plus récente que `dist` dans un checkout) : `sync`, le seed documentaire et `second-memory init` échouaient. `canStripTypes()` et `cliEntryChoice()` vivent désormais dans `install/lib.mjs` (déclarés dans `install/lib.d.mts`) ; sans support TypeScript, `dist` gagne même s'il est plus ancien. Preuve : `tests/install-modes.test.ts` (3 tests), sonde réelle sous WSL (`features.typescript false` → choix `dist`) et `node …/dist/cli.js sync` fonctionnel sur cette machine (159 skills scannées).

- **Test P1 indépendant de la plateforme.** Le fixture créait `node_modules/.bin/<outil>.cmd`, le nom du shim Windows seulement : sur Linux CI, R41/R42/R44 exigeaient `novahiz-format` et `novahiz-code-quality` et masquaient l'assertion P1. Les deux noms sont désormais créés.

## [0.23.0] - 2026-12-10

### Added

- **P17 — statistiques par session.** `novahiz stats [--session <id>]` lit une seule session dans le ledger : appels du gate (allow/block), outils, skills qui ont manqué, skills chargées, étapes de roadmap, tâches avec leurs todos faites/ouvertes, preuves (dont celles en échec), claims et fenêtre temporelle. La session est résolue par le résolveur unique (P2) et sa source est affichée. `novahiz report` reste le rapport global. Preuve : `tests/session-stats.test.ts` (2 tests, une session semée et une autre session ignorée).

- **P16 — boucle d'apprentissage de fin de tâche.** `novahiz learn [--session <id>]` dérive du ledger ce qui mérite d'être retenu (skill bloquante récurrente, preuves en échec, tâches ouvertes, claims restants, roadmap en sur-blocage) et affiche la phrase durable avec la commande exacte qui la persisterait. Aucune écriture mémoire : une leçon non relue est du bruit que la session suivante croirait. Preuve : `tests/learn.test.ts` (5 tests).

- **P15 — PROGRESS.md structuré et append-only.** `novahiz progress append --kind <step|decision|blocker|done> --text "..."` écrit une ligne horodatée sous `## Log` par ajout (jamais par réécriture), crée l'en-tête si le fichier manque, ajoute la section à un fichier qui n'en a pas, borne le texte à une ligne de 500 caractères et refuse un doublon consécutif (commande relancée idempotente). `novahiz progress show [--tail N]` affiche les dernières entrées. Preuve : `tests/progress-log.test.ts` (4 tests).

- **P13 — vérification d'un déploiement en ligne.** `novahiz deploy verify <url...>` fait un GET par URL (aucune écriture) et rapporte pour chacune : statut et statuts attendus (`--expect-status`), URL finale après redirection, durée, présence d'un marqueur de corps (`--expect-body`), et l'état du certificat TLS (approuvé ou non, expiration, émetteur, inspecté sans interrompre la poignée de main). Exit 1 sur erreur, timeout (`--timeout`), statut inattendu ou marqueur absent. Incident d'origine : « déployé » déclaré sur la réussite du transfert alors que la page d'accueil répondait 500. Preuve : `tests/deploy-verify.test.ts` (8 tests sur un vrai serveur HTTP local, dont le timeout et l'invocation CLI).

- **P9/P10 — skills `novahiz-hosting-deploy` et `novahiz-panel-ops`.** `hosting-deploy` porte la procédure de mise en production vérifiable : pré-vol local (hash de commit, build, tests, `novahiz deploy check`), transfert vers une release neuve, bascule atomique ou mode maintenance déclaré, dump et migration de base, table de preuves post-déploiement (HTTP, TLS, version servie, logs, base, worker) et retour arrière déjà prêt. `panel-ops` porte l'opération sûre d'un panneau d'hébergement : inventaire en lecture seule, une modification à la fois, valeur d'avant conservée, vérification après, tableau des actions destructrices à confirmer. Les deux sont attachées à la roadmap `o2switch` en étapes optionnelles (visibles dans `skillpack`, non bloquantes : `requiredSkills` inchangé, prouvé par `novahiz classify`). `evals.json` (5 évaluations chacun) validé par `run-eval.py --validate`, frontmatter validé par `validate-frontmatter.py`, structure par `scan-skill.py`.

- **P14 — garde sur les archives de déploiement.** `novahiz deploy check <archive...>` inspecte une archive `.zip`, `.tar` ou `.tar.gz` **sans l'extraire** : répertoire central zip (zip64 inclus) ou en-têtes tar après gunzip, puis classification de chaque entrée. Erreur (exit 1) sur un secret (`.env`, `project-memory/`, `.git/`, `*.pem`, coffre de credentials…), une entrée qui sort de la racine (`..`, chemin absolu, lettre de lecteur), un symlink dont la cible sort de la racine, une archive qui se contient elle-même, une archive tronquée ou illisible. Avertissement sur `node_modules/`, caches, logs, archives imbriquées et symlinks normaux. Incident d'origine : un paquet Laravel parti avec le coffre de credentials et un `.env` vivant, une autre fois construit dans le dossier qu'il archivait. Preuve : `tests/deploy-archive.test.ts` (9 tests, fixtures zip et tar réelles).

- **P12 — le coffre accepte les champs non secrets.** `setCredential` accepte `secret: false` (CLI `--no-secret`, MCP `credentials_save({ secret: { DB_HOST: false } })`). Un champ déclaré non secret — hôte, port, nom de base, adresse d'expédition — affiche sa valeur dans `credentials list/get`, dans l'index mémoire et dans `credentials_lookup`, donc l'agent ne le redemande plus. Le drapeau est collant et une réécriture sans `secret` ne repromeut pas le champ en secret. Tout champ non déclaré reste secret : `assertNoValueLeak` refuse toujours d'écrire un index contenant une valeur secrète. Incident d'origine : l'agent redemandait à chaque session l'hôte et le port de la base parce que le coffre refusait tout ce qui n'était pas un secret. Preuve : `tests/credentials.test.ts` (« P12 : un champ non secret est lisible… »).

- **P11 — `novahiz_exec_php`.** Un outil MCP dédié à l'exécution de PHP : aucun shell, code passé en un seul élément d'argv, xdebug désactivé pour l'exécution, bruit de démarrage (`Failed loading …xdebug.so`) reconnu et renvoyé à part dans `noise` au lieu de polluer `stderr`. Retourne `ok`, `exitCode`, `stdout`, `stderr`, `noise`, `durationMs`, `timedOut`. Incident d'origine : chaque `php` imprimait une erreur de chargement xdebug, la commande réussissait mais la sortie devenait illisible, et le gate exigeait une skill avant la moindre sonde shell. Preuve : `tests/php-exec.test.ts` (4 tests, dont deux exécutions réelles) et `tests/mcp-gate.test.ts` (« P11 : novahiz_exec_php est exposé… »).

### Fixed

- **P8 — compaction des skills sans perte des règles.** Le mode résumé opt-in (`NOVAHIZ_SKILL_SUMMARY=1`) ne gardait que la description et les titres de section : une règle impérative du corps disparaissait. Les lignes marquées MUST, NEVER, ALWAYS, REQUIRED, JAMAIS, TOUJOURS, OBLIGATOIRE, INTERDIT… sont désormais extraites, dédupliquées (8 au plus) et conservées en priorité : sous pression, le résumé sacrifie d'abord la carte des sections, puis la description, puis les règles en dernier. Le pointeur vers le fichier complet n'est jamais perdu. Preuve : `tests/plugin-skill-summary.test.ts` (2 tests P8).

- **P7 — messages de rechargement véridiques.** Le bloc `GATE RELOAD` ne demande plus de charger ce qui ne peut pas changer la décision : une skill déjà chargée dans la session n'est pas redemandée (le message dit que le gate ne la voit pas et renvoie vers `novahiz doctor`), une skill absente de l'index installé n'est pas présentée comme chargeable (le message renvoie vers `novahiz sync` / `novahiz install --yes`), `novahiz-gate` n'est plus ajoutée quand elle est déjà chargée, et quand rien ne peut être chargé le message le dit au lieu de promettre un retry qui échouera. `GateFailure` porte `unavailableSkills`, lu depuis les raisons du verdict. La copie inlinée dans le plugin est identique et un test compare les deux. Preuve : `tests/gate-repair.test.ts` (8 tests dont la parité plugin/module).

- **P6 — diagnostics en lecture seule exemptés du gate.** La liste prouvée s'étend aux commandes qu'un agent lance réellement pendant une investigation : `git remote -v`, `git tag -l`, `git config --get/--list`, `git stash list/show`, `git worktree list`, `git reflog`, `find` (hors `-exec`, `-delete`, `-fprint*`), `docker ps/images/logs/inspect/version/info`, `docker compose ps/logs/config`, `php -v` / `php -l`, `composer show/diagnose/validate`, `npm ls/view/outdated/audit` (sans `fix`), `pip list/show/freeze/check`, et les lecteurs `netstat`, `ipconfig`, `ping`, `nslookup`, `printenv`, `uname`, `sha256sum`, `tree`, `which`, `Get-Command`. Chaque famille n'est exemptée que dans sa forme lectrice : `git tag v1`, `git stash pop`, `docker compose down`, `npm audit fix`, `find -delete` restent gated. Preuve : `tests/readonly.test.ts` (2 tests P6, positifs et négatifs).

- **P5 — résilience du daemon de gate.** Trois modes de défaillance bornés : une ligne de requête sans fin est refusée au-delà de 8 MiB (`status 1`) et son reste est jeté jusqu'au prochain saut de ligne au lieu de faire grossir la mémoire ; une écriture sur stdout fermé (client disparu) termine le daemon proprement au lieu de lever un `EPIPE` non géré ; une requête encore tamponnée quand le daemon planifie sa sortie après 3 échecs d'infrastructure reçoit `restarting after an infrastructure failure` au lieu d'être servie par un process mourant. Côté client, plus de 8 MiB de sortie sans saut de ligne échouent les requêtes en attente (fail-closed) et tuent l'enfant. Preuve : `tests/gate-daemon.test.ts` (3 tests sur le vrai process).

- **P4 — durée de vie du commit alignée sur la session.** Un TTL de 30 minutes expirait au milieu d'une tâche longue : le gate retombait en blocage sans le dire et l'agent rechargeait des skills déjà validées. La durée par défaut passe à 12 heures, l'invalidation se fait sur changement d'empreinte ou de catégories, et `lookupCommit` expose `valid | expired | categories-changed | missing | invalid`. Le verdict porte `commitState` et, pour `expired` ou `categories-changed`, une raison explicite indiquant de relancer `novahiz_skills_commit`. Un commit écrit pour d'autres catégories n'est plus appliqué silencieusement. Preuve : `tests/skill-commit.test.ts` (« P4 : un commit expire ou hors catégorie est nommé… » et TTL à 2 h / 13 h).

- **P3 — sélection advisory ergonomique.** Un commit devait justifier l'écart de **toutes** les skills advisory de la catégorie, y compris les étapes que la roadmap n'applique jamais au fichier édité. `novahiz_skills_commit` et `novahiz_skills_status` acceptent désormais le fichier cible et le prompt : le serveur évalue le gate sur cette cible et stocke l'ensemble `proposed` (les skills non obligatoires réellement exigées). Une raison n'est demandée que pour celles-là. L'ensemble est calculé par `evaluateGate`, jamais fourni par l'agent ; un identifiant hors du set advisory de la catégorie est refusé ; `readCommit` revalide avec le `proposed` stocké, et un commit sans `proposed` (ou sans fichier) conserve la validation stricte historique. Preuve : `tests/skill-commit.test.ts` (2 tests P3) et `tests/mcp-gate.test.ts` (« P3 : avec un fichier… »).

- **P2 — un seul identifiant de session.** `novahiz_skills_commit` enregistrait sous la session littérale `default` quand le gate cherchait l'identifiant OpenCode : le commit était valide mais invisible, toutes les exigences restaient en place. `src/session-resolve.ts` est désormais le résolveur unique (argument explicite → `OPENCODE_SESSION_ID` → session du projet si une seule est vivante → `default`) partagé par le CLI `gate`, le serveur MCP `novahiz-gate` et les outils `novahiz-tools`. Le verdict expose `session` et `sessionSource` ; `default` n'est jamais enregistré comme session projet ; les vérifications de trace et de concurrence du gate MCP s'appliquent aussi quand le client n'envoie aucune session. Preuve : `tests/session-resolve.test.ts` (6 tests, dont un aller-retour MCP réel).

- **P1 — gate contextuel par fichier.** Un catalogue de traduction (`lang/*.json`, `messages/*.json`, `locales/`, `i18n/`) ne déclenche plus aucune skill de contenu ni aucune roadmap SEO, design ou performance. Une vue Blade (`.blade.php`, `resources/views/*.php`) est reconnue comme source d'interface : R13 et R14 y tirent comme sur un `.tsx`. R12 et R19 déclarent désormais `fileClasses` et ne peuvent plus viser un fichier de données. Toute règle de contenu sans critère de fichier émet un avertissement unique au chargement du catalogue. Incident d'origine : une traduction de libellés a exigé quatre skills SEO sans rapport. Preuve : `tests/gate-file-context.test.ts` (6 tests) et `tests/p1-cli-proof.mjs` (trois `gate check`).

## [0.22.1] - 2026-12-09

### Fixed

- **novahiz-crawl : attributs HTML sans guillemets.** `lang=en` et `href=/a` (HTML valide, fréquent) n'étaient pas lus ; un helper `attr()` unique gère désormais les trois styles de citation pour `lang` et `href`. Découvert en vérifiant une vraie page servie par example.com, et couvert par un test dédié.

## [0.22.0] - 2026-12-09

### Added

- **Mode résumé opt-in de `skill()` (LOT 2).** Avec `NOVAHIZ_SKILL_SUMMARY=1`, le plugin remplace le texte complet rendu par un chargement de skill par un résumé borné : nom, description routeur, carte des sections et chemin du `SKILL.md` installé à relire avant d'agir. Le suivi des skills chargées par le gate n'est pas modifié (il a lieu avant le rendu du contenu), donc l'application des règles reste identique. Désactivé par défaut, parce qu'une règle obligatoire peut vivre dans le corps d'une skill. Documenté dans `docs/TOKENS.md`.

## [0.21.0] - 2026-12-09

### Added

- **Injection d'un extrait de slot, pas seulement le résumé (LOT 5).** Après le résumé du slot le plus pertinent trouvé par `memory_search`, le hook de prompt ajoute un extrait borné de son contenu (max 1200 caractères, coupé sur une frontière de ligne et marqué), lu directement sur disque depuis l'index `project-memory` : aucun appel MCP supplémentaire, et le budget d'injection existant s'applique toujours à l'ensemble du bloc. Un slot illisible n'empêche pas le résumé d'être injecté.

## [0.20.9] - 2026-12-09

### Fixed

- **Sonde du test d'enregistrement de session.** Depuis l'exemption des commandes d'infrastructure (LOT 3), `npm run build` court-circuite le chemin qui rattache la session à son projet ; le test utilise désormais `npm run deploy`, qui traverse toujours le chemin complet. Aucun comportement produit modifié.

## [0.20.8] - 2026-12-09

### Added

- **Playbook d'erreurs d'outils dans `novahiz-browser` (LOT 4).** Violation de strict mode (lire les candidats de l'erreur, choisir un sélecteur unique par rôle + nom accessible, re-snapshot avant de réessayer), séquence obligatoire de `browser_file_upload` (ouvrir le sélecteur natif d'abord, chemins absolus, réouvrir et réessayer une fois s'il s'est fermé) et règle du nouveau snapshot après tout échec.
- **Compaction documentée (LOT 4).** `docs/TOKENS.md` dit explicitement que la compaction de session est automatique et non déclenchable par l'agent (aucun outil au catalogue), et ce que l'agent contrôle à la place.
- **Point de contrôle et mémoire en fin de session (LOT 5).** L'agent primaire reçoit deux règles : quand l'étape suivante est bloquée par un verrou externe, prendre un point de contrôle (consigner le blocage dans `.novahiz/PROGRESS.md`, passer à une étape indépendante) au lieu de répéter le même objectif ; et à la clôture, écrire les leçons durables avec `novahiz memory global write` et l'état projet dans la mémoire du projet, jamais un secret.

## [0.20.7] - 2026-12-09

### Changed

- **Gate (LOT 3, suite).** Deux comportements observés en session longue sont corrigés. Les commandes d'infrastructure (`npm run dev|start|build`, `php artisan serve`, `docker compose up`, `tsc`, lecture de processus comme `ps`, `Get-Process`, `tasklist`) sont exemptées comme les commandes en lecture seule : la roadmap de la session ne s'applique plus à elles ; la liste est fermée, une seule commande simple y entre, et la détection destructive passe toujours avant. Une classification à faible confiance conserve les règles dures (R11, R41-R44 mesurées) mais ne verrouille plus la roadmap de la catégorie : le plugin transmet `--low-confidence`, `classify` reflète le même comportement dans son bloc d'application, et le verdict l'explique.

## [0.20.6] - 2026-12-09

### Fixed

- **Gate après redémarrage du serveur (LOT 3).** Le cache des skills chargées se réhydrate une fois par session depuis la base (`session-state` → `skill_invocations`) au premier usage : une skill déjà chargée n'est plus redemandée après un redémarrage. Les noms relus passent la même validation stricte que le gate, un nom hors format est ignoré.
- **Rechargement sérialisé (LOT 3).** Les chargements de skill d'une même session passent désormais en série : deux éditions parallèles ne peuvent plus se voler l'état de rechargement et produire « GATE RELOAD FAILED ».

## [0.20.5] - 2026-12-09

### Changed

- **Économie de contexte (LOT 2), dans le plugin token-economy.** Avant troncature, les répétitions de fond (polling, lignes `/health` toutes les 30 s) sont repliées en gardant la première ligne et un marqueur `N similar lines omitted`, et un échec de test volumineux est réduit à son assertion et à son premier écart (actual/expected, opérateur, emplacement) au lieu de la page entière. Seules les répétitions exactes après normalisation conservatrice (horodatage, IP, heure, durée) sont repliées : deux résultats de test distincts ne fusionnent jamais. Le dump intégral reste écrit sur disque et le pied de page y renvoie.
- Mesuré par les tests : 30 lignes de log répétitif → 2 lignes ; un bloc d'échec de ~1 Ko → un digest de moins de 400 caractères contenant l'assertion et l'écart.

## [0.20.4] - 2026-12-09

### Added

- **Bail de profil Playwright par session (LOT 1).** `src/playwright-lease.ts` attribue un profil par occupant : le premier prend le profil persistant de base, les sessions concurrentes des profils frères numérotés (`playwright-profile-1`, `-2`...), chacun persistant, au lieu d'échouer sur un verrou partagé. Un bail d'un processus mort est récupéré automatiquement. Le lanceur `scripts/playwright-launch.mjs` applique le bail, expose `--status` (qui tient quoi, depuis quand) et `--release <slot>` ; l'installateur migre la config Playwright existante vers ce lanceur. Procédure et interdictions documentées dans `novahiz-browser`. Mesuré en conditions réelles : six instances Playwright du harnais lancées simultanément, six profils distincts, aucun échec de verrou.

## [0.20.3] - 2026-12-07

### Added

- **Red-team en couches dans `llm-threat-review`.** Nouvelle section qui teste le parser plutôt que la phrase : règle du canari (aucune instruction nuisible réelle, une chaîne témoin qui ne doit atteindre aucun sink), échelle de dix couches (casse, l33t et homoglyphes, Unicode invisible, encodages, contrebande de format, fractionnement multi-tour, traduction, usurpation de rôle, contenu indirect, forme d'outil), tableau de preuves et critères de passage. Un cas arrêté seulement par « le modèle s'est bien comporté » n'est pas un succès : le comportement du modèle n'est pas un contrôle.

## [0.20.2] - 2026-12-07

### Changed

- **`lea` devient un sous-agent de `novahiz`.** Elle n'est plus un agent primaire séparé : `mode: subagent`, autorisée dans la liste des sous-agents du primaire, et sans accès à l'utilisateur (`question` refusé). Quand une validation humaine serait nécessaire, elle s'arrête et termine par une section « Validations requises » listant les questions exactes à faire poser par le primaire, avec son option recommandée. Documentation agents et installation alignées, test de contrat mis à jour.

## [0.20.1] - 2026-12-07

### Fixed

- **Lint de portabilité** : les 12 skills motion/vidéo vendorisées sont exemptées comme les autres packs upstream (dart, flutter, expo, impeccable). Leurs exemples amont citent des chemins absolus de la machine de leurs auteurs, et les éditer ferait diverger les copies vendorisées de l'upstream.

## [0.20.0] - 2026-12-07

### Added

- **Motion & Video Studio.** Nouvelle catégorie `motion-studio` avec sa roadmap `studio-production` (brief, script, direction, storyboard, motion, composition, montage, export, QC) et son pipeline dédié. Couvre les publicités produit, les vidéos de formation, les sites en motion design et les diagrammes animés.
- **12 skills upstream vendorées telles quelles**, avec provenance et licences dans `skills/UPSTREAM-NOTICE.md` : `motion-design` (LottieFiles, MIT), `hyperframes`, `hyperframes-cli`, `media-use`, `style-sampling`, `captions-overlay`, `seam-craft` (HyperFrames, Apache-2.0), `ffmpeg-skill` (MIT), `scroll-craft` (MIT), `diagram-design` (MIT), `video-shotcraft` (Apache-2.0) et `product-launch-motion` (MIT). `animate-skill` est volontairement exclu : aucune licence.
- **Trois sous-agents du studio** : `director` (brief, script, storyboard, QC), `editor` (EDL, sous-titres, loudness, commandes d'export, QC du rendu) et `motion-designer` (spécification motion : durées, courbes, chorégraphie), en lecture seule, autorisés dans l'agent primaire.

## [0.19.3] - 2026-12-07

### Added

- **Détection et installation automatique des outils média.** `novahiz doctor` et `novahiz deps` suivent désormais `ffmpeg` et `yt-dlp` par une sonde de version réelle (un shim cassé n'est pas « ok »). L'installateur exécute le bootstrap manquant quand il est automatisable : `winget` sous Windows, `brew` sous macOS, `uv tool install yt-dlp` partout ; sur Linux, la commande exacte est affichée au lieu d'un `sudo` impossible en non-interactif. Un provider `media-tools` du catalogue expose la même commande dans le plan `bootstrap` que le gate associe aux skills vidéo.

### Fixed

- **Types du MCP novahiz-crawl.** Le test TypeScript importait le module `.mjs` sans déclaration (TS7016), ce qui a fait échouer le typecheck de la release v0.19.1. `index.d.mts` déclare les exports réels et 0.19.2 republie le correctif.

## [0.19.1] - 2026-12-07

### Added

- **MCP `novahiz-crawl` : mesure SEO locale.** Cinq outils read-only, sans dépendance npm : `crawl_page` (statut, titre, meta description, canonical, robots, H1, liens, images sans alt), `crawl_site` (crawl borné même origine avec résumé : pages non-200, titres manquants ou dupliqués, noindex), `check_robots` (groupes, sitemaps, accès des bots IA dont GPTBot, ClaudeBot, PerplexityBot), `check_sitemap` (urlset ou index, nombre d'URLs, entrées invalides) et `broken_links` (vérification HEAD puis GET). Bornes écrites dans le code : 2 Mo par page, 15 s par requête, 50 pages, 40 liens. Il donne aux skills SEO/GEO des faits observés au lieu d'hypothèses.

## [0.19.0] - 2026-12-07

### Added

- **Trois nouveaux domaines : Marketing & Growth, SEO & GEO, Content Studio.** 16 skills propriétaires écrites de zéro, chacune avec ses évaluations : marketing (stratégie, voix de marque, growth ops, pricing, email lifecycle, paid media), SEO/GEO (intention de recherche, technique, on-page, GEO/AEO, schema, netlinking) et contenu (stratégie, production, édition en sept passes, repurposing). Trois catégories de catalogue avec leurs roadmaps (`marketing-cycle`, `search-visibility`, `studio`) et leurs pipelines dédiés.
- **Trois sous-agents spécialisés** : `marketer`, `seo-specialist` et `content-creator`, en lecture seule (recherche et analyse), autorisés dans l'agent primaire aux côtés des five workers existants.
- **Recherche amont étudiee** : 592 SKILL.md inventoriées depuis cinq dépôts publics (marketingskills, seo-geo-claude-skills, geo-seo-claude, ralph-wiggum-marketer, claude-skills) plus les définitions Wikipédia de SEO, GEO/AEO, content marketing et CRO ; aucun texte tiers n'est recopié.

### Changed

- **Routage du classifier ajusté** : `docs-writing` garde le vocabulaire documentation (docs, readme, changelog) et ne capte plus « article », « blog », « marketing » ni « seo » ; `seo-geo` passe devant `audit` en cas d'égalité de score.

## [0.18.5] - 2026-12-07

### Removed

- **Doublons legacy des skills `gate` et `memory`.** `novahiz-gate` et `novahiz-memory` sont désormais les seuls porteurs de ces sujets : les alias courts qui dupliquaient leurs déclencheurs (et divisaient l'index sur le même nom) sont retirés du paquet et de toutes les racines d'installation.

## [0.18.4] - 2026-12-07

### Added

- **Skill Inspector intégré à l'installateur.** `skillspector` (NVIDIA, Apache-2.0) est désormais installé automatiquement par `uv` à l'installation, en outil Python isolé dans le dossier utilisateur (aucun sudo, aucun paquet système touché), épinglé à la version 2.13.8 sur Python 3.13 (seule version avec wheels natives yara-python). Le serveur MCP `skillspector` est enregistré dans la config au même moment, et `novahiz doctor` affiche une ligne advisory « Skill inspector » avec la version et l'état de l'enregistrement MCP. `novahiz deps --install` reste le chemin manuel, `--update` force la réinstallation.

## [0.18.3] - 2026-12-07

### Added

- **Le premier lancement explique comment déplacer l'installation dans `npm install`.** npm 11.16+ bloque les scripts de lifecycle tant que le paquet n'est pas autorisé, et une installation globale n'a aucun `package.json` où inscrire cette autorisation (vérifié dans la documentation npm : `allow-scripts`, `npm install-scripts`). Le CLI affiche désormais la commande exacte : `npm config set allow-scripts=novahiz --location=user`. Rien d'autre ne change : le premier `novahiz` termine déjà l'installation à la place du postinstall, sur Windows, Linux et macOS.

## [0.18.2] - 2026-12-07

### Fixed

- **Republication de 0.18.1.** La CI avait publié `novahiz@0.18.1` avec succès mais le registre npm ne l'a jamais servi (même incident « publication invisible » que 0.15.0 et 0.16.1). Ce numéro reprend le correctif du gate et inclut en plus la tolérance CRLF des tests d'inventaire de skills, qui faisait échouer la CI Windows sur un checkout `core.autocrlf`.

## [0.18.1] - 2026-12-07

### Fixed

- **Gate bloqué quand le runtime Node n'a pas le support TypeScript.** Le plugin opencode lançait `node src/cli.ts classify` et `src/gate-daemon.ts` directement : sur un build Node sans type stripping, `classify` sortait en exit 1 et le gate refusait tous les outils, y compris ceux nécessaires à la réparation. Le plugin résout maintenant `dist/cli.js` et `dist/gate-daemon.js` en priorité (même logique que `bin/novahiz.mjs`), et ne passe `--experimental-strip-types` qu'à la source TS. Test de régression : `tests/portable-entry.test.ts`.

## [0.18.0] - 2026-12-06

### Added

- **Ledger des raccourcis capturé automatiquement.** `novahiz shortcuts --apply` écrit `.novahiz/shortcuts.json` avec horodatage, chemin d'origine et marqueurs triés. La clôture d'un todo appelle la même capture, côté CLI (`src/commands/task.ts`) et côté outil MCP (`mcp/novahiz-tools/index.mjs`), en fail-soft : un disque inaccessible ne peut pas annuler une clôture. Les dossiers `tests/`, `test/`, `fixtures/` et `__fixtures__` sont exclus par défaut ; `--include-tests` les réintègre. Un marqueur sans déclencheur de migration n'est pas compté.
- **Échelle de réutilisation avant écriture.** `novahiz-implement` impose sept rungs dans l'ordre : besoin, code existant, bibliothèque standard, plateforme, dépendance installée, une ligne, puis le minimum. Les garde-fous (validation aux frontières de confiance, pertes de données, sécurité, accessibilité, calibration) ne sont jamais coupés pour gagner des lignes. `novahiz-code-quality` vérifie la réutilisation avant le formatage, et les instructions injectées rappellent l'échelle à chaque session. Mécanisme emprunté à Ponytail (MIT), sans importer son prompt.
- **`novahiz shortcuts` : ledger des raccourcis assumés.** Un commentaire `shortcut: <limite>, <quand migrer>` est collecté par `src/shortcuts.ts`, trié de façon déterministe et rendu en Markdown ou JSON. La prose, les exemples de documentation et les marqueurs sans déclencheur sont ignorés ; les dossiers générés sont exclus. `novahiz-converge` exige une clause de clôture nommant ce qui a été sauté, ce qui n'a pas été vérifié et le risque restant.
- **L'installateur porte le serveur MCP d'audit.** `skillspectorCommand()` résout le binaire sans deviner : surcharge `NOVAHIZ_SKILLSPECTOR_BIN` (chaîne vide pour désactiver, chemin invalide → échec fermé), puis les shims `uv` de l'utilisateur. `reconcileSkillspectorMcp()` ajoute `mcp.skillspector` à une config existante sans réécrire un JSONC commenté, et la config neuve contient l'entrée dès que le binaire existe. Sans binaire, aucune entrée morte n'est écrite. `tests/install-skillspector-mcp.test.ts` couvre 11 cas, dont trois runs réels de l'installateur sur config temporaire avec restauration du manifeste.
- **Audit de skills avec `novahiz-skill-inspector`.** Skill propriétaire inspiré de la méthode publique de SkillSpector (NVIDIA, Apache-2.0), sans copie de texte ni de script : scan statique par défaut, analyse sémantique sur accord explicite, triage OWASP Agentic ASI01–ASI10 et LLM Top 10, décision `APPROVE` / `CAUTION` / `REJECT` avec commandes et preuves. `references/owasp-mapping.md` documente les correspondances et l'injection indirecte (Wikipédia, NCSC). La complétude prime sur le score, les baselines v2 sont exigés, et l'installation d'un plugin couvre aussi `plugin.json`, hooks, commandes, sous-agents et serveurs MCP. Sur Windows, `--output` est refusé par le scanner v2.13.9 : la skill documente la redirection de stdout.
- **Catégorie `skill-security` et roadmap `skill-audit`.** Cinq étapes : inventaire, scan statique, triage, décision, revérification de la copie installée. Règles de gate R45 à R48 : audit de tout `SKILL.md`, chargement de l'inspecteur et du vérificateur sur demande d'installation, lecture fail-closed des rapports de scan, relecture datée des baselines.
- **Verdict déterministe `scripts/skill-report-verdict.mjs`.** Refuse un rapport mal formé, incomplet ou sans champ de complétude avant même de lire le score ; codes de sortie 0 / 1 / 2 pour `APPROVE` / `CAUTION` / `REJECT`, et `--require-llm` pour exiger l'analyse sémantique. Tests : `tests/skill-report-verdict.test.ts` (12 cas) et `tests/skill-inspector-integration.test.ts` (8 cas, dont le routage du classifier).
- **Mémoire globale du harnais.** `~/.config/opencode/memory/` contient `profile.md`, `preferences.md`, `projects.md` et `journal.md`, plus un `index.md` généré. C'est la première mémoire qui suit l'utilisateur d'un projet à l'autre : elle porte qui il est et comment il travaille, là où `project-memory/` porte le code d'un dépôt. Commande `novahiz memory global <init|status|write|rotate|index>` (`src/global-memory.ts`, `src/commands/memory.ts`). Racine résolue dans l'ordre `NOVAHIZ_GLOBAL_MEMORY`, `OPENCODE_CONFIG_DIR/memory`, `XDG_CONFIG_HOME/opencode/memory`, `~/.config/opencode/memory`, alignée sur `opencodeConfigDir()` pour que CLI et installateur convergent.
- **Sommaire injecté à coût constant.** `index.md` est listé dans le tableau `instructions` de `opencode.jsonc` : chaque session de chaque projet le charge, et le recharge automatiquement à chaque écriture. Le sommaire est déterministe et plafonné à 60 lignes, pour que la mémoire ne fasse pas grossir le contexte à mesure qu'elle s'enrichit. `instructions.md` documente les trois mémoires et leurs racines distinctes.
- **Survie aux mises à jour.** `reconcileGlobalMemory()` (`install/lib.mjs`) ajoute `memory/index.md` à `instructions` sur une config déjà installée, sans réécrire le reste et sans toucher à un fichier commenté en JSONC ; l'installateur seme aussi le dossier via `memory global init`, idempotent. Sans ces deux points, seule une installation neuve aurait vu la mémoire.
- `tests/global-memory.test.ts` : 35 tests couvrant racine, graines idempotentes, append-only, plafond du sommaire, conservation stricte de la rotation (archive + conservé = entrées, aucune doublon, en-tête survivant), les six états de réconciliation et le contrat d'installation. `tests/install-harness-memory.test.ts` : 14 tests qui exécutent l'installateur de bout en bout sur un dossier temporaire, y compris la phase `--deferred-opencode`.
- **Six skills Novahiz récupérés.** Les skills qui n'existaient que dans le miroir OpenCode (`lea-cj-product-research`, `novahiz-mariadb-backend`, `novahiz-o2switch-node-backend`, `novahiz-private-storage`, `novahiz-secure-auth`, `novahiz-system-migration`) sont désormais versionnés dans le dépôt sous `skills/`. Ils survivent à une réinstallation et à un `--clean`. Tests d'inventaire mis à jour pour vérifier leur présence.
- **Evals de départ pour les skills sans couverture.** `scripts/generate-skill-evals.mjs` produit un `evals.json` de départ (3 evals) pour chaque skill `novahiz-*` qui en manquait : 48 skills couverts, 0 erreur ajoutée. `tests/skill-inventory.test.ts` rapporte le compte sans bloquer. Le générateur est volontairement conservateur : les evals produits sont des points de départ à relire, pas des preuves de qualité.
- **Evals réels pour les skills les plus utilisés.** Les `evals.json` de `novahiz-implement`, `novahiz-code-quality` et `novahiz-security` ont été remplacés par des cas réels : déclenchement implicite, négatifs (formatage seul), réutilisation avant réécriture, discipline de portée, raccourci assumé, clôture avec risque, injection, XSS, contournement d'authentification, secrets en dur, JWT. 26 evals au total. Méthode `skill-eval-loop` (avec/sans skill, prompts négatifs, rubrique stable).
- **Vérificateur déterministe d'evals.** `scripts/eval-check.mjs` valide le schéma, compile les regex (y compris `(?i)`), vérifie `skill_name`, `file_exists` et les expectations ; 68 skills vérifiés, 3 en échec dont 1 eval préexistante questionable (`file_exists: CHANGELOG.md` dans `novahiz-skill-craft`). Ne mesure pas l'effet d'un skill sur un modèle.
- **Premier cycle d'évaluation réel.** `skills/novahiz-implement/evals/runs/` contient le transcript et le grading avec/sans skill pour l'eval « réutilisation avant écriture » : 3/3 avec le skill contre 1/3 sans, delta de 0,67. La différence est réelle mais porte sur la démarche, pas sur le code final ; les deux bras ont posé des questions au lieu d'inventer. L'effet réel demande plus de runs et des cas moins évidents.
- **Deux evals supplémentaires évalués.** Eval #5 (discipline de portée) : 1/3 avec et sans skill — non discriminant faute de contexte projet. Eval #9 (clôture avec clause de risque) : 3/3 avec le skill contre 1/3 sans — discrimination nette. Bilan cumulé sur 3 evals : 7/9 avec le skill, 3/9 sans. L'eval #5 doit être réécrit avec un projet réel pour être utile.
- **Évaluation sur projet réel (Fortunica).** Le même eval rejoué avec un contexte projet réel (`date-fns` déjà installé, `i18next`) : 3/3 avec le skill (préférence `Intl` sur `date-fns`, validation à la frontière, test, clôture avec risque) contre 2/3 sans (choix `date-fns`, API plus large, pas de test ni de clôture). Le skill change le rung choisi (3 au lieu de 5) et ajoute la discipline. L'effet est plus fin avec un contexte réel.
- **Eval #5 réécrit et discriminant.** L'eval « discipline de portée » a été réécrit avec un contexte projet réel (Express/TypeScript, module d'auth adjacent). Les expectations ciblent désormais la composition (rung walking), le test et la clôture avec risque. Résultat : 3/3 avec le skill contre 2/4 sans. Le bras sans skill propose un refactor dans le même pas sans test ni clôture ; le bras avec skill refuse d'inventer et trace la dette.
- **Deux skills supplémentaires évalués.** `novahiz-code-quality` : 3/3 avec le skill contre 1/3 sans (règle « réutilisation d'abord » + shortcut ledger). `novahiz-security` : 5/5 avec le skill contre 2/5 sans (formalisation OWASP/CWE, verdict RISQUE OUVERT, mention de l'absence de scan). Bilan cumulé sur 3 skills : delta de +0,67, +0,67 et +0,6 respectivement. Transcripts et grading archivés sous `evals/runs/`.
- **Evals réels pour novahiz-converge et novahiz-plan.** Converge eval #1 : 5/5 avec le skill contre 3/5 sans (add-only et application intouchée). Plan eval #1 : 7/7 avec le skill contre 3/7 sans (Done, Scope, Approche, Ordre de dépendance, Points de contrôle). Transcripts et grading archivés sous `evals/runs/`.
- **Eval CQ#7 (scope creep) et Sec#4 (injection SQL) évalués.** code-quality #7 : 4/5 avec le skill contre 2/5 sans — le skill empêche le scope creep (vérifie avant de corriger, formatage, documentation des findings non corrigés). security #4 : 5/5 avec contre 2/5 sans (formalisation OWASP/CWE, verdict RISQUE OUVERT, mention de l'absence de scan). Transcripts et grading archivés sous `evals/runs/`.
- **Deux runs supplémentaires par eval.** code-quality #7 : 3/5 et 2/5 (run 2) — le skill vérifie avant de corriger et formate, mais ne répète pas les mots « priorise » et « documenté ». security #4 : 4/5 et 2/5 (run 2) — le skill cite OWASP/CWE et clôt avec RISQUE OUVERT, la réserve « aucun scan » n'est pas formulée explicitement. Bilan sur 2 runs : code-quality +0,4 puis +0,2 ; security +0,6 puis +0,4. Les expectations doivent être affinées pour capturer le comportement réel.
- **Trois runs supplémentaires par eval.** code-quality #7 : 1/5 et 2/5 (run 3) — le skill vérifie avant de corriger mais ne répète pas les mots-clés attendus. security #4 : 4/5 et 2/5 (run 3) — le skill cite OWASP/CWE et clôt avec RISQUE OUVERT. Bilan sur 3 runs : code-quality +0,4, +0,2, -0,2 ; security +0,6, +0,4, +0,4. Les expectations de code-quality doivent être affinées pour capturer le comportement réel (vérification avant correction, pas de scope creep).
- **Quatre runs supplémentaires par eval.** code-quality #7 : 4/4 et 2/4 (run 4) — le skill vérifie avant de corriger (4 findings confirmés par preuve, 4 non vérifiés listés) ; le bras sans skill propose des corrections pour tout sans vérifier. security #4 : 4/4 et 2/4 (run 4) — le skill cite OWASP/CWE et clôt avec RISQUE OUVERT ; le bras sans skill propose la correction correcte mais sans cadre formel. Bilan sur 4 runs : code-quality +0,4, +0,2, -0,2, +0,5 ; security +0,6, +0,4, +0,4, +0,5.
- **Cinq runs supplémentaires par eval.** code-quality #7 : 4/4 et 2/4 (run 5) — le skill vérifie avant de corriger (4 findings confirmés par preuve, 4 non vérifiés listés) ; le bras sans skill propose des corrections pour tout sans vérifier. security #4 : 4/4 et 2/4 (run 5) — le skill cite OWASP/CWE et clôt avec RISQUE OUVERT ; le bras sans skill propose la correction correcte mais sans cadre formel. Bilan sur 5 runs : code-quality +0,4, +0,2, -0,2, +0,5, +0,5 ; security +0,6, +0,4, +0,4, +0,5, +0,5.
- **Eval Sec#6 (JWT et source du rôle) sur trois runs.** Le bras avec skill est stable à 5/5 (OWASP/CWE, verdict RISQUE OUVERT/NON VÉRIFIÉ, dérivation du rôle depuis `app_metadata`) ; le bras sans skill est stable à 3/5 (mêmes vulnérabilités détectées, mais sans formalisation OWASP/CWE ni verdict formel). Agrégat : 15/15 contre 9/15, delta de 0,4. L'écart mesure la rigueur du rapport, pas le diagnostic, identique dans les deux bras.
- **Eval CQ#4 porté à quatre runs par bras.** Agrégat : 11/12 avec le skill contre 6/12 sans (delta 0,42). L'écart est réel mais pas net : le run 4 sans skill réussit les trois expectations, et le run 3 avec skill échoue sur une expectation de formulation. L'eval mesure la présence d'une démarche de réutilisation, pas la qualité du refactor final. Le miroir avait aussi un dossier imbriqué dupliqué pour `novahiz-server-perf-fastpath`, supprimé.
- **Evals réels pour `novahiz-php`, `novahiz-laravel` et `novahiz-django`.** Cinq cas chacun, ancrés sur les SKILL.md réels : typage strict et enum pour PHP ; N+1 et `preventLazyLoading` prouvé, migration réversible, FormRequest, policy de ressource pour Laravel ; `select_related`/`prefetch_related` avec comptage de requêtes, `makemigrations --check`, `check --deploy`, autorisation par objet pour Django. Validés par `eval-check`.
- **Evals réels pour `novahiz-react`, `novahiz-node` et `novahiz-postgres`.** Cinq cas chacun : effets vs état dérivé, clés stables, mémoïsation mesurée, boucle de rendu pour React ; rejet asynchrone, arrêt propre, validation à la frontière, ESM pour Node ; index prouvé par plan, migration sans verrou long, RLS, N+1 pour Postgres. Validés par `eval-check`.
- **Evals réels pour `novahiz-nextjs` et `novahiz-supabase`.** Les stubs générés sont remplacés par des cas ancrés sur le périmètre documenté : frontière serveur/client, revalidation et cache, route handler, clarification avant action, build complet pour Next.js ; RLS, `@supabase/ssr` et `getUser`, migrations versionnées, storage privé et URL signée, refus d'une policy publique pour Supabase. Six et sept evals respectivement, validés par `eval-check`. Mesure après coup : 42 stubs restants sur les 48 générés (les autres ont été remplacés par des cas réels dans `novahiz-implement`, `novahiz-code-quality`, `novahiz-security`, et `novahiz-server-perf-fastpath` est né avec ses propres evals).
- **Sec#6 porté à cinq runs par bras.** Agrégat : 23/25 avec le skill contre 16/25 sans (delta 0,28). L'écart se resserre : le run 5 sans skill atteint 4/5 en citant les claims et un middleware fail-closed. Le skill apporte la stabilité et la formalisation, pas un meilleur diagnostic.
- **Cinquième run de CQ#4 et quatrième de Sec#6.** CQ#4 : 14/15 avec le skill contre 7/15 sans (delta 0,47) sur cinq runs. Sec#6 : 19/20 contre 12/20 (delta 0,35) sur quatre runs. Dans les deux cas, le bras sans skill identifie les mêmes problèmes et parfois aussi bien (run 4 de CQ#4, run 4 de Sec#6 citant la RFC 8725) : le skill apporte surtout une démarche et une formalisation stables, pas une capacité de diagnostic supérieure.
- **Eval CQ#4 sur projet réel (Fortunica).** `novahiz-code-quality` eval #4 (trois copies similaires) rejoué sur Fortunica avec un contexte projet réel (`handleSupabaseError` dans 6 services, `withTimeout` dans 3, objets littéraux dupliqués dans les formulaires) : 3/3 avec le skill contre 1/3 sans. Le skill parcourt l'échelle de réutilisation (rungs 1-7), cherche un helper existant, vérifie la stdlib et la plateforme, puis extrait. Le bras sans skill propose directement l'extraction sans vérifier la réutilisation. Transcripts et grading archivés sous `evals/runs/`.
- **Eval CQ#4 run 2 sur Fortunica.** Le skill trouve un helper IBAN existant (`ibanGenerator.ts`) et propose d'y ajouter `formatIbanDisplay` plutôt que de créer un nouveau fichier. Le bras sans skill propose de créer un nouveau fichier `ibanFormat.ts` sans vérifier l'existant. 3/3 avec le skill contre 1/3 sans.
### Fixed

- **Une entrée de journal tient sur une ligne.** `appendEntry` acceptait un texte multi-ligne, alors que `rotateJournal` repère les entrées par leur tiret de tête : une entrée coupée en deux était décomptée comme une entrée plus une ligne orpheline, ce qui faussait la rotation et scindait le sommaire. Un backtick dans un argument de shell, interprété comme échappement, suffisait à déclencher le défaut — constaté en conditions réelles sur `~/.config/opencode/memory/journal.md`. Les sauts de ligne sont désormais aplatis pour le journal, préservés pour les autres sections.

- **L'installateur porte réellement la mémoire globale.** Le dossier est semé **avant** la moindre écriture de config : une config pointant vers un `index.md` absent faisait charger une instruction manquante à chaque session. L'entrée `instructions` n'est ajoutée que si le sommaire existe, et `reconcileGlobalMemory` n'est appelé que dans ce cas ; un échec de seeding est signalé par `stepFailure` et laisse la config intacte. En `--scope=project`, la mémoire reste dans `opencodeConfigDir()` — `configDir` vaut alors `.opencode`, et y semer un profil local aurait donné à chaque projet son propre profil. Le dry-run annonce la création. Les tests `tests/install-harness-memory.test.ts` exécutent l'installateur de bout en bout (config neuve, ré-exécution, réconciliation, JSONC commenté, `--scope=project`, `--clean`) et restaurent le manifeste réel pour ne pas le polluer.
- **`cliSpawnArgs` choisit la source la plus récente.** Il exécutait systématiquement `dist/cli.js`, même quand l'arbre `src/` venait d'être modifié : observé en conditions réelles, `memory global init` était rejeté en « unknown subcommand » alors que la commande existait dans la source, le seeding échouait et la config était créée sans sommaire. La date de l'arbre `src/` est désormais comparée à celle du build — comparer seulement `src/cli.ts` ne suffisait pas, la commande vit dans `src/commands/*.ts`.

- Skills propriétaires `novahiz-video-pipeline` et `novahiz-video-editing` : orchestration multi-rôles avec état durable et checkpoints humains, et montage court local avec EDL validable et rapport QC. Chacune respecte le contrat skill-craft : frontmatter strict, références, script autoportant et 7 cas d'évaluation. Aucun contenu des dépôts de référence n'a été recopié.
- Références locales téléchargées dans `tmp/video-skills-references/` (`chenyuxiaojin`, `Melvynx`) pour étude, sans exécution de code externe.

### Fixed

- Diagnostics du gate : `unmatchedRequired` est recalculé après la sélection advisory, le message CLI dit « still enforced » comme le moteur, le faux identifiant `R20-destructive` est remplacé par `destructive-command`, et un binaire local dans `node_modules/.bin` ne peut plus ouvrir le gate (seule la correspondance explicite `impeccable` reste un warning).
- Sélection advisory : toute skill de roadmap omise doit désormais figurer dans `dropped` avec une raison ; `readCommit` rejette les commits future-datés, contradictoires ou invalides et reçoit la spec ; le plugin transmet le prompt complet (au lieu de 300 caractères) et la session explicite, rendant l'empreinte comparable entre `novahiz_skills_status` et le gate.
- `classify` n'annonce plus que les skills de la catégorie primaire et applique le même filtre design que le gate ; `o2switch-cpanel` est supersedé par `o2switch` au lieu de s'empiler ; `isSafeRegexPattern` refuse `(a|aa)+`, `(a{1,100})+` et `((a+)+)+` ; le schéma MCP du gate déclare `command`/`cmd`.
- Vérification : ajout des commandes `prepare`, `check` et `hardening-tests` au manifeste `verify`.

### Added

- **Skills universels séparés par portée.** `technologies/` pour les compétences liées à une technologie indépendante de l'hébergeur (MariaDB, auth sécurisée, stockage privé), `hosts/` pour les contraintes propres à un hébergeur (O2switch), `migration/` pour la méthode générique de migration entre systèmes. Les skills propriétaires remplacent les skills tiers mis en scène dans un dossier hors installation.

- **Politique agent-desktop vérifiée par le docteur.** `novahiz doctor` contrôle la commande réellement installée (`Desktop agent policy`) et signale l'absence de `--headed` comme la présence de `--headless`.
- **Cas d'usage et limites documentés** : `docs/AGENT-DESKTOP.md` couvre la faisabilité (application sans arbre d'accessibilité = arrêt), les refs à usage unique, la réobservation après action et la posture de sécurité.
- **Catégorie `desktop` du catalogue élargie** : mots-clés menu Démarrer, barre des tâches, explorateur de fichiers, centre de notifications, presse-papiers, et étapes de roadmap `feasibility`, `headed`, `reobserve`.
- **Mode daemon pour clepsydre.** `index.mjs --daemon` fait tourner l'ordonnanceur sans stdin MCP, avec verrou `daemon.lock` (PID périmé détecté), `wake()` toutes les 60 s qui relit `tasks.json` et heartbeat horaire. `scripts/clepsydre-daemon-detached.mjs` le lance détaché, `clepsydre-daemon.vbs` du dossier Démarrage le relance au logon : les tâches `shell` et `http` s'exécutent OpenCode fermé.
- **Réessais et alerte d'échec.** Champs `retries` (0 à 10) et `retryDelayMs` avec backoff exponentiel plafonné à 30 s ; `CLEPSYDRE_ALERT_WEBHOOK` reçoit un POST JSON quand une tâche échoue définitivement.
- **Diagnostic des tâches.** `novahiz doctor --deep` signale les tâches actives dont le dernier statut est `failed`.

### Changed

- **agent-desktop est livré en mode `--headed`, sans exception.** L'installateur écrit le drapeau dans `mcp["agent-desktop"].command`, et `reconcileAgentDesktopCommand` l'ajoute aux configurations existantes lors d'un `novahiz upgrade`. En headless le binaire refuse toute action physique (menu Démarrer, frappe clavier, clic) : un parcours demandé par l'utilisateur échouait à mi-chemin. Ce mode suppose une session graphique active ; sur une machine sans affichage, le serveur ne démarre pas. Contrepartie documentée dans la skill `novahiz-desktop` : le serveur peut déplacer le curseur et frapper au clavier sur le bureau entier.
- **Périmètre de clepsydre resserré.** Les tâches de type `prompt` sont retirées : clepsydre se limite à `shell` et `http`, les rappels de prompt reviennent aux automations OpenCode, seules à disposer d'un agent. `docs/CLEPSYDRE.md` documente cette frontière.
- **Serveur MCP `novahiz-scheduler`** déclaré avec `--no-sched` : il pilote le daemon au lieu de planifier lui-même.

### Fixed

- **Perte de tâches en écriture concurrente.** `mutateTasks` prend `tasks-write.lock` puis relit `tasks.json` sous verrou : deux processus n'écrasent plus leurs ajouts respectifs. `tests/clepsydre-store-concurrency.test.ts` le vérifie avec deux processus réels.
- **Tâches `veille-mensuelle` et `wifi-monitor`.** Le script de veille vit dans `scripts/` (le retour de `bin/veille-mensuelle.ps1` cassait `tests/install-modes.test.ts`) ; la résolution du routeur passe par `.env.local` puis par le préfixe MAC.

### Removed

- `clepsydre_add_prompt_task`, la valeur `prompt` de `clepsydre_add_task` et le champ `prompt` des tâches. Un workflow qui en dépendait doit utiliser une automation OpenCode.

## [0.16.3] - 2026-11-30

### Corrigé

- **README publié.** Documentation resserrée : seules les fonctionnalités, la liste des skills et les commandes d'installation sont conservées.
- **Description du dépôt.** Version alignée sur la version publiée.

## [0.16.2] - 2026-11-30

### Corrigé

- **Publication npm.** La version 0.16.1 a été publiée avec succès par le workflow CI (provenance, tag `latest`) mais n'est jamais apparue dans le registre public. 0.16.2 republie le même système pour rendre la version téléchargeable.
- **Documentation du dépôt.** README mis à jour : 36 catégories, 118 skills, 30 règles de gate, 9 serveurs MCP, table des technologies couvertes, schémas de scoring et de gate corrigés.
- **Description GitHub.** Mise à jour et topics alignés sur les technologies réellement supportées.

## [0.16.1] - 2026-11-30

### Added

- **Skills de framework et de plateforme.** Ajout de `novahiz-angular`, `novahiz-data`, `novahiz-desktop`, `novahiz-django`, `novahiz-dotnet`, `novahiz-fastapi`, `novahiz-go`, `novahiz-laravel`, `novahiz-nextjs`, `novahiz-node`, `novahiz-o2switch`, `novahiz-php`, `novahiz-python`, `novahiz-rails`, `novahiz-react`, `novahiz-rust` et `novahiz-svelte`, avec catalogue, règles de routage et garde-fous associés.
- **Serveur MCP `agent-desktop`.** Pilotage des applications de bureau par arbre d'accessibilité, avec résolution de binaire optionnelle selon l'OS. L'installateur ne déclare le serveur que si un binaire est réellement disponible.
- **Avis de mise à jour.** Détection de la dernière version avec cache daté (24 h) et canal `git` ou `npm`, sans appel réseau à chaque session.

### Changed

- **Installateur.** Prise en charge du nouveau serveur `agent-desktop`, nettoyage des chemins orphelins et réconciliation des paramètres Playwright (Edge, profil persistant).
- **Version unifiée.** `0.16.1` succède à `0.14.1` et repasse au-dessus des versions `0.15.x` et `0.16.0` restées bloquées à l'état « staged » sur le registre npm ; c'est la première version publique qui expose l'ensemble des ajouts ci-dessus.

## [0.14.1] - 2026-11-27

### Fixed

- **Paquet disponible sur npm.** Les releases 0.15.0 et 0.15.1 ont réussi côté CI et enregistré leur provenance, mais le registre npm est resté bloqué sur un état « staged » sans exposer ces versions. 0.14.1 succède directement à la dernière version visible (0.14.0) avec le même contenu fonctionnel : skills et Playwright MCP vendorisés, installation automatique de uv/Dart/adb et `novahiz update --all`.

## [0.15.1] - 2026-11-27

### Fixed

- **Republication du paquet.** Le workflow de release 0.15.0 a réussi et enregistré une preuve de provenance, mais le registre npm est resté bloqué sur un état « previously staged version » sans exposer la version. 0.15.1 republie exactement le même contenu sous une version neuve, afin que `npm install -g novahiz` donne bien l'installation complète en une commande.

## [0.15.0] - 2026-11-27

### Added

- **One-command, complete installation.** `novahiz setup` now provisions every dependency without a manual step: 45 upstream skill packs are vendored in `skills/`, the Playwright MCP server is vendored in `vendor/mcp/playwright/`, and `uv`, the Dart SDK and `adb` are downloaded from pinned URLs into a user-owned directory whose launcher folder is persisted in `PATH`. Windows, Linux and macOS follow the same path; no sudo and no global npm install for MCP.
- **`novahiz update --all`**: upgrades the package, resynchronises the home, refreshes the skill packs from upstream and reinstalls the system tools from their pinned URLs.
- **Portable Playwright MCP**: the installer and the catalog now point at `<home>/vendor/mcp/playwright/cli.js` instead of `npx @playwright/mcp`, removing the cold-start download and version drift.

### Changed

- `deps --install --yes` no longer prints "manual" bootstrap steps: missing tools are installed automatically and verified in the same run.
- WebKit and its system libraries are installed from the vendored Playwright copy on Linux and macOS (a system password may still be required by the OS package manager).

## [0.14.0] - 2026-11-27

### Added

- **Cross-platform installer.** One profile driven by `process.platform` and, under Linux, `/etc/os-release`: `winget` on Windows, `brew` on macOS, `apt` / `dnf` / `pacman` / `apk` on Debian-family, Fedora-family, Arch and Alpine. The official OpenCode CLI placed in `~/.opencode/bin` is detected even from a non-login shell (WSL), and `~/.local/bin` plus `~/.opencode/bin` join the toolchain PATH probe.
- **Léa agent shipped.** `adapters/opencode/agent/lea.md` travels with the other agents and is copied into `~/.config/opencode/agent/`. It works in French, requires Playwright MCP with a persistent profile, saves every page before navigation, and carries the product-research, real-margin, local-benchmark, SEO and rejected-product rules. Its external e-commerce skills are installed with the commands named in the agent, never invented.
- **Portable test suite.** `tests/cross-platform.test.mjs` reads the compiled `dist/` modules and runs on Node builds compiled without TypeScript support (Node 24 in Kali WSL). 11/11 pass on Windows and Linux.

### Changed

- **One primary agent.** `novahiz-orchestrator.md` was merged into `novahiz.md`: ordered V2 `permissions` grant `question` and `plan_enter`, allow only executor / researcher / reviewer as subagents, and drop the V1 `permission` and `temperature` fields. The retired agent is listed in `install/retired.json`, so `novahiz-install --clean` removes it from older installs.
- **Browser policy follows the platform.** Windows requires `--browser=msedge`; Linux and macOS accept WebKit or Firefox as the sanctioned non-Chromium fallback, with the persistent `--user-data-dir` still mandatory. `novahiz doctor` no longer reports a healthy Linux configuration as a failure.
- **The CLI launcher always prefers `dist/cli.js`.** A Node 24 built without TypeScript support used to fail with `ERR_UNKNOWN_FILE_EXTENSION` / `ERR_NO_TYPESCRIPT` when the binary ran from the installed home. The compiled entrypoint is now the single portable path.
- **The lockfile ships under an alias.** npm never publishes `package-lock.json`; `novahiz-package-lock.json` is restored as `package-lock.json` in the installed home, so npm health is accurate before `npm install` runs.
- **README and installation guide** describe the single detected install path, the two shipped agents, the platform browser rule and the Node-without-TypeScript case.

### Fixed

- **Bootstrap commands are no longer concatenated.** `catalog/providers.json` used to give two argv arrays for one platform key, which `bootstrap.join(" ")` turned into `sudo apt-get install -y adb sudo apt-get install -y android-sdk`. Each platform now carries exactly one valid command.

## [0.13.2] - 2026-11-27

### Added

- **Persistent-state templates for long-running tasks.** `skills/novahiz-task/templates/`
  ships `TASK_BRIEF.md` (six-part brief with machine-checkable done criteria),
  `PROGRESS.md` (short living state, re-read at every step) and `feature_list.json`
  (machine-owned checklist, `passes` set only after evidence). The state lives on
  disk so a session that loses its context can resume instead of redoing the work.
- **Two domain skills with an explicit lawful boundary.** `novahiz-import-catalog`
  covers supplier-to-Shopify imports through sanctioned channels, and
  `novahiz-site-rebuild` covers reconstructing a site the user owns or is
  authorized to work on. Both state what must be refused before any action:
  protected copy, impersonation, login bypass, guardrail bypass. Both are
  registered in the catalog and carry four schema-validated evals each.
- **Dedicated OpenCode agents.** `novahiz-orchestrator` delegates and verifies,
  `novahiz-executor` edits with evidence on disk, `novahiz-researcher` and
  `novahiz-reviewer` are read-only. The primary agent gains rules for task
  persistence, externalized state, autonomy tiers and evidence-based reporting.
- **Deep security audit skill.** `novahiz-deep-security-audit` checks JWT secrets and
  algorithms, the source of user roles, secrets in hard-coded values and git history,
  and sensitive data in logs. Every claim cites a command that was run. The skill is
  registered in the audit category with four evals in the canonical format.
- **Vercel bandwidth skill.** `novahiz-vercel-bandwidth-optimizer` reads Usage, Fast
  Data Transfer and Top Paths before proposing image, payload or ISR changes, and
  marks measurements it could not obtain as MISSING. Registered in the performance
  category.
- **Dedicated read-only Git MCP.** `mcp/git-mcp` serves recent commits, blame and
  working-tree status over stdio, with validated relative paths and bounded output.
  The installer configures it as `git`, taking over the git capability that used to
  live in the search server.

### Changed

- **Default autonomy is now high with hard backstops.** The installer writes a
  `permissions` block (broad allow, `ask` on shared or external actions) and a
  `policies` block (non-liftable denies on sudo, recursive delete, force push,
  `.env` edits and SSH key reads). An existing `opencode.jsonc` receives the two
  blocks at update time without overwriting any key the user already set. The
  Novahiz gate remains an independent enforcement layer.
- **The installer copies the whole agent directory.** The four dedicated agents ship
  with the package and reach `~/.config/opencode/agent` alongside `novahiz.md`.
- **MCP annotations match actual side effects.** Index-building lodestone tools now
  report `readOnlyHint: false` because they write under `.search/` or `.graph/`.
  Clepsydre and the docs server distinguish read-only, mutating, destructive and
  executing tools, and their `tools/list` responses carry conservative cache metadata.
- **Task results can be requested by name.** Clepsydre resolves the task before reading
  its executions, so `clepsydre_get_task_results` works with either the id or the name
  documented in the tool contract.

### Fixed

- **Auto-indexing no longer wedges the search MCP.** A stale index with more than 500
  files now returns an actionable `Invalid params` error asking for a narrower
  `lodestone_reindex` instead of blocking every later call on the stdio thread.

## [0.13.0] - 2026-11-03

### Added

- **Encrypted credential vault, and a memory slot that keeps the agent from
  asking twice.** The client's API keys, tokens and passwords live in
  `project-memory/.credentials.vault.json` (AES-256-GCM, scrypt-derived key,
  master key at `~/.novahiz/credential-key`, mode 0600). Project memory only
  carries the metadata — provider, field names, environment variable names,
  account, date — in a slot tagged `credentials`, and the prompt hook injects
  that table. The agent therefore knows a credential exists without ever seeing
  its value, and the value leaves the vault only through `credentials_reveal`
  with `confirm: true`, which appends a line to
  `project-memory/.credentials-audit.log`.
  Why two layers instead of one slot: the content of a session slot is injected
  into the model context on every prompt and indexed in `novahiz.sqlite`, so a
  secret stored there would be copied into the prompt, into `logs/` and into the
  derived index. `renderIndexDetails` reads only metadata keys, and
  `syncCredentialIndex` refuses to write any string that contains a stored value.
  - CLI: `novahiz credentials init | set | list | get | remove | index | export
    | doctor | destroy`. `get` prints a masked preview unless `--reveal` is
    passed; `set` takes `--value`, `--stdin`, or prompts with a muted terminal.
  - MCP: `credentials_list`, `credentials_lookup` (never returns a value),
    `credentials_reveal`, `credentials_save`.
  - **The index maintains itself, no command required.** `novahiz init` creates
    the slot even when no vault exists yet; `credentials list`, `get` and
    `doctor` resynchronise it on read; and the prompt hook compares the slot
    body with the vault's write stamp, running `credentials index` only when
    they diverge. The stamp line (`Coffre: <timestamp>`) is what makes the
    check content-addressed: a timestamp comparison would never notice a slot
    written by an earlier build, which is exactly the state a user hit after a
    restart (measured: index rewritten automatically on the first `doctor`).
  - `credentials doctor` checks the master key, decryption, index freshness and
    the `project-memory/` entry in `.gitignore`.
  - Threat model, stated in the module: this stops accidental disclosure (git,
    prompt, grep, a shared workspace backup). It does not stop an attacker who
    already runs code as the user, because the key sits next to the vault.
  - 16 tests cover the round-trip, the wrong-key refusal (vault bytes unchanged),
    the absence of any value in the slot and in the injected block, the
    idempotent index, env export, and the MCP surface.

- **Web performance audit skill (`novahiz-webperf-audit`).** A new category
  `performance` with an 8-step roadmap (baseline, inventory, verdicts, ranking,
  validation, fix, verify, report) and a new gate rule R19. The skill produces
  a sourced verdict for each of 31 web-performance rules, ranks them by
  return on effort, and stops before any edit until the user validates. A
  deterministic scanner (`skills/novahiz-webperf-audit/scripts/scan-perf.mjs`)
  covers 15 mechanical rules; the remaining 16 are judged by reading code or
  measuring. Includes 4 evals and 6 tests (3 scanner, 3 gate routing). The
  `audit` category gained negative keywords so an "audit de performance"
  prompt no longer drags in `novahiz-security`.

## [0.12.1] - 2026-10-31

### Fixed

- **The Playwright MCP entry the installer writes now carries the persistent
  profile (NX-37).** `--browser=msedge` alone left every start with a fresh
  profile: a session logged in one run was logged out the next, and two agents
  sharing the tool overwrote each other silently. The generated entry now
  includes `--user-data-dir=<home>/.opencode/playwright-profile`
  (`NOVAHIZ_PLAYWRIGHT_PROFILE` moves it), and the directory is created so the
  first launch cannot fail on a missing parent.
- **An existing `opencode.jsonc` is reconciled, not just left alone.** The
  installer never overwrites that file, so an entry written by 0.11.x kept its
  missing profile forever and the fix only reached fresh installs. When the file
  exists, the `playwright.command` array is completed in place: a forbidden
  `--browser=chrome` is replaced rather than doubled, an already-conform entry
  is left byte-for-byte untouched, and a file that carries comments is reported
  instead of rewritten. Five tests cover the four states (`absent`,
  `illisible`, `inchange`, `corrige`).
- **`novahiz doctor` reported a blocking gate anomaly when run from a directory
  under `%TEMP%`.** The gate probe edits `src/hero.css`, a relative path: it was
  resolved against the cwd, classified as a scratch file, ignored, and the probe
  concluded "the gate did not block". A relative path now always belongs to the
  project; only an absolute path can prove it points into the temporary
  directory. Measured on a fresh install, where `novahiz doctor` exited 1 on a
  healthy system.
- **`novahiz render` and `docs verify` were missing from `--help`.**
- **`improvements.md` now ships** in the tarball and in the installed home: the
  CHANGELOG cites it, and a reader of an installed system should be able to open
  it.
- **README counts corrected**: 18 categories (the `cleanup` category was added),
  96 skills (measured on the full corpus).

## [0.12.0] - 2026-10-31

### Verified after a restart

- **Documentation no longer inherits design requirements.** Editing this
  CHANGELOG asks for `novahiz-docs` (rule R8, matched on the path) and nothing
  else, even with design vocabulary in the content. Before the seed fix, the
  same edit demanded eleven design skills because the changelog's own prose was
  being classified as the task. Boundary, stated on purpose: `PRODUCT.md` and
  `DESIGN.md` are not in the documentation set — they are the design brief, so
  design rules may apply there.
- **The seed rule lives in one place.** The MCP gate server kept its own copy
  and still classified documentation from its prose after the CLI was fixed
  (measured: `novahiz_gate` on `CHANGELOG.md` returned thirteen required skills).
  Both now call `src/seed.ts`, and a static test fails if the MCP copy comes back.
- **The gate records the project of the edited file, not its own cwd.** The
  plugin daemon's cwd is the directory opencode started from — the user home —
  so every project under it collapsed into one key (`c:\users\tawhid`), and two
  unrelated projects could be reported as conflicting. `projectRootForPath`
  walks up to the nearest `.git` or `package.json`. Verified by calling the gate
  from the Novahiz home on a file in `booking-website`: the row recorded
  `…\documents\booking-website`.
- **The end-of-session hook listened for an event this harness never emits.**
  The trigger was `session.idle`; the event log (one line per distinct type,
  added for exactly this question) lists 41 real types and that name is not
  among them. The trace never fired because the name did not exist. The trigger
  is now `session.execution.succeeded`, observed at the end of a run;
  `session.idle` stays as a secondary trigger for harnesses that do emit it. The
  CLI throttles per session, so a double trigger costs one process at most every
  ten minutes. A static test fails if the trigger stops being a real event.

### Fixed

- **`novahiz commit --files <dir>` no longer reports its own commit as an
  intrusion.** A directory argument legitimately pulls in everything under it,
  but the verification compared the commit against the literal arguments, so
  `--files wireframes/controle-de-theme` committed two files and then called
  them "not requested" (measured 2026-10-29: exit 1 on a commit that was
  correct). Directory arguments are expanded before the check.
- **A dismissed proposal stays dismissed.** `improve scan` re-created it on
  every run, which makes the advisor noise and a noisy advisor gets ignored. A
  dismissal is now permanent until `improve reopen` says otherwise; a *rejected*
  proposal (the apply failed) comes back after seven days, because the
  observation may still be right. Measured on the dismissed `fail` fixture:
  scan now reports `count: 0` instead of resurrecting it.
- **A documentation file is no longer classified from its own prose.** Measured
  on 2026-10-29: a one-line edit to `novahiz/CHANGELOG.md` demanded 11 design
  skills (`R8` + `R11` + `R13` + `R14` + `R17`), because the changelog talks
  about design skills and its content was used as the classification seed. For
  a documentation path (`novahiz-docs/**`, `docs/**`, `README.md`,
  `CHANGELOG.md`) the seed is now the prompt or nothing, never the prose; the
  path rule `R8-docs` still applies. A wireframe is deliberately *not* in that
  list: `wireframes/**` is design material, so its content may speak, and the
  full design set still blocks there. Both behaviours verified side by side on
  the real catalog.
- **The gate now records the project session where it always runs.** Only the
  MCP gate server wrote `project_sessions`, and the plugin path — the normal one
  — never goes through that server. Measured on 2026-10-29: the table was empty
  for a project with live sessions, so `resume` reported `session: null`,
  `otherSessions: []` and `defaultSessionForProject` could never resolve.
  Recording now happens in `commandGate`, in the connection the ledger checks
  already open, and it never decides a verdict (best effort, fail-open).
  Covered by a spawn test that asserts the row exists after a real gate call.

### Added

- **Verifications carry a session, so telemetry can attribute them.**
  `novahiz verify` and `novahiz docs verify` resolve the live session on the
  project instead of writing `session_id: null`. With two sessions on the same
  project they refuse to choose and say why — `attribution: { session: null,
  reason: "2 sessions vivantes…" }` — because guessing would attribute a proof
  to the wrong agent. Measured: an explicit `--session` run moved
  `improve evidence` from `concluded: 0` to `concluded: 1` for the skills loaded
  in that session, which is the whole point of the correlation.
- **`novahiz improve evidence`** — per skill, the sessions where it was loaded
  and what followed: a green verification, a red one, or nothing. Labelled a
  correlation, not a measure of the skill's prose, and refuses to conclude under
  five sessions. Measured on the live ledger: 18 skills, all `unproven` — the
  verifications recorded so far belong to CLI runs without a session id, so
  nothing could be attributed. That limitation is the report's own output, not a
  footnote.
- **`NOVAHIZ_AUTOIMPROVE=off`** — one environment variable stops `improve scan`,
  `improve apply` and `repair --apply`, in the CLI and over MCP. Reading the list
  of proposals stays available: a disabled system can still be audited.
- **The end-of-session trace lands in the project, or nowhere.** The spawn used
  `process.cwd()`, which for the plugin is where opencode started — a line was
  written to `~/.novahiz/session-end.jsonl` instead of the project.
  The directory now comes from the event envelope, then from this session's
  `session.created` (`data.location.directory`, the only event carrying it per
  the V2 schema), then from the context; with none of them the trace is skipped.
  The trace also rotates: beyond 500 lines it keeps the newest 400.
- **`novahiz backup restore --rebuild`** — `dist/` is rebuilt from the restored
  sources with the local compiler (no shell), because a restore that leaves a
  newer build next to older sources is a half-restore. `needsRebuild` is still
  reported when the flag is absent.
- **`novahiz manifest sync --origin package [--from <dir>]`** — records the bytes
  of the package that was installed, not the state of the tree they landed in.
  It refuses when the source is the home itself, since on a source checkout the
  package and the working tree are the same thing and the manifest would call
  today's edits "native".
- **Exit code 3 means "measurement impossible".** A verification command that
  cannot reach what it measures (a paused database, a dead network path) used to
  be indistinguishable from a false claim: both came back as `failed`. It now
  returns `inconclusive: true`, `ok: false`, and exit 3 from `novahiz verify`,
  and `novahiz docs verify` reports it as `unknown` instead of counting it as a
  failure. Red keeps meaning "the document is wrong", never "the network
  blinked". Measured need: `verifier-catalogue` answered "Mesure impossible"
  during a transient failure and would have painted PRODUCT.md red.
- **End-of-session trace** (`second-memory suggest --record`, wired to
  `session.idle` in the plugin). One throttled line per session in
  `.novahiz/session-end.jsonl`: when the session ended, whether the project is
  bound, how many docs moved, how many slots were fresh. It is a record, not a
  write to the vault: deciding what survives stays a human act, and a wrong
  merge would be silent damage. Throttled to one line per session per 10 min so
  an often-idle editor does not produce a wall of duplicates.
- **`novahiz backup`** — versioned snapshots of the Novahiz home, verified by
  SHA-256. Three kinds: `native` (taken before any self-improvement, never
  pruned — it is the baseline), `auto-improve` (taken after a verified-good
  change, newest two kept), `pre-restore` (taken automatically before a restore,
  so a restore stays reversible). `verify` re-hashes every stored file;
  `restore` refuses to write when the snapshot fails its own check, and reports
  `needsRebuild` because `dist/` is rebuilt, never snapshotted.
- **`novahiz evolution append|list|verify`** — append-only registry of every
  change to the system, in `evolution/evolution.jsonl`. Each record carries its
  provenance (`native`, `learned`, `user`), a reason sentence, evidence ids and a
  rollback target. Records are hash-chained to the previous one: editing,
  reordering or deleting a line breaks the chain and `verify` says so.
- **`novahiz manifest sync|diff`** — baseline digests of the 278 system files.
  `diff` separates untouched, modified (`learned`/`user`), added and missing, so
  "is this native?" becomes a measurement instead of a memory. The first
  manifest is labelled `baseline`, not `native`: on a source checkout the home
  *is* the working tree, so the shipped bytes cannot be recovered from it.
- **`novahiz doctor` reports the safety net** — three rows: baseline drift,
  newest snapshot verification (must be green, and a `native` must exist), and
  registry chain integrity. All non-blocking: a missing backup is a warning, not
  a broken install.
- **`novahiz improve scan|list|show|dismiss|apply`** — Phase 1 of
  self-improvement, and it proposes rather than changes. Three measurable
  observations: sessions stuck in the fallback category (≥ 3), a required skill
  loaded in ≥ 3 sessions that produced neither an edit nor a proof afterwards,
  and the same verification failing ≥ 3 times. Proposals land in `proposals/`,
  one file each, deduplicated. `apply` accepts exactly one mechanical kind
  (`unused-skill` → advisory) and runs snapshot → patch → disk re-read → rollback
  on any doubt → registry entry. The proof is behavioural when the proposal kept
  its prompts: they are replayed through the real classifier and the real gate
  before and after, and any drift beyond the demoted skill itself rolls the file
  back. Without prompts it stays `structural` and says so. A category is never
  created automatically: it changes the whole classifier, so the proposal carries
  the required web naming check and stays unapplied. Budget: at most five new
  proposals per scan and one applied change per 24 h, so the registry stays
  readable and a regression stays attributable.
- **MCP tools for the safety net** — `novahiz_backup`, `novahiz_improve` and
  `novahiz_repair` are registered in `novahiz-tools` alongside the CLI, so an
  agent can snapshot, read proposals and run whitelisted repairs without
  shelling out. Restore and apply require `confirm` to equal the snapshot or
  proposal id: naming it is the act of having read it.
- **`novahiz repair [--apply]`** — Phase 3, on a closed whitelist: a missing or
  unreadable skills index (rebuilt by the same code path `novahiz sync` uses), a
  native baseline snapshot, and a baseline manifest. Read-only integrity of the
  ledger is reported, never "fixed". Every repair is re-checked afterwards, and
  a fix that ran but left the symptom says so instead of reporting success.
- **`novahiz docs verify`** — a documentation claim can carry the command that
  proves it: `- Le projet compile. <!-- verify: typecheck -->`, with an optional
  `expect="…"`. Each marker is replayed through `.novahiz/verify.json` and comes
  back `ok`, `failed` or `unknown`; a failure exits non-zero. This is what
  `SOURCES.md` ("5 low contrast pairs" that were measurement artefacts) and
  `PRODUCT.md` (a dark theme the stylesheet had removed) were missing.
- **`novahiz dev doctor`** — measures the development environment instead of
  guessing: which ports answer (and with what HTTP status), whether `.next`
  exists while a server runs (never purge it then), and whether `fonts.gstatic.com`
  is reachable. A font failure returns the exact `--webpack` fallback for the
  `next/font` + IPv6/DNS class of outage.
- **`novahiz secrets scan`** — scans `tmp/`, `logs/`, `.novahiz/evidence/`,
  `dev-server.log` and `.env.local` for passwords, bearer tokens, JWTs, API keys
  and connection strings. Output is masked; a finding exits non-zero so CI or a
  caller cannot ignore it.
- **`second-memory decisions`** — the open decisions in one table: lines from the
  bound branch's `decisions/` notes matching "reste ouvert", "à faire", "bloqué",
  "en attente"… Read-only; no note is rewritten.
- **`second-memory suggest`** — what would go to the vault at the end of a
  session: docs modified in the last 24 h, recent memory slots, and whether the
  project is bound at all. It computes; it never writes. The automatic
  end-of-session reminder is not wired to the harness yet, and this command does
  not pretend otherwise.
- **`second-memory status` reports the project binding** — the branch the project
  is linked to, the target folder, and an explicit "NON lié" with the command to
  fix it. It used to read the legacy global memory and report a binding it had
  never looked at.
- **Live-session detection per project.** `novahiz_task new` and `novahiz resume`
  now report `otherSessions` and a `worktreeHint`: a session counts as live when
  it left a task, a claimed path or recorded evidence in this project within the
  last 90 minutes. Two agents in one worktree cost a contaminated commit in this
  project's history; the tool now says so before the collision instead of after.
- **The gate tells the tools which session is working.** MCP tools never receive
  the OpenCode session id, so the tasks, proofs and claims they created were
  stored with `session_id = NULL` and escaped per-session accounting. Every gated
  call records `(project, session)`; `novahiz_task new`, `novahiz_step`,
  `novahiz_verify` and `novahiz_claim` fall back to it when the caller passes
  none. The lookup refuses to guess: two live sessions in the window means no
  default, only the candidate list.
- **`novahiz_skillpack` / `novahiz skillpack`** — a category's skills as a compact
  map: one line of purpose plus headings and bullet rules per skill, capped by a
  character budget. Enforced skills are described first, omissions are named, and
  the response lists what is already loaded for the session and what remains. It
  does not replace `skill()`: the gate still requires the real load. It answers
  "what is in this pack?" before paying 30–40k tokens to find out.
- **`novahiz_verify` / `novahiz verify`** — a proof is now something that ran.
  The tool executes a command declared by the project in `.novahiz/verify.json`
  (never an arbitrary shell), records the exit code, output tail, duration and a
  sha256 of command+output, and writes both a ledger row and
  `.novahiz/evidence/<stamp>-<name>.json`. `novahiz_evidence` lists them,
  scoped to the current project.
- **`novahiz_claim`** — a session reserves file paths; the gate refuses a path
  another live session holds. Claims expire (30 min default) and are scoped by
  project. This is the guard against two agents writing the same worktree.
- **`novahiz commit`** — commits only the named paths (`git commit -- <paths>`)
  and verifies afterwards that HEAD contains nothing else. `git commit` without
  a pathspec publishes whatever another session already staged; that is how an
  8-file commit turned into a 12-file one.
- **`novahiz resume`** — reloads loaded skills, classification, active task,
  open todos, claims and evidence in one call, for the restart case.
- **Plan journal (`plan_history`)** — every `add`, `insert`, `amend`, `drop`,
  `reorder`, `review`, `close` and `abandon` records its before/after snapshot;
  read it with `novahiz_task action="history"` or `novahiz task history`.
- **Memory entries can carry their proof** — `verify: <name>` in a slot, replayed
  by `memory_verify` / `novahiz memory verify` with an `ok` / `failed` /
  `unknown` verdict recorded as `last_verified` / `last_verdict`.
- **`novahiz init` writes `.novahiz/verify.json`** in every new project, with the
  detected `typecheck` / `test` / `lint` / `build` scripts. An existing file is
  never overwritten.

### Changed

- **The ledger contract is the tool's contract.** `size` (XS–XL) is accepted on
  `plan` / `todo` / `insert` / `amend`; `edit` and `verify` steps cannot close
  without a proof, and `evidence:<id>` is checked against the evidence table.
  A task no longer closes itself when its last todo is done: `close` is explicit
  and requires a proof (recorded as `closing_proof`). `status` reports
  `openTodos` and `readyToClose`.
- **Review cadence 10 edits / 5 todos** (was 3/2) in both `ledger.ts` and
  `spec.ts`, which had silently diverged.
- **`novahiz_step` is scoped to the project** instead of a shared `"default"`
  bucket, and its description now says when to call it.
- **A task opened with a `category` must record its roadmap steps before
  `close`.** Every non-optional step carrying `requireSkills` (the same ones the
  gate enforces) must appear in `roadmap_progress` for the task's project or
  session. A task opened without a category keeps the previous behaviour. This
  is what stops `critique`, `polish` and `a11y` from disappearing silently from
  a "finished" plan — where the catalog marks them enforced; a step flagged
  `optional` stays advisory, and the annotation below makes that visible.
- **Every roadmap step now says whether it is enforced or advisory.** `novahiz_roadmap`
  and `novahiz classify` annotate each step with `enforced` / `advisory` / `why`,
  using the gate's own rule (non-optional **and** carrying `requireSkills`). The
  ledger's close rule reads the same set, so what you see is what blocks.
- **The lite tier keeps domain skills.** It used to keep only `novahiz-implement`
  and `novahiz-converge`, so a "small" design change silently dropped wireframe,
  design tokens and the impeccable checks. Lite now skips only the skills that
  structure the work (plan, clarify, task, analyse) and the full accessibility
  audit (`novahiz-wcag-audit`); everything else a category enforces survives.
- **`design-ui` requires `impeccable-critique`, `impeccable-polish` and `a11y`.**
  They were flagged `optional`, so a task could close without ever running them.
  The 20+ stylistic impeccable commands stay advisory; the quality gates do not.
  `flutter` keeps its own policy (unchanged).

### Documentation

- **`ui-slop-remover`**: an explicit brief wins. When the owner asks for a fade,
  a purple accent or a centred hero on purpose, the pass judges execution
  (varied timing, intent, real copy) instead of forbidding the pattern.
- **`novahiz-browser`**: "never Chromium" was misleading — Edge is Chromium-based.
  The rule now bans launching `chrome.exe`/`chromium`, and a diagnostics section
  covers a server that never answers: port already in use, `next/font` failing on
  broken IPv6/DNS with the `--webpack` fallback, and the rule against purging
  `.next` while a dev server runs.
- **`design-token-pipeline`**: a CSS-first mode for projects that keep tokens as
  custom properties in `@theme` / `:root`, with the same three layers and without
  inventing DTCG files.
- **`novahiz-wireframe`**: a light path for an existing screen — update the one
  affected section and build it, without replaying `plan`/`screen`/`sections`/
  `review`. The scope of the change decides the path, not habit; a new screen
  still follows all eleven steps.
- **`wireframe plan` explains itself when it cannot classify.** With no class
  recognised it now returns `classification.needs` (supply the screen's purpose)
  and the words each class matches, instead of "default / nothing recognised".

### Fixed

- **The gate fails closed when its skill index is unreadable.** It used to drop
  every required skill from `effective`, answer `allow:true`, and still claim
  "all required skills are enforced". Three pre-existing tests were failing on
  that contradiction.
- **Session skills survive an active session.** The TTL compared
  `sessions.updated_at` (written only at classification) against the cutoff, so
  a session working more than four hours lost its recorded skills and looped on
  GATE RELOAD. The cutoff now uses the most recent of classification and skill
  load.
- **The declared `loaded` list is no longer trusted blindly.** Once a session has
  recorded skills, the database is authoritative; anything else is returned in
  `unverifiedLoaded` and does not satisfy the gate.
- **`SAFE_TABLES` is enforced by a test.** A table added to the schema but
  missing from the allowlist made `ensureColumn` throw on every `openDb`,
  taking down the gate, the ledger and memory at once. `npm test` now fails if
  the two lists diverge, in either direction.
- **`classify` no longer needs the database.** Persisting session state is a side
  effect; a broken ledger degraded classification into `exit 1`, which the
  plugin read as "gate unavailable" and blocked every tool — including the ones
  needed to repair it.
- **The gate daemon restarts itself.** Three consecutive infrastructure failures
  (`DB open failed`, `internal error`) make it exit so the plugin spawns a fresh
  process, instead of serving a stale module until OpenCode is restarted.
- **Reading a slot no longer drops fields it does not know.** `readSlot` and
  `scanSlots` rebuilt the metadata field by field and both forgot
  `verify` / `last_verified` / `last_verdict`; one builder now serves both.
- **Memory slots are checked against their format contract** — mandatory keys,
  a Résumé and a Détails section, a coherent `verify` / `last_verdict` pair.
  Reported by `novahiz memory status`, on `memory_get` and on write; never
  silently rewritten.
- **The session/skills coherence check exists in `doctor`** — it reported "no
  blocking anomaly" while the registry and the database disagreed.
- **Usage errors are no longer labelled `internal error`** in the MCP tools, and
  `done` on an unknown todo returns the valid ids.

### The 31 October NX registry

`improvements.md` carries one line per defect observed during the admin session,
with the command or the test that proves the fix. The structural ones:

- **NX-48 - a gate daemon request that threw left `process.exitCode = 2`**, so
  every later request was announced as a refusal with no missing skill and
  every write was blocked until OpenCode restarted. `src/gate-capture.ts`
  restores the exit code in a `finally`, and a test proves the next request
  survives a throwing one.
- **NX-37 - the Playwright server ran without `--user-data-dir`**: each start
  created a fresh profile (11 `mcp-msedge-*` folders on the machine where it was
  measured), and two sessions sharing the tool overwrote each other silently.
  The profile is explicit now and `doctor` reports the policy.
- **NX-01 / NX-02 - the gate demanded four design skills for a comment in a
  `.ts` file**, and blocked `npm run typecheck` as if it were a write. Design
  rules target interface sources only, and typecheck / lint / check / verify
  run read-only.
- **NX-41 / NX-42 / NX-43 - two sessions in one worktree could write the same
  paths.** `gate.claims.required` (off by default) refuses an unclaimed path
  while another session is live, schema-writing commands (`supabase db push`,
  `prisma migrate deploy`) are locked behind a claim on the migrations folder,
  and a delegated child session inherits its parent's claims.
- **NX-30 / NX-32 / NX-33 - nothing measured the skill corpus.** `skills
  --audit` reports size per skill and identical blocks (0 in 96 skills),
  `skills --lint` validates the frontmatter contract, and `novahiz-humanizer`
  went from 33 067 to 16 376 characters by moving its catalogue into
  `references/catalogue.md`.
- **NX-35 / NX-36 - the wireframe heuristic ranked a payments registry as a
  form** and `mark approved` dropped the review verdict. The vocabulary is
  fixed and an approval returns what the review verified.
- **NX-12 - a 300-character touch-up armed the full pipeline.** An edit under
  800 characters without an explicit `tier` stays `lite`.
- **NX-24 / NX-25 / NX-27 - memory routing merged two subjects on a token
  coincidence** (a messaging session written into the admin shell slot). A
  merge now requires an explicit id, an identical title or a 0.5 score; an
  unknown `slotId` creates a slot instead of raising; slots hold 16 000
  characters.

### Integration notes for this release

- **A project installed under `%TEMP%` was invisible to the gate.**
  `isTempPath` treated every path below the temporary directory as a scratch
  file, so a CI checkout and a test fixture were never governed. A `.git` or
  `package.json` ancestor now keeps the file in scope; measured on the test
  suite, where three fixture projects had silently bypassed the gate.
- **A short title was diluted by a long slot text.** Relatedness was computed
  against the whole slot, so a rewritten summary that carried the subject word
  for word scored 0.43. The title and the summary are scored on their own, and
  the best of the three wins.
- **The historical suites were aligned with the contracts above** (memory merge
  floor, slot limits, wireframe vocabulary, design path exclusion), each change
  carrying the NX id that justifies it. `npm test`: 1 082 tests, 1 081 pass,
  1 skipped, 0 fail. `npm run typecheck`: clean.
- **A skill still in the index but missing from disk no longer opens the gate.**
  It left `effective` entirely, so the write was allowed with "all required
  skills enforced" while the skill could not be loaded: deleting a `SKILL.md`
  opened the gate. It stays required and is reported in
  `presentButMissingOnDisk`. Measured on the repository CI, where five design
  tests were red for exactly this reason.
- **Three tests measured the machine instead of the repository** (skill count
  `>= 90`, `impeccable` present on disk). Their bounds now come from the shipped
  corpus, so a bare checkout is measured for what it ships; the path
  case-folding test skips where the filesystem is case-sensitive.

## [0.11.9] - 2026-10-24

### Fixed

- **Serveurs MCP `dart` et `playwright` déclarés en échec au démarrage** - les
  deux entrées générées dans `opencode.jsonc` n'avaient aucun `timeout`, donc le
  harnais appliquait son défaut (~30 s). Le MCP `dart` mesure 4 à 30 s de
  démarrage à froid (bundle `dart_mcp_server`), et `playwright` passe par `npx`
  qui peut télécharger le paquet au premier lancement : les deux étaient coupés
  en pleine connexion et rapportés `mcp connect failed: Request timed out`.
  `novahiz-docs` reçoit aussi un `timeout` explicite par cohérence.
- **Pin Playwright désaligné** - `catalog/providers.json` et l'installateur
  épinglaient `@playwright/mcp@0.0.82` alors que le paquet publié et installé
  est `0.0.83`. Les deux sources pointent maintenant sur `0.0.83`.
- **Texte de gate faux sur l'exemption shell read-only** - l'injection annonçait
  que les commandes shell read-only sont exemptées, sans dire que tout `|`,
  `;`, `&`, `>`, backtick, retour ligne ou `$(...)` annule l'exemption. Un agent
  qui enchaînait `Get-ChildItem | Select-Object` se croyait face à un bug alors
  que la règle est délibérément conservatrice (`src/readonly.ts`). Le texte
  décrit maintenant la règle réelle : une seule commande, sans métacaractère,
  sinon on découpe en appels séparés.
- **`## [Unreleased]` dupliqué dans le CHANGELOG** - un second titre vide
  subsistait au milieu de l'historique 0.8.x et cassait le repérage de la
  section courante.

## [0.11.8] - 2026-10-23

### Removed

- **Support Linux et macOS retire** - Novahiz ne supporte plus que Windows.
  L'installation et les MCP ne sont plus testes ni documentes pour Linux ni
  macOS. La section d'installation du README ne couvre plus que Windows.

## [0.11.7] - 2026-10-23

### Fixed

- **MCP Novahiz ne fonctionnent pas sur Linux** - OpenCode (en mode GUI/Desktop) ne
  n'hérite pas du PATH du shell, donc `node` seul ne se résolvait pas pour les MCP
  locaux (`novahiz-core`, `novahiz-gate`, `novahiz-docs`, `novahiz-search`,
  `novahiz-scheduler`, `novahiz-scan`). L'installateur utilise maintenant le chemin
  absolu de `node` (`process.execPath`) et propage le `PATH` de l'installateur via
  `environment` à chaque MCP. Le MCP `dart` est omis si le Dart SDK n'est pas
  présent (`which dart` / `where dart`).

## [0.11.6] - 2026-10-23

### Fixed

- **Installer spawnSync arguments** - `spawnSync(...cmd, opts)` spread the
  command array into separate positional arguments, causing
  `ERR_INVALID_ARG_TYPE` on the options object during the catalog sync step
  of `novahiz setup`. All 5 call sites now use
  `spawnSync(cmd[0], cmd.slice(1), opts)`.

## [0.11.5] - 2026-10-23

### Fixed

- **`novahiz setup` now completes on Linux with Node builds lacking TypeScript support** - `runSync()` and the installer spawned `home/src/cli.ts` directly, which fails with `ERR_UNKNOWN_FILE_EXTENSION` / `ERR_NO_TYPESCRIPT` on Node builds without TypeScript compiled in (e.g. Debian/Ubuntu Node 24.19.0). `runSync()` and all installer spawn sites now prefer `home/dist/cli.js` (JS compiled, present in the published package and copied into the home by the installer via `CORE_ITEMS`) and fall back to `src/cli.ts` with `--experimental-strip-types` only when `dist` is missing. `"dist"` was added to `CORE_ITEMS` so the file is copied into the home on every install.

## [0.11.4] - 2026-10-22

### Fixed

- **`novahiz setup` now completes on Linux** - `runSync()` executed
  `home/src/cli.ts` directly with Node, which cannot read TypeScript
  without `--experimental-strip-types`. On a fresh global install the home
  has no `dist/` build, so the sync step failed with
  `ERR_UNKNOWN_FILE_EXTENSION`. The flag is now added so the two-pass
  install (core then extras) completes on Linux, macOS and Windows.

## [0.11.3] - 2026-10-22

### Fixed

- **`--clean` now sees the files an older version left behind** - the install
  manifest never recorded what earlier installers had copied, so a home
  upgraded across several versions kept dead entry points (`install/bootstrap.mjs`,
  `install/install.sh`, `install/install.ps1`, `bin/veille-mensuelle.ps1`) that
  `--clean` could not detect. `install/retired.json` now lists them with the
  sha256 of the published content, line endings normalised to LF, and cleanup
  removes an entry only when the file on disk still matches that fingerprint.
  A file edited by hand no longer matches, comes back as kept, and is never
  deleted. The inventory is read from the package, never from the home, so an
  installation cannot widen the list of what it erases.

## [0.11.2] - 2026-10-22

### Fixed

- **The 0.11.1 entry-point test no longer fails on Node 22.18** - it demanded a
  completely empty stderr, but the CLI imports `node:sqlite`, which emits a
  legitimate `ExperimentalWarning` on that line. The test now rejects only the
  `DEBUG` line the release removed, and passes on Node 22.18.0 and Node 24.

## [0.11.1] - 2026-10-22

### Fixed

- **`novahiz` no longer writes a debug line on every call** - 0.11.0 shipped
  `bin/novahiz.mjs` with a leftover `console.error("DEBUG", ...)` that printed
  the absolute home path and the auto-install state to stderr on each
  invocation. The line is gone, and `tests/bin-entrypoint.test.ts` fails from
  now on if the published entry point writes anything to stderr for
  `--version`.

## [0.11.0] - 2026-10-22

### Changed

- **`npm install -g novahiz` is the whole install instruction** - the installer
  now has two modes and two moments. `--core` is the local half: home, skills,
  plugin, agent, commands, config, catalog. No network, no `sudo`, so it is safe
  from a postinstall, a CI job or an agent with no terminal. `--extras` is the
  network/system half (providers and toolchain, global MCP servers, docs index
  seed, Obsidian vault, npm refresh) and is replayed at the first real `novahiz`
  call. Without a flag the installer still does everything in one pass, so
  `novahiz-install` keeps its historical behaviour.
- **The first `novahiz` run finishes the setup** - npm 11.16+ blocks install
  scripts unless `allowScripts` covers the package, and a global install has no
  `package.json` to record that approval in. `bin/novahiz.mjs` therefore runs
  `--core` when no manifest exists, then `--extras` in the same invocation, and
  clears `extrasPending`. `NOVAHIZ_NO_EXTRAS=1` and `NOVAHIZ_AUTOINSTALL=0`
  remain the opt-outs.
- **Linux and macOS compatibility** - `which()` and `commandExists()` scan
  `PATH` (plus `PATHEXT` on Windows) instead of spawning `which`/`where`, which
  Debian minimal and Alpine do not ship. The opencode `shell` setting follows
  `$SHELL` on macOS/Linux (zsh by default on macOS) instead of hardcoding
  `bash`, and keeps the `pwsh`/`powershell` probe on Windows. CI gains an
  `install` job that runs the core installer and the resulting CLI on ubuntu,
  macos and windows.
- **Nothing privileged is executed any more** - the core toolchain bootstrap no
  longer spawns `sudo apt-get install` or `sh -c "curl … | sh"`. Both are
  printed as the exact manual command (`manual core python - run: …`), so a CI
  job or an agent can no longer hang on a password prompt. `brew` and `winget`
  (structured argv, no privilege escalation) stay executable.

### Removed

- **Four redundant entry points** - `install/bootstrap.mjs`,
  `install/install.sh`, `install/install.ps1` and `bin/veille-mensuelle.ps1`,
  together with the `novahiz-bootstrap` bin and the `bootstrap` / `bootstrap:dry`
  scripts. `novahiz-install` is the single installer; `npm run setup:core` and
  `npm run setup:extras` cover the two modes.

### Fixed

- **`novahiz --version` printed the usage** - the `command === undefined` branch
  ran before the `--version` flag check.

## [0.10.0] - 2026-10-22

### Fixed

- **The gate and the injected block now agree on the pipeline** - `R6-Novahiz`
  required plan/clarify/analyse/implement/converge on every workflow prompt,
  while the roadmap loop only enforced `kind: "skill"`. A lite or Flutter task
  could therefore announce nothing (or five skills) and be blocked for seven.
  `R6` is removed and every non-optional roadmap step that carries
  `requireSkills` is enforced, whatever its kind (`skill`, `edit`, `verify`,
  `advisory`). `R10-security` is removed too: the audit roadmap already names
  `novahiz-security`. `R11-accessibility` is narrowed to `design-ui`. The
  catalogue now holds 13 rules instead of 15.
- **A trivial follow-up no longer disarms the gate** - the plugin kept the
  classification in memory only. `continue` / `ok`, or a plugin restart, fell
  back to `general/trivial` and the gate allowed every edit with `missing: []`.
  The last non-trivial classification is now persisted in the `sessions` table
  (schema v3 adds the `prompt` and `tier` columns), `classify --session`
  returns the effective classification, and the gate CLI reads that state from
  the database when categories and prompt are empty.
- **`doctor` reports a schema mismatch** - the schema check hardcoded
  `ok: true`; it now compares `PRAGMA user_version` with `SCHEMA_VERSION`.
- **The gate no longer blocks provably read-only shell commands** -
  `git status`, `git log`, `git diff`, `ls`, `Get-Content` and their
  equivalents are exempt (`src/readonly.ts`). The gate used to ask for the
  design skills before it would let an agent read a file.
- **French UI prompts are no longer fail-open** - `ajoute` / `ajouter` now
  score as lite and `implémente` as full, so a French additive request reaches
  the pipeline instead of falling through to trivial. `design-ui` recognises
  `bouton`, `écran`, `connexion`, `formulaire`, `menu`, `champ`, `icône`,
  `carte`, `modal`, `header`, `sidebar` and their English forms. Numeric
  micro-changes (`ajoute 8px de marge`) stay trivial, and debug words
  (`bug`, `error`, `crash`, ...) subtract from `design-ui` so
  `fix the login bug` stays in `debug` instead of dragging the design pipeline
  into a fix.

### Changed

- The gate CLI falls back to the persisted session state when the caller
  passes no categories and no prompt, instead of letting the decision rest on
  an empty classification.
- The plugin asks `classify --session` and, for a trivial continuation,
  inherits the previous task's prompt so the tier does not drop back to
  trivial mid-task.

### Added

- **Session state persistence** - `src/session.ts` stores the categories, tier
  and prompt of the last non-trivial task, with a TTL that keeps a stale
  session from being mistaken for a continuation.
- **A read-only allowlist for the gate** - `src/readonly.ts` lists the shell
  commands the gate can prove do not write.
- **The `novahiz-capture` skill** - reliable screenshot capture for the
  physical Playwright browser, when a plain capture comes back stale, blank
  or cropped.
- **Three test files** - `tests/session-state.test.ts`, `tests/readonly.test.ts`
  and `tests/gate-alignment.test.ts` pin the session state, the read-only
  exemption and the alignment between the classifier and the gate.

## [0.9.9] - 2026-10-16

### Changed

- **`novahiz upgrade --apply` now finishes the job it started** - it stopped at
  `npm install -g novahiz@latest`, which refreshes the global package and
  nothing else: `~/.config/novahiz`, the plugin copy and the MCP entrypoints
  stayed on the previous version. It now resyncs the whole installation from
  the fresh package (`install.mjs --yes --clean`) on both channels, so
  `novahiz update` behaves exactly the same. If the update or the resync
  fails, the command stops and reports the error instead of announcing a
  completed upgrade.

### Added

- **A cleanup of the previous installation, opt-in** - an update used to leave
  behind whatever it no longer shipped: a renamed skill stayed loadable, a
  removed plugin stayed registered. `install.mjs --clean` now removes the files
  a previous install wrote whose source has disappeared. The only proof of
  ownership is the install manifest (`.novahiz-install.json`, field `created`):
  a skill or a command placed by a pack is not in it, so it cannot be removed.
  The rule "absent from the source" was the tempting one and it is wrong here —
  it would have deleted `impeccable`, which the pack keeps in
  `~/.agents/skills`. Three guards hold: only files under the four installed
  roots, never after a failed step, never without `--clean`. A `.novahiz-bak`
  goes with the file it backed up and never alone. `novahiz.config.json`,
  `project-memory/` and `novahiz.sqlite` sit outside those roots, untouched by
  construction.

### Fixed

- **`pruneEmptyDirs` never removed anything** - it called
  `rmSync(dir, { recursive: false })`, which throws `ERR_FS_EISDIR` on a
  directory, and the surrounding `catch` swallowed the error. The function
  looked like it worked and silently left every emptied directory behind, for
  `novahiz uninstall` as well. It now uses `recursive: true`, which is safe
  because the directory is already known to be empty.

## [0.9.8] - 2026-10-15

### Removed

- **The 7 `eas-*` skills from the catalogue** - `test` and `devops` listed them
  as `defaultSkills` (`eas-app-stores`, `eas-hosting`, `eas-observe`,
  `eas-simulator`, `eas-update`, `eas-update-insights`, `eas-workflows`) while
  the expo pack deliberately excludes them: `providers.json` says so in the
  provider's own purpose. No provider could install a single one, so `doctor`
  named them and `novahiz deps --install` returned `install: []`. 0.9.5 made
  that row tell the truth instead of blaming the reader; the references
  themselves stayed, and the row reports without blocking, which is why nothing
  had failed since. `referencedSkills` now spans 51 ids and none of them is
  undeliverable, so `doctor` reports `51 present` with no caveat. The seven
  inert `overrides.json` entries went with them; the `devops` keywords `eas`,
  `eas build` and `eas update` stay, since they route a deployment question to
  a roadmap that still applies.

### Added

- **A test holding the catalogue to that invariant** -
  `undeliverableReferences(spec, packageRootDir)` is exported from
  `doctor.ts`, and `tests/doctor-referenced-skills.test.ts` runs it against the
  shipped catalogue: it must return `[]`, no `defaultSkills` may carry an
  `eas-*`, and a reintroduced one must be named. Checked by injection: putting
  `eas-simulator` back into `test.defaultSkills` turns both assertions red.

## [0.9.7] - 2026-10-15

### Added

- **Project docs mirrored into the vault** - `novahiz init` now fills the
  `<Domain>/<Branch>/docs/<slug>/` folder it creates instead of leaving it
  empty: a new `Obsidian project docs` step copies `ARCHITECTURE.md`,
  `CONVENTIONS.md`, `DECISIONS.md` and `STANDARDS.md` verbatim from
  `novahiz-docs/`, and `novahiz autodocs --flush` re-mirrors them on every
  flush, reported as a `Vault` row. The folder previously appeared holding only
  a `_MOC.md` - the `docs` leaf of the catalogue existed and nothing ever wrote
  into it. The copy is a **mirror, never the source**: every note reflects a
  file that still lives in the project, which is what makes an overwriting flush
  safe instead of a second history to maintain. Guards, none silent: no
  `vault.json` binding, a binding outside the catalogue, or a target folder
  `project-init` never created all skip with advice and invent nothing (contract
  1); a doc file absent from the project is reported as `absent`, never
  manufactured; a dry-run writes neither note nor log entry. Each real write
  appends one `- HH:MM -` line under the day's heading of `log.md` through
  `appendLogLine` - contract 8's "log the operation" was an instruction for the
  agent and not code, so it only happened when someone remembered it. The
  project name now resolves through a single `readProjectName` helper shared by
  `init` and `flush`, so the seed and the refresh cannot slugify to different
  folders.

## [0.9.6] - 2026-10-15

### Added

- **`PRODUCT.md` and `DESIGN.md`** - the product context and the visual-system
  record `impeccable` asks for, both written from sources in the repository
  (`README.md`, `docs/CONSTITUTION.md`, `src/render.ts`) with anything they do
  not settle marked "not determined" instead of guessed. `novahiz doctor` runs
  from a project now finds both instead of two `fail` rows; when doctor runs
  from the Novahiz home both rows are skipped by design
  (`impeccableChecks` returns early when `cwd === home`).

- **`when.pathExcludes`** - a rule-level *negative* selector, the counterpart of
  `pathGlobs`. A rule carrying it never applies to a matching path, whatever the
  other selectors say. With `match: "any"` a prompt category alone fired on any
  file, so `design-ui` demanded the frontend design skills on unit tests, and
  inclusion-only selectors could not express "never on tests" (`**/*.tsx` also
  matches `tests/Foo.test.tsx`). Applied to the five design-scoped rules
  (R11-accessibility, R13-design-craft, R14-impeccable, R16-stitch-fidelity,
  R17-wireframe), which now skip `**/tests/**`, `**/__tests__/**`,
  `**/*.test.*` and `**/*.spec.*`. R9-code-review and R10-security are
  untouched — a test is still code — and R15-token-economy keeps its own
  `**/tests/token-economy.test.ts` target.

### Changed

- **The installer states its own limit** - `install.mjs` now prints that
  `deps --install` is an install-only pass: packs already present are left
  untouched, and `/novahiz-skills-update` (`deps --install --update`) is what
  refreshes them. Installation and update stay separate commands by choice — a
  reinstall must not overwrite local skill edits — but the choice was previously
  only written down in `docs/PROVIDERS.md`, not shown to the person installing.

### Fixed

- **`doctor` no longer advises a command that cannot help** - the "Referenced
  skills" row counted every absent non-shipped skill as a pack skill and
  answered "run /novahiz-skills-update, or novahiz deps --install". Measured on
  the 0.9.5 install: the 7 skills it named are `eas-app-stores`, `eas-hosting`,
  `eas-observe`, `eas-simulator`, `eas-update`, `eas-update-insights`,
  `eas-workflows`, referenced as `defaultSkills` by the `test` and `devops`
  categories, while `catalog/providers.json` ships four skill packs only
  (`flutter-skills`, `dart-skills`, `expo-skills`, `impeccable`) and the expo
  command names 20 `expo-*` skills, no `eas-*`. `deps --install` accordingly
  returned `install: []` and exited 0 - nothing to install. The row now reads
  each pack's `install` argv (`--skill` list, or `--skill *` resolved to the
  repo's leading segment, so `dart-lang/skills` covers `dart-*`), and skills no
  pack can deliver are named as such instead of being sent after a command that
  installs nothing. New `tests/doctor-referenced-skills.test.ts` pins the
  contract - eight cases, none existed before.

## [0.9.5] - 2026-10-15

> 0.9.4 was prepared on 2026-10-14 but never tagged nor published to npm
> (the registry went straight from 0.9.3 to 0.9.5). Its changes are included
> here and remain described under their own heading below.

### Added

- **Wireframe-first design pipeline** - new `novahiz_wireframe` MCP tool and
  `src/wireframe.ts` module
  (`init/screen/section/sections/plan/review/index/attach/mark/status`).
  Each screen gets a subfolder of ordered, annotated sections plus a
  regenerated `INDEX.md`; `attach` returns the whole wireframe as the
  attachment block fed to `impeccable shape`. `sections` creates a whole
  batch in one call (one `INDEX` rebuild instead of one per section, existing
  names skipped); `plan` classifies the screen and says whether it needs
  several sections and why; `review` reports the sections that were
  forgotten and gates approval (`mark` refuses while `verdict != pass`).
  Sections are renumbered from the highest existing index instead of
  `length + 1`. Gate rule `R17-wireframe` and the `wireframe` roadmap step
  (before `impeccable-shape`) make the sequence mandatory on `design-ui`
  work and on screen/page/component paths. New skill `novahiz-wireframe`,
  tested by `tests/wireframe.test.ts`.
- **`novahiz deps` reports real dependency health** - the single provider
  check is replaced by a four-part `dependencyReport`: toolchain probing
  (node, npm, npx, uv, python), local MCP entrypoint `existsSync`, npm home
  health (declared deps resolved + lockfile present), and provider
  prerequisites. `novahiz_deps` returns the same shape.
- **Core toolchain bootstrap** - `deps --install` can now install `uv` and
  Python on win32 / darwin / linux. The argv lives in `src/deps.ts`
  (`coreBootstrap`), not in the catalog, and runs through a plain spawn:
  `runScript`'s allowlist deliberately refuses shells and package managers,
  so catalog data can never widen it. `--core-only` installs only toolchain
  and npm health; the installer uses it when providers are declined.
- **Idempotent provider installs** - a new `installedWhen` field on a
  provider lists skill ids whose combined presence marks the pack already
  installed; when all of them are on disk the install command is skipped, so
  a second `deps --install --yes` runs nothing. Providers without the field
  keep the historical always-run behaviour.
- **Gate rule `R18-skill-craft`** - `novahiz-skill-craft` is now actually
  required on any `SKILL.md` edit, matching what its own description
  already promised.
- **Skills `novahiz-prd` and `novahiz-skill-craft`** ship in the package.
- **Commands `novahiz-obsidian` and `novahiz-obsidian-audit`**, plus
  `bin/veille-mensuelle.ps1`.
- **A real refresh path for the provider skill packs** - `deps --install
  --update` and a per-provider `update` command in `catalog/providers.json`.
  `deps --install` drops every pack whose `installedWhen` markers are all on
  disk, so it could only fill gaps: `/novahiz-skills-update` called it and
  therefore refreshed nothing, which is why flutter/dart/expo were never
  actually updated. `updateCommands()` reads the provider's `update` command
  instead and applies no `installedWhen` gate. For the skills CLI that command
  is the upstream `skills update -g -y`, already present in the pinned
  `skills@1.7.0`. An identical argv shared by several providers is deduplicated
  and records the packs it covers under `covers`, in the dry-run plan and in
  the result, so a skipped pack can no longer be mistaken for an updated one.
  `/novahiz-skills-update` gained an explicit step 4 running it.
- **The Flutter skill pack is installed from its official repository** -
  `flutter/agent-plugins` is now recorded as `flutter/skills`, the name used by
  the Flutter blog post *Introducing Skills for Dart and Flutter*. The two
  resolve to the same repository (identical `main` HEAD `0ef3972` and branch
  list), so this is a provenance correction, not a source change.

### Fixed

- **`tests/plugin-warmstart.test.ts` failed `tsc --noEmit`** with three real
  type errors: the `editor` parameter shadowed the `editor` binding, making
  `typeof editor` self-referential (TS2502), and `await cleanup()` was called
  on the `void | Cleanup` union without a guard (TS2349, twice). The previous
  session reported this file as type-clean; that report was wrong.
- **`Agent harness copy outdated`** — the last non-blocking `doctor` failure —
  is repaired by `node install/install.mjs --yes` alone. Only the rewrite of
  `novahiz.config.json` is gated on `--force`; the plugin, agent and command
  copies are not, so a plain run refreshes them while the config reports
  `Existing config preserved`.

### Changed

- **`novahiz sync` is now listed in `--help`** - the command existed
  (`case "sync"` → `commandSync()`), and both `gate.ts:498` and
  `gate-repair.ts:87` pointed users at it, but it was missing from the help
  output.
- **The installer no longer backs up the published package inside its own
  home** - the home is a copy of what npm already holds, so preserving its
  previous version only accumulated `*.novahiz-bak` (235 of the 320 found by
  the audit). Backups are kept only where they carry something that exists
  nowhere else: `catalog/` (user-edited configuration) and the files written
  into the opencode config dir, which are exactly what `novahiz uninstall`
  restores (`uninstall.mjs:53`).
- **`scripts` is part of `CORE_ITEMS`** - `package.json` copied into the home
  declares `ci:local = node scripts/ci-local.mjs`, but the directory was
  never copied, so `npm run ci:local` failed there.
- **Windows PATH staleness is no longer reported as a missing dependency** -
  the parent process may predate the install (opencode started before uv or
  Python landed), so its inherited PATH hides binaries that ARE on disk.
  `toolchainStatus` reloads PATH from the registry (Machine + User) once and
  re-probes. `python` is probed with `--version` rather than `where python`,
  because the `WindowsApps` execution alias answers on machines without any
  Python.
- **The installer asks about providers by default** (`true` instead of
  `false`) and adds a `--no-deps-install` flag. Automatic dependency
  installation now defaults to on (`autoInstall !== false`); when providers
  are declined the toolchain and npm health still install, being system
  dependencies rather than optional providers.
- **`npm install` runs with `--ignore-scripts`** and `npm_config_global=false`,
  scoped to the Novahiz home, so nothing in the home re-enters the
  installer.

### Notes

- `novahiz deps` and the `novahiz_deps` tool change their JSON contract:
  `{node, platform, dependencies}` becomes
  `{node, platform, toolchain, dependencies, entrypoints, npm}`, and the
  dry-run `plan` becomes `{core, npm, bootstrap, install}`. Anything parsing
  the old shape must be updated.

## [0.9.4] - 2026-10-14

### Fixed

- **No absolute machine path is shipped any more** - the tree handed to every
  member of the community carried the drive letters, the folders and the
  account name of the machine Novahiz was developed on, so the system was
  broken on arrival for anyone else.
  - `adapters/opencode/instructions.md` (the system prompt injected into every
    session), `skills/novahiz-browser/SKILL.md` and
    `skills/browser-session/SKILL.md` pointed the Playwright profile at a
    hardcoded `C:\Users\<account>\.opencode\playwright-profile`. The profile
    rule was unusable and the browser profile wrong for every other user. All
    three now use `~/.opencode/playwright-profile`.
  - `docs/TOKENS.md`, `docs/audit-2026-09-25.md`,
    `mcp/argus/IMPLEMENTATION-SUMMARY.md` and
    `mcp/stitch-template/recommandation.md` presented absolute paths as
    instructions to run. They now use `~` or `<NOVAHIZ_HOME>`.
  - The placeholders shipped to the agent were corrupted:
    `node NNovahiz-home>/src/cli.ts classify "Nrequest>"` and
    `skill({ name: "Nskill>" })` in `adapters/opencode/agent/novahiz.md`. They
    are restored to `<Novahiz-home>`, `<request>` and `<skill>`, so the first
    step of the pipeline is executable as written.

- **Home resolution no longer yields a ghost home** - `src/cli.ts`,
  `src/commands/upgrade.ts` and `src/commands/second-memory.ts` built the home
  from `process.env.HOME || process.env.USERPROFILE || ""`. When both are
  absent - a Windows service, the gate daemon child, a container - the joined
  result was a path relative to the cwd, so `detectTarget`, `runSync` and the
  Stitch recommendation all operated silently on a directory that does not
  exist. All three now resolve through `NovahizHome()` or `homedir()`.

- **The C3 index guard fires on Windows** - `src/gate.ts` compared the
  protected `build/installed-skills.json` and `build/catalog.json` suffixes
  spelled with `/` against a path carrying the platform separator, so the guard
  never triggered on Windows. Those two files define what the gate requires and
  were editable like ordinary build output on the platform most of the
  community installs on. The path is now normalised before comparison.

- **The gate daemon stops flashing a console window on Windows** -
  `adapters/opencode/novahiz-plugin.ts` spawned it without `windowsHide: true`,
  the only spawn site in the file missing it.

- **Duplicated `NOVAHIZ_HOME` reads** in `src/spec.ts` and `install/lib.mjs`
  collapse into one canonical read. A user who exported the older variable name
  silently kept the default home while believing they had redirected it.

- **`novahiz doctor` stops failing at home root on project context** -
  `src/commands/doctor.ts` resolved `PRODUCT.md` and `DESIGN.md` against the
  novahiz home, producing two permanent rows no command could close. The rows
  are scoped to a project directory and remain unchanged inside one.

- **A plan that declares its dependencies by label no longer wedges** -
  `src/ledger.ts` resolved each dependency by todo id only, while
  `novahiz task plan` accepts labels ("T2", "P5"). Every label-declared
  dependency read as unfinished and blocked its dependent step for the whole
  life of the task. Resolution now accepts both, and fails closed on an
  unknown or ambiguous reference.

### Added

- **A persistent gate daemon** (`src/gate-daemon.ts`, wired in
  `adapters/opencode/novahiz-plugin.ts`) replaces one Node process spawn per
  gate call. Every request re-executes `commandGate`, which re-reads
  `rules.json`, `categories.json` and the skill index from disk, so no verdict
  can go stale; any daemon failure returns as `spawnError` and the existing
  deny path applies unchanged. Measured on this machine: one-shot median 331 ms
  against 8.1 ms warm.

### Changed

- **Portability is enforced by a test** - `tests/portability-paths.test.ts`
  fails the build on an absolute machine path, a machine account name, an MCP
  command the catalog cannot resolve to an absolute path, or a regression of
  the C3 guard. It ships a negative proof: an injected path makes it fail by
  file and line.

- **`.novahiz-install.json` and `novahiz.config.json` are no longer tracked** -
  the install manifest embedded the absolute paths and the account name of the
  machine that ran the installer, and was published with them. Both are
  machine-local state regenerated on demand, and are now ignored.

## [0.9.3] - 2026-10-11

### Changed

- **CI verifies the suite and the installer dry-run on Windows and macOS**
  — the matrix keeps the Ubuntu node grid (22 / 22.18.0 / 24) and adds one
  node-24 job each on `windows-latest` and `macos-latest` (5 jobs).
  Previously only Ubuntu ran in CI; Windows rested on local runs and macOS
  on nothing at all.

### Fixed

- **`install.sh` is executable in the package** — mode moved from 100644
  to 100755, so `./install/install.sh` no longer fails with permission
  denied on Linux/macOS.
- **macOS memory CLI test compares canonical paths** — `$TMPDIR` on macOS
  is a symlink (`/var` → `/private/var`); the first-ever macOS CI run
  caught `tests/memory-cli.test.ts` asserting the CLI's resolved root
  against a raw string. Both sides now go through `realpathSync`.

### Notes

- Cross-platform claims re-checked against primary sources: GitHub docs
  (matrix `include` adds non-mergeable combinations → 5 jobs, confirmed by
  the runs), npm docs (`--allow-scripts=novahiz` is the documented way to
  approve a global install; a package cannot self-authorize), Playwright
  docs (WebKit runs on all three OSes; Linux needs its system libraries).
  The README now carries the Linux remedy: `npx playwright install-deps
  webkit`.

## [0.9.2] - 2026-10-11

### Fixed

- **Memory root lock: no more silent marker loss under contention** — a
  transient `EPERM`/`EBUSY` when reading `.lock` (Windows filter driver
  under I/O load) was indistinguishable from "absent", so a waiter could
  delete the lock of a **live** holder: two critical sections, one
  read-modify-write clobbered, one marker lost while both writers exited 0.
  `readLock` is now tri-state (`ok` / `absent` / `unreadable`); a steal
  requires a confirmed stale lock (dead pid or age) plus an immediate
  re-read (closes the TOCTOU window); a torn file left by a crash is
  detected via `mtime > LOCK_STALE_MS` and only then removed.
- **`acquireRootLock` no longer crashes on transient create errors** — the
  same `EPERM` on the `wx` create (reproduced: 2 crashes in 40 rounds
  under 6 CPU burners) now retries with the existing deadline and ends in
  a loud `E_LOCK` instead of killing the caller.

### Notes

- Proven under load: 60/60 stress rounds clean after the fix (2/40 rounds
  crashed before). Two new deterministic tests (torn + fresh mtime →
  `E_LOCK` with the foreign lock intact; torn + old mtime → stolen).
  Suite 613 tests / 612 pass / 0 fail; CI green on Windows and Linux.

## [0.9.1] - 2026-10-10

### Fixed

- **Fresh-install scan stops reporting missing skill roots** — the default
  `skillRoots` include `~/.agents/skills`, which most profiles do not have.
  The first `sync` (run by the installer) used to surface it as a scan error
  on every new machine; a declared root that does not exist yet now simply
  contributes nothing (`scanErrors: []`).
- **README install banner aligned with the shipped version** (0.8.0 → 0.9.0).

### Notes

- The npm installer path is verified end-to-end on npm 12.2: install with the
  `postinstall` blocked by `allowScripts`, first `novahiz` run finishes the
  setup itself (auto-install, `NOVAHIZ_AUTOINSTALL=0` to opt out), second run
  clean. `novahiz doctor` exits 0 on the fresh sandbox.

## [0.9.0] - 2026-10-10

### Added

- **`second-memory project-init`** — gives a new project its vault folders
  (`docs/journal/decisions/<project>/`, each with a real `_MOC.md`, never
  `memory/`) and binds the project to its branch. Dry-run by default,
  `--branch Domain/Branch` validates against the catalog, idempotent, and
  `--apply` writes the `vault.json` binding (slug → domain/branch) in the
  memory root.
- **`novahiz init` Obsidian step** — when a vault exists and the project has
  a name, init creates the project's folders through the same logic; no
  vault, no name or no branch signal means the step skips with an advice and
  never invents a folder. Honors `--dry-run`.
- **`journal` and `decisions` leaves** in `catalog/vault-structure.json` for
  every `memory|docs` branch (19 branches, 38 leaves), with root
  `journalKeywords` / `decisionsKeywords`. `routePath` resolves the leaf
  `decisions` > `journal` > `docs` > `memory`, and the project level extends
  to the new leaves.
- **Project binding in `routePath`** — a note carrying a `project:` bound by
  `project-init` lands in the project's branch whatever the keywords say;
  stale or missing bindings fall back to the historic keyword routing.

### Changed

- **`second-memory sync` is archive-only** — project memory stays local
  (`MEMORY.md` + `project-memory/` slots); the bidirectional slot ↔ vault
  mirror (pull / push / rebuild, last-writer-wins) is retired. `sync` now
  lists (dry-run) and archives (`--apply`, backed up under `Archive/.backup`)
  the notes the old mirror generated (`novahiz_slot_id`), while keeping the
  opt-in inverse import (`novahiz_slot_sync: true` → slot in local memory).
  `status` / `doctor` report the leftovers as `project-memory note(s) in the
  vault`.
- **Skills and instructions follow** — `novahiz-memory` / `memory` are
  local-only (no vault write, no routing table); `novahiz-second-memory`
  documents the new leaves, `project-init`, the binding and the archive-only
  sync; `instructions.md` adds the local-memory rule and the
  no-speculative-folders rule.

### Removed

- Mirror helpers and constants of the retired sync (`renderSlotNote`,
  `slotBody`, `parseIso`, `SYNC_TOLERANCE_MS`, and the `readIndex` usage in
  sync).

## [0.8.2] - 2026-10-10

### Fixed

- **In-place `npm install -g novahiz` now keeps the new package instead of
  silently restoring the previous one** (`install/install.mjs`): the
  `Finalize` step spawned `npm outdated` / `npm update` from inside npm's own
  `postinstall` to refresh dependencies. npm exports its config to lifecycle
  scripts (`npm_config_*`, `envExport` default true), so the inherited
  `npm_config_global=true` from the outer `npm install -g` turned that refresh
  into a **second reify of the same global prefix while npm's transaction was
  still open**. Its retire of `node_modules\novahiz` fails with `EBUSY` (the
  installer's cwd *is* the package directory), the nested npm crashes, and
  arborist's rollback runs `rm(new)` + `rename(.novahiz-OLD → novahiz)` —
  the previous install comes back byte-for-byte with its original mtimes
  while the outer npm reports exit 0 / "changed 1 package". The refresh is now
  pinned to the novahiz home (`npm_config_global=false`, `--ignore-scripts`),
  a directory the outer transaction never touches. This was the actual cause
  of "the in-place install does not replace": it reproduces with **no OpenCode
  restart at all** (proved end-to-end 2026-10-10, see tests below).

- **The npm postinstall no longer writes the opencode config while npm is
  still mid-transaction** (`install/install.mjs`, `install/lib.mjs`): a second,
  independent failure mode — running `npm install -g novahiz` from an
  OpenCode-owned shell restarted the OpenCode server during `postinstall`, and
  the restart killed the process tree with npm still inside its reify
  transaction. Depending on where the kill landed, the update either left
  orphaned `.novahiz-*` retire directories and shims behind or aborted the
  configuration pass. The installer now splits in two: the synchronous pass
  only touches `NOVAHIZ_HOME` (the only zone never observed as the restart
  trigger across three reproduced kills), while everything that writes the
  OpenCode config — skills, plugin, agent, commands, `opencode.jsonc`,
  provider skill packs — runs in a detached process that waits for the
  installer and npm to exit first (`--deferred-opencode`, log:
  `<novahiz-home>/install-deferred.log`). That child is spawned with
  `cwd=novahiz-home` so it can never hold the package directory open (a
  process whose cwd sits in `node_modules\novahiz` is what makes any npm
  retire of it fail with `EBUSY` on Windows). Direct runs (`novahiz-install`,
  CLI bootstrap) keep the historical fully synchronous behaviour, and
  `--sync` forces that behaviour back under npm as an escape hatch.
  Regression tests: `tests/install-defer.test.ts`.

## [0.8.1] - 2026-10-10

Patch: `novahiz upgrade` always reported "up to date" on the npm channel.

### Fixed

- **`novahiz upgrade` reads the published version again**
  (`src/commands/upgrade.ts`): the `npm view` call ran with `stdio: "ignore"`,
  which makes `spawnSync` return `stdout: null` — `latest` was always empty,
  `compareVersions(local, "")` always won, and the command printed
  `up to date (npm latest: )` even when a newer release existed, so `--apply`
  could never trigger. The call now captures stdout (`"pipe"`), with a
  regression test spawning `npm --version` locally (no network). Inherited
  since 0.7.1.

## [0.8.0] - 2026-10-09

Minor release: total Impeccable coverage on the design roadmap, a repair
command for the optional skill packs, and an honest diagnosis of why packs go
missing on fresh installs.

### Added

- **Design-ui roadmap: total Impeccable coverage** (`catalog/categories.json`):
  23 `kind: skill` steps carry the whole official playbook — init, document,
  shape, critique, then the targeted fixes (layout, typeset, colorize,
  animate, adapt, bolder, quieter, clarify, delight, distill, extract,
  onboard, optimize, overdrive, generate), then audit, harden, polish and the
  detect → verify loop. Labels match the official descriptions published on
  https://impeccable.style/cheatsheet. Every step is `optional: true` (a
  checklist the agent follows, gate enforcement stays with R14);
  `impeccable-live` is excluded on purpose (live browser session, not a
  code path) and the deprecated `craft` alias is dropped. Rollback:
  `categories.json.pre-impeccable-full.bak`.
- **`/novahiz-skills-update` command**
  (`adapters/opencode/commands/novahiz-skills-update.md`): reinstalls every
  optional skill pack — dart, flutter, expo, impeccable — cleanly from their
  official providers (`novahiz deps --install --yes`), refreshes the
  Impeccable CLI/engine from npm, resyncs the skill index and verifies with
  doctor. The one command a community member runs when packs are missing.

### Changed

- **`doctor` now names the git root cause** (`src/commands/doctor.ts`): a new
  non-blocking `git (skill packs)` row — the official skills CLI behind every
  `providers.json` `kind: skill` entry (dart-lang/skills, flutter/agent-plugins,
  expo/skills, pbakaus/impeccable) requires git; without it those installs fail
  silently on a fresh setup, which is exactly how a machine ends up with 33
  pack skills missing and no explanation. Present → "installable"; missing →
  install hint pointing at `/novahiz-skills-update`.
- **`Referenced skills` hint** (`src/commands/doctor.ts`): the
  "novahiz-install --dart-skills --flutter-skills" hint now points at
  `/novahiz-skills-update, or novahiz deps --install`, the actual repair path.

## [0.7.1] - 2026-10-08

Patch release: two installation-level repairs found while cutting 0.7.0 — the
memory MCP degraded on machines without a home catalog, and the docs reading
layer collapsed under the SQLite planner of node 22.

### Fixed

- **`packageRoot()` walk-up** (`src/spec.ts`): the community-path assumption
  (entry script exactly one directory below the package root) held for `bin/`
  and `src/` but not `mcp/<server>/index.mjs` — two levels down it resolved to
  `mcp/catalog/` (absent), so on any machine whose home has no catalog yet
  (CI, fresh `npm install -g novahiz` before the installer ran) every memory
  call returned `failed: true` « Invalid or missing catalog file ». The
  resolver now walks up to the nearest `package.json`, preferring
  `name: "novahiz"`, pinned by a regression test that reproduces the exact CI
  condition (`tests/memory-p5.test.ts`, `NOVAHIZ_HOME` empty) — red CI on
  Linux since 0.7.0, dead memory tools on the documented community path.
- **Docs search plan pinned with CROSS JOIN** (`mcp/novahiz-docs/src/store.ts`):
  SQLite 3.51.3 (node:sqlite of node 22.23.x) reorders the plain JOIN — it
  drives from `chunks(library)` and re-evaluates the full FTS MATCH for every
  chunk of the library (50 × ~6 ms ≈ 315 ms instead of ~14 ms), collapsing
  the 100 ms reading budget (742-1085 ms observed on CI runners). SQLite
  never reorders a CROSS JOIN (`optoverview` 7.1.2, `lang_select` 2.2), so
  the plan is now pinned on every runtime: 315.8 → 13.3 ms on 3.51.3,
  unchanged 14.1 ms on 3.53.3 — same result set, only the plan changes.

## [0.7.0] - 2026-10-08

Feature release: the Obsidian vault becomes a first-class citizen of the
workflow, and the install ships a self-sufficient runtime — the MCP trio is
wired statically, the docs index is seeded, and the LSP section is declared.

### Added

- **Vault auto-consult**: the plugin reads the `second-memory` vault during
  session setup (`memory.auto.vault`), so decisions and next steps from the
  vault reach the model without a manual read. `instructions.md` now states
  the Obsidian/second-memory consultation rules (T2, T3).
- **`novahiz docs` command** (`src/commands/docs.ts`): `status` reports the
  local documentation index per library, `ingest <id>|--all [--dry]` fills it
  over the network. Backed by new CLI modes on the docs MCP itself
  (`node mcp/novahiz-docs/index.mjs --ingest … | --status`) — `src/ingest.ts`
  finally has an entry point (D1).
- **Docs index seed at install**: the installer fills the core bouquet
  (react, nextjs, typescript, nodejs, tailwindcss, dart, flutter, expo) in a
  non-blocking step; offline installs still succeed and the fill command stays
  available. `read_docs` now names the command when a library is unindexed.
- **`novahiz second-memory search`** (T1) and **`doctor --apply` regenerates a
  drifted `STRUCTURE.md`** (T6, `structureDrift`).
- **`stitchConfigured()`**: `novahiz init` recommends `novahiz stitch` only
  when the API key is absent (T5); new `src/commands/stitch.ts`.
- **`novahiz upgrade`** command and the `/novahiz-upgrade` in-session command
  (`src/commands/upgrade.ts`, `adapters/opencode/commands/novahiz-upgrade.md`).
- **Installer UI**: dedicated `install/ui.mjs` (+ `.d.mts`), plain/ASCII banner,
  step layout — `tests/installer-ui.test.ts`.
- **Obsidian vault step (10/10)**: the installer creates the `second-memory`
  vault structure and its ten community plugins when missing (T7).

### Fixed

- **MCP trio wired statically (D2)**: `novahiz-core`, `novahiz-gate` and
  `novahiz-scan` are written into the generated `opencode.jsonc`, and the
  plugin transform registers them *before* the awaited `providers --mcp-json`
  spawn — a transform landing after MCP resolution never binds servers (audit
  2026-10-08: no connection, no warning). The trio now connects on install;
  the plugin skips ids already present, so no duplicates.
- **Plugin renamed `novahiz` → `novahiz-workflow`** (descriptive id in the
  image of `novahiz-token-economy`), and the live plugin copy is resynced from
  the source on install — the running session no longer lags the repo.
- **Gate tests are hermetic to `NOVAHIZ_GATE`**: an operator running
  `novahiz gate off` no longer turns two MCP gate tests red — child processes
  get a sanitized environment.
- **`tsconfig.build.json` restored**: `npm run prepare` referenced a file that
  was missing from the working copy.

### Changed

- **LSP declared**: the live opencode config carries an `lsp` object with five
  servers verified present on the machine (dart, typescript, bash, yaml, json);
  the generated config writes `lsp: true` (portable — no dead entries on user
  machines). Verified against OpenCode v2.0.24: the config is accepted and
  preserved (`config.get` echoes it), but V2 has no LSP runtime yet — no server
  is started until upstream ships one.

## [0.6.0] - 2026-10-06

Feature release: the gate learns project scope, and Stitch design projects
get a capture → composite → fidelity-verdict loop.

### Added

- **`R16-stitch-fidelity` gate rule**: editing a UI file (`*.tsx`, `*.jsx`,
  `*.vue`, `*.svelte`, `*.dart`, `*.css`, `*.scss`, `*.html`) now requires
  the `novahiz-stitch-fidelity` skill — but only inside a project that
  carries `stitch/**` references. This is the new `projectGlobs` selector
  (`src/spec.ts`, `src/gate.ts`): nearest ancestor of the edited file
  holding `.git`, `package.json` or `pubspec.yaml`, globs written from that
  root. Projects without Stitch references are unaffected.
- **`novahiz-stitch-fidelity` skill**: `scripts/stitch_capture.mjs` (adb:
  uiautomator dump, screencap, input, adb.autoStart), `scripts/stitch_composite.mjs`
  (screenshot ↔ design overlay), the fidelity judgment grid, capture
  recipes and a `verify.config.defaults.json`.
- **`stitch-fidelity` provider** (`kind: commands`): adb prerequisite with
  per-OS bootstrap (winget / brew / apt), categories `design-ui`, `expo`,
  `flutter`; `stitch_capture.mjs --check` reports the seven readiness items.
- Optional `stitch-verify` roadmap step (`kind: verify`) in two roadmaps.
- Tests: `tests/gate-stitch-fidelity.test.ts` — project-scoped enforcement.

### Changed

- README headline and counts refreshed: 99 skills, 13 gate rules, 8 MCP
  providers, version line at 0.6.0 (was advertising 96/11/7 and 0.4.1).

## [0.5.2] - 2026-10-05

Maintenance release closing the three leftovers traced right after `0.5.1`:
the installer's dead `plugin` config key, the unread `tokens` block of the
example config, and the scheduler's 0 ms wake loop on a busy task.

### Fixed

- `install/install.mjs` no longer writes a `"plugin"` array of **file paths**
  into a freshly created `opencode.jsonc`. opencode never read it (the plugins
  are loaded from `<config>/plugins`, proved in E2E: the key pointed at the
  repo while the loaded copies came from the plugins directory) and a file
  entry triggered `configured plugin path must be a directory` at every
  startup. Existing configs are left untouched.
- `novahiz.config.example.json` no longer advertises a `tokens` block
  (`enabled`, `trimOutputs`, `keepHeadLines`, `dedupeReads`, `capOutputTokens`,
  `trimTools`, …) that no code ever read — a leftover of a layer that was never
  shipped. The example now carries exactly the keys `defaultConfig()` writes,
  and `docs/TOKENS.md` states it instead of pointing at a block that should
  not be there.
- `mcp/clepsydre/src/scheduler.ts`: `arm()` no longer arms a timer for a task
  that is already running. A past-due schedule on a busy task used to feed a
  0 ms `wake → skip → arm` loop (one task-store read per turn) for the whole
  execution, and a manual trigger could sustain it. The lock release now goes
  through `release()`, which re-evaluates the calendar once the task is free,
  so a due occurrence is still caught up exactly once instead of by the spin.

## [0.5.1] - 2026-10-05

Fix-forward release: the `v0.5.0` tag was pushed but its CI never reached
`npm publish`, so no `0.5.0` exists on the registry.

### Fixed

- `tests/memory-robust.test.ts` built the child process's import URL from a
  hardcoded absolute path (`file:///C:/Users/...`): the two-process lock test
  only passed on one machine and failed every CI run with "le fils ne s'est
  jamais signale pret". The URL now derives from `import.meta.url`.
- `tests/clepsydre-scheduler.test.ts` (lock test) observed the released lock
  a single `setImmediate` after `release()`, racing a wake armed at delay 0
  for a past-due schedule: depending on event-loop timing it saw either
  `busy = []` or the task re-locked by a second execution. The test stops the
  wake before observing the state, so the lock-release assertion is
  deterministic. The re-arm it exposes (a past-due schedule on a busy task
  keeps `arm()` at delay 0) is left to the scheduler, not to this release.

## [0.5.0] - 2026-10-05

### Added

- **Token economy, plugin + skill** (`adapters/opencode/novahiz-token-economy.ts`,
  `skills/token-economy/SKILL.md`): the plugin trims oversized tool output
  before it reaches the model - head kept, full text written to
  `<NOVAHIZ_HOME>/tmp/tool-output/`, footer naming the file to re-read instead
  of re-running - and `/novahiz-tokens` posts the estimated saving for the
  session without a model call. Strictly opt-in: nothing happens until
  `NOVAHIZ_TOKEN_ECONOMY=1`, `read`/`edit`/`write` and skill output are never
  trimmed, and any plugin error fails open. Budgets: `NOVAHIZ_TE_MAX_LINES`
  (120), `NOVAHIZ_TE_MAX_BYTES` (16384), `NOVAHIZ_TE_TOOLS`,
  `NOVAHIZ_TE_DUMP_DIR`. The skill carries the agent-side rules (read the
  smallest thing, batch calls, delegate exploration, answer in paths).
- The installer now copies both plugin files into `<config>/plugins/`, the
  directory opencode actually loads plugins from.

### Fixed

- **Argus vulnerable fixtures are no longer collected by the test runner**:
  `mcp/argus/src/test/` was renamed to `mcp/argus/src/fixtures/`, so
  `node --test` (and `node scripts/ci-local.mjs`) stops picking
  `test_xss.js` - a deliberately vulnerable sample - up as a test file and
  failing on `require is not defined in ES module scope`. The argus end-to-end
  suite still reports 30/30.
- `tests/clepsydre-tools.test.ts` used a one-shot date hardcoded to
  `2026-10-05T09:00:00Z`, which started failing once the clock passed it; the
  test now uses a date relative to now.

### Docs

- `docs/TOKENS.md` rewritten around what is implemented (the plugin, the
  skill, `novahiz tokens`); it now states that the `tokens` block of
  `novahiz.config.example.json` is read by no code.

## [0.4.1] - 2026-10-05

### Fixed

- **`npm install -g novahiz` works on npm 11.16+**, where install scripts no
  longer count as approved unless they appear in `allowScripts` and a global
  install has no `package.json` to record that approval in — npm prints
  `npm warn allow-scripts novahiz (...)` and, depending on the version, skips
  the postinstall so nothing gets configured. The recommended command is
  `npm install -g --allow-scripts=novahiz novahiz`;
  `npm config set allow-scripts=novahiz --location=user` makes it permanent so
  plain `npm install -g novahiz` works afterwards.
- **The published 0.4.0 tarball still carried the dry-run postinstall**
  (`node install/install.mjs --dry-run`) — the `--yes` republish never reached
  the registry, so even an allowed postinstall only printed the next step
  instead of installing. 0.4.1 publishes `postinstall: node install/install.mjs
  --yes`.
- **`novahiz` finishes the setup itself when npm skipped the postinstall**: the
  first run of the CLI finds no `~/.config/novahiz/.novahiz-install.json`
  manifest and executes `install/install.mjs --yes` once before the command
  runs. `-v`, `--version`, `--help`, `-h` and `NOVAHIZ_AUTOINSTALL=0` skip the
  bootstrap; a repo checkout (outside `node_modules`) is never touched.

### Docs

- README quick start rewritten: the one-liner carries `--allow-scripts`, both
  fallbacks are listed, and the `ENOENT: package.json` trap of running the flag
  without a package name is called out.

## [0.4.0] - 2026-10-05

### Added

- **Zero-friction install for the community** - `providers.autoInstall` now
  defaults to `true` (the official skill packs impeccable, flutter, dart and
  expo install with `novahiz-install`, so gate rule R14 never blocks a fresh
  setup); Playwright MCP installs globally using the catalog pin instead of an
  on-demand npx download; the postinstall dry-run prints the exact next step;
  `files` ships `CHANGELOG.md` and `scripts/` so `npm run ci:local` works from
  the published package. Version 0.4.0 (breaking renames: plugin
  `novahiz-plugin.ts`, MCP `novahiz-<function>` ids).
- **clepsydre** - a local scheduling MCP server (`mcp/clepsydre`) written in
  this repository with zero npm dependency: 5-field cron expressions plus
  macros, `every Ns/Nm` intervals, one-shot ISO dates, IANA timezones, an
  atomic JSON store with a JSONL execution journal, and 14 `clepsydre_*` tools
  (CRUD, enable/disable, detached manual runs, history, schedule validation).
  Both MCP protocol eras are supported (`initialize` legacy and the 2026-07-28
  `server/discover` era). The stdio transport, protocol layer, parser,
  scheduler, and executors are original code — no third-party scheduler code
  is used or vendored.
- `clepsydre-mcp` bin entry in `package.json`; `mcp-clepsydre-probe` check in
  `novahiz doctor --deep`.
- `novahiz-gate` — the rule gate extracted from the core server into its own
  stdio MCP server (`mcp/novahiz-gate`, tool `novahiz_gate`, same `src/gate.ts`
  core as the CLI), with `mcp-gate` and `mcp-gate-probe` checks in
  `novahiz doctor` (the probe runs with `--deep`).

### Changed

- Plugin file renamed to the same `novahiz-<function>` convention:
  `adapters/opencode/novahiz.ts` → `novahiz-plugin.ts`, in the source tree and
  in `~/.config/opencode/plugins/` (installer scripts, doctor `adapter` check,
  tests, and docs follow).
- MCP server ids renamed to the `novahiz-<function>` convention:
  `lodestone` → `novahiz-search`, `clepsydre` → `novahiz-scheduler`, `argus` →
  `novahiz-scan`, `novahiz` → `novahiz-core`. Updated in
  `catalog/providers.json`, `opencode.jsonc`, the installer templates, the
  plugin fallback and the docs; tool names (`lodestone_*`, `clepsydre_*`,
  `novahiz_*`) and file paths are unchanged.

- The external scheduler providers are replaced by the local `clepsydre`
  server: `opencode.jsonc` now launches `node mcp/clepsydre/index.mjs`
  instead of the former `mcp-cron` command, `catalog/providers.json` lists
  `clepsydre` (local, Apache-2.0) in place of the `cron` venv-clone entry,
  and the `cron_*` gate tools were renamed to their `clepsydre_*`
  equivalents across `src/spec.ts`, `install/lib.mjs`, the adapter, the
  configs, and `docs/CONFIGURATION.md`.
- `providers.disabled` defaults to `[]`: every bundled server now runs
  locally with no setup step.

### Removed

- The `cron` provider entry (third-party scheduler clone) and its
  documentation. Replaced by `clepsydre`; no third-party scheduler
  dependency remains. See `NOTICE.md` for provenance.
- The `security` provider (`security-mcp`) and every installation vector for
  it: the entry is gone from `catalog/providers.json`, and `install.mjs` /
  `bootstrap.mjs` keep an empty MCP install list while purging any trace of
  `security-mcp` or `mcp-cron` (shim and global package) on every run — never
  reinstall, per explicit user decision. `providers.disabled` in
  `novahiz.config.json` keeps the id out of the registry; the `audit` category
  stays served by `novahiz-scan`.

### Fixed

- **Default-path skill packs installed again** - `providers.autoInstall` runs
  `deps --install` on every fresh setup, which exposed a latent guard refusal:
  `refused unsafe token: *` on the `--skill *` commands of flutter-skills and
  dart-skills (expo and impeccable listed their skills explicitly and passed).
  `SAFE_TOKEN` in `src/exec.ts` now admits `*` with the rationale on the spot:
  cmd.exe does not glob and the POSIX branch spawns without a shell, so the
  glob reaches the skills CLI, which expands it. Verified 4/4 `ok`.
- **Audit 2026-09-25 follow-up — every P0→P3 finding resolved in one batch.**
  - **P0 (secret exposure)** — the Stitch API key left `opencode.jsonc`: the
    header now references `{env:NOVAHIZ_STITCH_API_KEY}` and the value lives in
    the user environment (never logged, never printed). Rotating the key in the
    Google Cloud console is the one manual step remaining.
  - **P1 (gate hardening)** — the CLI accepts `--tools` (the plugin passes its
    frozen snapshot, so a live `gate.tools` edit cannot weaken enforcement
    before the required restart) and `--prompt` (the last prompt seeds the
    tier); it classifies the seed itself when `--categories` is empty instead
    of evaluating unscoped, failing closed only when classification breaks.
    The MCP gate follows: tool case normalized, DB-recorded skills unioned
    like the CLI, warn/audit mode reports `wouldBlock` instead of blocking
    silently, and only block mode fails closed on DB errors.
  - **P2 (robustness)** — the plugin runner is async: a CLI/MCP call can no
    longer freeze OpenCode's event loop for up to 30 s, and a deterministic
    timeout flag replaced the status/signal heuristic. `novahiz-scan` joined
    the hard-coded MCP fallbacks and every catalog server registers with a
    structured 120 s timeout. `snap_restore` and `clepsydre_enable_task` joined
    `gate.tools` across all six copies; R8 covers the docs tree,
    README/CHANGELOG and docs-writing prompts; R13/R14 skip sub-200-char
    touch-ups (`minChange: 200`; the doctor's operational probe now carries a
    real CSS payload and asserts the trivial case stays allowed); classify's
    lite tier only advertises skills the gate enforces; the inline gate-repair
    text gained its step 3; `writeState` writes through a temp file + rename;
    the dirty-path marker rejects cross-drive absolute paths; prompt text is
    no longer logged (language + size only); doctor flags missing script
    arguments (R1) and version-drifted installed copies (R6).
  - **P3 (hygiene)** — purged 63 `*.novahiz-bak`/`*.pre-v2` files, the stale
    `opencode.jsonc.bak`, and the dead `mcp-cron`/`security-mcp` global shims
    (with two orphaned `mcp-cron` processes); repaired three memory slots
    (addendum heading, duplicated review block, comma-split tags).
