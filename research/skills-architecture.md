# Architecture des skills back-end étudiés, et ce que Novahiz en fait

Étude du 2026-11-29. Le corpus brut est dans `skills-references/`, chaque dossier
portant son `SOURCE.md`. Ce document ne recopie aucun texte : il décrit des
structures.

## 1. Qui publie officiellement quoi

| Technologie | Programme officiel | Preuve |
|---|---|---|
| Laravel | **oui**, Laravel Boost | laravel.com/docs/12.x/boost, section « Available Skills » |
| Supabase | **oui**, dépôt de l'éditeur, documenté sur le site | supabase.com/docs/guides/getting-started/ai-skills |
| Prisma | **oui** | prisma.io/docs/ai/tools/skills |
| PHP | **aucun** | php.net (llms.txt absent), dépôts php/web-php et php/php-src sans `skills/` |
| Node.js | **aucun** | nodejs.org/llms.txt sans occurrence de « skill », nodejs/node sans `skills/` |
| Express | **aucun** | expressjs.com/llms.txt sans occurrence, expressjs/express sans `skills/` |

Conclusion opérationnelle : pour PHP, Node et Express, il n'existe pas de source
officielle à copier. Nos skills sont donc les premières sur ce terrain, ce qui
augmente la responsabilité de leur exactitude.

## 2. Le patron commun : le `SKILL.md` est un routeur mince

Les trois programmes convergent sur la même forme :

- frontmatter minimal, `name` et `description` (Prisma s'arrête là ; Laravel
  ajoute un bloc de métadonnées portant la version du paquet) ;
- corps court, de 60 à 165 lignes ;
- la substance vit dans des dossiers voisins : `references/` chez Prisma et
  Supabase, `rules/` chez Boost ;
- sections récurrentes : quand appliquer, principes, checklists ordonnées par
  impact, pièges courants, références externes.

C'est une architecture de divulgation progressive : le routeur tient dans le
contexte, le détail n'est lu qu'au besoin.

## 3. Trois façons de vérifier, aucune preuve

| Programme | Ce qu'il demande pour vérifier | Ce qui manque |
|---|---|---|
| Laravel | lire les liens de documentation et l'index de règles | aucun résultat attendu |
| Supabase | relire le changelog, interroger le MCP | aucun test, aucune sortie attendue |
| Prisma | exécuter des commandes CLI listées | aucun critère de succès |

Aucun des neuf fichiers échantillonnés ne contient d'assertion exécutable, ni de
fixture, ni de phrase du type « si la commande renvoie X, c'est correct ». La
vérification est déléguée au jugement de l'agent.

## 4. Ce qui les rend efficaces, et qu'on garde

1. **La `description` fait le routage.** Elle dit *quand* déclencher, pas *quoi*
   faire. C'est le seul texte que le modèle voit avant de charger le skill.
2. **Un skill par surface.** Prisma découpe en 11 skills (CLI, client, setup)
   plutôt qu'un pavé unique. Le découpage réduit le contexte chargé.
3. **Checklists ordonnées par impact.** Postgres chez Supabase commence par la
   forme de requête et les connexions, pas par les réglages exotiques.
4. **Les pièges explicites.** « UPDATE a besoin d'une policy SELECT, sinon zéro
   ligne modifiée en silence » vaut plus que dix paragraphes de principes.

## 5. Ce qui leur manque, et qu'on ajoute

1. **Une preuve par commande, avec le résultat attendu.** Nos quatre skills ont
   une section « Preuve avant de dire c'est fait » avec les commandes exactes et
   l'objet de la mesure. C'est le principal écart.
2. **Un routage déterministe.** Chez eux, l'agent choisit seul de charger ou non.
   Chez nous, le gate impose la skill selon la catégorie et le chemin.
3. **« Quand ne pas utiliser ».** Nommer la skill voisine évite le recouvrement,
   qui est le défaut principal d'un corpus qui grandit.
4. **Le garde-fou destructif.** Migration irréversible, `drop`, `migrate dev` en
   production : nos skills disent explicitement quoi ne pas lancer.

## 6. Décisions prises pour nos skills

- Une section de preuve obligatoire, avec commandes exécutables.
- Une section « Quand ne pas utiliser » qui cite la skill voisine par son nom.
- Une métadonnée `version` pour suivre les évolutions.
- Aucun chemin absolu de machine : `portability-paths.test.ts` refuse sinon.
- **Longueur : règle révisée après mesure.** La règle initiale était 130 lignes
  maximum. Les quatre skills rendent 123 à 142 lignes, soit 5 à 6 k caractères :
  c'est un routeur plus une checklist, pas un pavé. Découper en `references/`
  pour gagner 30 lignes ajouterait de la navigation et un risque de renvoi
  cassé pour un gain de contexte négligeable. Seuil retenu désormais :
  **scinder au-delà de 200 lignes, ou dès qu'un sous-sujet dépasse 60 lignes de
  profondeur.**

## 7. Points ouverts

- **Dépendance Laravel Boost.** Nos skills la *proposent*, ne l'installent pas.
  Décider si Novahiz doit la recommander par défaut sur un projet Laravel 12+.
- **Tests d'invocation.** Aucun test ne vérifie encore que ces skills sont
  réellement chargées sur un prompt représentatif, au-delà de `classify`.
- **Documentation du gate périmée.** La table du skill `novahiz-gate` annonce que
  `R3-supabase` exige `supabase` et `supabase-postgres-best-practices`, les noms
  amont. Vérification faite dans `catalog/rules.json` : la règle exige en réalité
  `novahiz-supabase` et `novahiz-postgres`. Aucune skill tierce n'est donc
  imposée, mais la documentation du gate induit en erreur et mérite une
  correction séparée.

## 8. Ce qui a été vérifié par exécution, et ce qui ne peut pas l'être ici

Bac à sable `sandbox-express` (Node 26.13.0, Express 5.3.0), 5 tests, 0 échec :

| Affirmation de `novahiz-node` | Résultat mesuré |
|---|---|
| un rejet de promesse atteint le middleware d'erreur | 418 remonté par le middleware |
| `/*splat` capture le chemin | **faux tel quel** : `["a","b.txt"]`, un tableau de segments |
| un joker sur un seul segment | `["only.txt"]`, toujours un tableau |
| un `*` nu est refusé | `app.get("*", …)` lève à l'enregistrement |
| `/health` répond | 200, et 418 sur `/boom` via curl |

La deuxième ligne est le gain réel de l'exercice : la formulation d'origine
n'aurait pas empêché un agent d'écrire `String(req.params.splat)` et de produire
`"a,b.txt"`. La skill a été corrigée avec la mesure.

**Laravel et PHP ont depuis été exécutés** (PHP 8.4.28 NTS + Composer 2.11.3
installés, projet Laravel 13.44.1 + Boost 2.10) :

| Affirmation | Résultat mesuré |
|---|---|
| `about --only=environment` liste les versions | fonctionne |
| `route:list --json` produit du JSON exploitable | JSON valide, 4 routes |
| `migrate --pretend` montre le SQL sans appliquer | SQL affiché, base inchangée |
| `artisan test` passe | 2 tests passés |
| `pint --test` contrôle le style | propre |
| `composer validate --strict` | valide |
| `php artisan list boost` détecte Boost | **faux** : affiche l'aide générique et réussit sans Boost |
| Boost fournit « 12 skills » | **faux tel quel** : 4 skills sur un squelette nu, les autres dépendent des paquets installés |
| Boost MCP expose 9 outils | **vrai** : `database-schema`, `database-query`, `database-connections`, `last-error`, `read-log-entries`, `browser-logs`, `search-docs`, `get-absolute-url`, `record-rule` |
| opcache est actif par défaut | **faux sur Windows** : il faut `zend_extension=opcache`, sinon la commande de preuve renvoie une chaîne vide |

Quatre affirmations fausses corrigées au total sur cette session : le type du
paramètre de joker Express, la sonde de détection de Boost, le nombre de skills
Boost, et le mécanisme du garde-fou N+1 en Laravel 13. `boost:install` écrit
aussi un `opencode.json` de projet avec le serveur `laravel-boost`, un
`AGENTS.md` et un `.mcp.json`.

## 9. Le cas Laravel 13 : un garde-fou qui ne garde rien

Test de bout en bout sur un projet jetable (modèle, migration indexée, factory,
FormRequest, contrôleur, routes, 4 tests). Résultat : 6 tests passés, 14
assertions, Pint propre, deux routes enregistrées.

Mais la règle la plus importante de `novahiz-laravel` était fausse :

```
Model::preventLazyLoading(true)      -> static_flag = true
$fresh->preventsLazyLoading          -> false
$fresh->orders->count()              -> NO_THROW
public $preventsLazyLoading = true;  -> THREW LazyLoadingViolationException
```

En Laravel 13.44.1, le drapeau statique est posé mais le garde-fou lit une
propriété d'instance que le framework n'alimente jamais. La conséquence est
exactement le pire cas : aucune erreur, et un N+1 silencieux en production.

La leçon dépasse Laravel : une recommandation qui ne produit pas d'erreur quand
elle est mal appliquée doit être vérifiée par un test qui attend l'erreur. C'est
désormais la formulation retenue dans la skill — la propriété d'instance pour
Laravel 13, l'appel statique pour 12 et antérieur, et un test d'exception comme
seule preuve indépendante de la version.

## 10. Postgres réel : ce que `novahiz-data` disait à moitié

Exécuté le 2026-11-29 sur un Postgres 17 réel (PGlite, WASM, jetable). Rôle non
superutilisateur, RLS activé, 4 lignes, 50 000 lignes pour les plans.

| Affirmation | Résultat mesuré |
|---|---|
| RLS seule suffit à protéger | **non** : sans `GRANT`, `permission denied` 42501 — l'erreur arrive avant la policy |
| Table avec RLS et aucune policy | 0 ligne, **sans erreur** |
| `UPDATE` sans policy `UPDATE` | `affected_rows = 0`, **sans erreur**, ligne intacte |
| `security definer` contourne RLS | **oui** : 4 lignes vues contre 2 pour l'appelant |
| `set search_path = ''` oblige à qualifier | **oui** : nom nu → `42P01 relation "orders" does not exist` |
| Index composite sur `(user_id, status)` | `Seq Scan` 8,7 ms → `Index Only Scan` 0,33 ms sur `user_id` |
| Le même index filtre sur `status` seul | lit tout l'index, 16 666 lignes, 17,6 ms : l'ordre des colonnes décide |
| `OFFSET 40000` contre curseur | 25,8 ms contre 0,11 ms sur 50 000 lignes |

Deux manques comblés, un mythe démonté : le `GRANT` oublié (qui produit une
erreur, donc bruyant) et surtout la `UPDATE` silencieusement vide (qui ne produit
rien, donc dangereuse). Le détail « l'index existe donc il sert » est faux : c'est
la première colonne du prédicat qui décide.
