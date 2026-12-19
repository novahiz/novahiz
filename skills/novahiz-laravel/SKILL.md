---
name: novahiz-laravel
description: |
  Ingénierie Laravel : Eloquent et N+1, migrations, files d'attente, validation,
  tests Pest, diagnostic d'erreur, et branchement sur le serveur MCP Laravel Boost
  quand il est installé pour lire le vrai schéma et les vraies erreurs.
  Déclenché sur contrôleur, modèle, migration, job, policy, requête Livewire, ou
  une erreur Laravel à diagnostiquer.
  Ne pas utiliser pour du PHP hors framework (novahiz-php), ni pour un modèle de
  données Supabase ou Prisma (novahiz-data).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-laravel

## Le réflexe qui évite la majorité des erreurs

Aucune API Laravel ne s'écrit de mémoire. Deux sources vérifiables, dans cet ordre :

1. **Le code du projet** : la version réellement installée décide de ce qui existe.
2. **Boost MCP**, si `laravel/boost` est présent : il lit le schéma de la base, les
   dernières erreurs, les logs navigateur et la documentation versionnée.

```bash
php artisan about --only=environment   # versions réelles
composer show laravel/boost            # Boost est-il installé ici ?
php artisan boost:list-skills          # les skills réellement disponibles
```

`php artisan list boost` ne sert à rien comme test : sans Boost il affiche l'aide
générique et réussit. Mesuré, donc corrigé.

**Ne jamais annoncer « 12 skills ».** Mesuré sur un squelette Laravel 13.44.1 avec
Boost 2.10 : `boost:list-skills` renvoie **4** skills (infer-conventions,
laravel-best-practices, tailwindcss-development, testing-best-practices). Les
skills Livewire, Inertia, Volt, Folio, Pennant ou FluxUI n'apparaissent que si le
paquet correspondant est installé. La liste dépend du projet, pas de la doc.

Boost MCP expose 9 outils, mesurés : `database-schema`, `database-query`,
`database-connections`, `last-error`, `read-log-entries`, `browser-logs`,
`search-docs`, `get-absolute-url`, `record-rule`. Les quatre premiers remplacent
toute supposition sur le schéma ou sur l'erreur en cours.

Ce que `boost:install` écrit réellement dans un projet, mesuré avec OpenCode
détecté : un `opencode.json` de projet déclarant le serveur MCP `laravel-boost`
(`php artisan boost:mcp`), un `AGENTS.md` de règles permanentes, et un
`.mcp.json`. Il faut donc que `php` soit sur le PATH, sinon le serveur ne démarre
pas.

Si Boost n'est pas là et que le projet est Laravel 12+, proposer :
`composer require laravel/boost --dev` puis `php artisan boost:install`.
Ne l'installer jamais sans accord : c'est une dépendance qui écrit des fichiers.

## Eloquent

**N+1 d'abord, requête ensuite.** Le garde-fou a changé de mécanisme selon la
version, et se tromper ici ne produit aucune erreur — juste des requêtes
invisibles.

```php
// Laravel <= 12 : app/Providers/AppServiceProvider.php, boot()
Model::preventLazyLoading(! app()->isProduction());
```

```php
// Laravel 13 : mesuré sur 13.44.1, le drapeau statique est bien mis à true,
// mais le garde-fou lit une propriété d'instance restée false. Résultat :
// aucun accès paresseux ne lève. Il faut la propriété sur le modèle concerné.
public $preventsLazyLoading = true;
```

```php
// La seule preuve fiable, indépendante de la version : un test qui attend
// l'exception.
public function test_un_acces_paresseux_leve(): void
{
    $user = User::factory()->create();
    Order::factory()->create(['user_id' => $user->id]);

    $this->expectException(\Illuminate\Database\LazyLoadingViolationException::class);
    User::query()->get()->each(fn ($row) => $row->orders->count());
}
```

Sur Laravel 13.44.1, `php artisan about` et une suite de 6 tests ont confirmé :
avec la seule ligne d'`AppServiceProvider`, l'accès paresseux passe sans bruit ;
avec la propriété d'instance, l'exception est levée. Ne jamais conseiller ce
garde-fou sans l'avoir vu lever une fois.

Charger explicitement (`with`, `withCount`, `loadMissing`), puis mesurer :

```bash
php artisan tinker --execute='DB::listen(fn($q) => dump($q->sql));'
```

Règles qui tiennent :

- `select()` quand on n'a pas besoin de toutes les colonnes, surtout sur les
  tables à colonnes larges.
- `chunkById()` plutôt que `chunk()` dès que la requête filtre ou trie.
- `updateOrCreate` dans une transaction quand deux colonnes uniques coexistent.
- Un accessor calculé ne déclenche pas de requête : un accessor qui touche une
  relation, si.

## Migrations

- Une migration appliquée ne se modifie **jamais** : on en ajoute une.
- Écrire le `down()` pour de vrai. Un `down()` vide est une migration non
  réversible, pas une migration terminée.
- Vérifier avant d'exécuter :

```bash
php artisan migrate --pretend
php artisan db:show && php artisan db:table users
```

- Sur une table volumineuse, séparer schéma et données, et indexer dans la même
  migration que la colonne ajoutée.
- Suppression de colonne : vérifier les usages avant, jamais dans le même
  déploiement que le code qui la lit encore.

## Files d'attente et travaux longs

- Un job idempotent, sinon un `retry` produit des doublons.
- `ShouldBeUnique` pour les jobs qui ne supportent pas la concurrence,
  `$tries`, `$backoff`, `retryUntil()` explicites plutôt que les défauts.
- `failed_jobs` surveillé : `php artisan queue:monitor default:100`.
- Toute opération de plus d'une seconde sort du cycle requête.

## Validation

- `FormRequest` à la frontière, puis `$request->validated()`. Jamais `all()`,
  jamais `$request->input()` pour reconstruire une entité.
- Les règles métier qui dépendent de la base passent par une `Rule` explicite,
  pas par une closure illisible dans un tableau.
- `authorize()` dans le FormRequest quand la permission dépend de la ressource.

## Tests

Pest par défaut sur les projets récents, PHPUnit sinon. Ce qui compte :

```bash
php artisan test --filter=CheckoutTest
php artisan test --parallel
```

- `RefreshDatabase` sur les tests qui touchent la base, et des factories
  réalistes plutôt que des `Model::create` bricolés.
- Un test d'intégration HTTP vaut dix tests de méthode privée.
- Assertion sur l'effet observable (`assertDatabaseHas`, statut, JSON) et non sur
  l'appel interne.

## Sécurité

- `{{ }}` échappe, `{!! !!}` n'échappe pas : ce dernier seulement sur du contenu
  déjà filtré, jamais sur une entrée utilisateur.
- Mass assignment : `$fillable` explicite, jamais `$guarded = []` par défaut.
- Autorisation au niveau de la ressource (policy), pas seulement au niveau route.
- Toute route qui écrit est derrière `auth` + `verified` + `throttle` selon le cas.

## Preuve avant de dire « c'est fait »

```bash
php artisan about --only=environment
php artisan route:list --json
php artisan migrate --pretend
php artisan test
vendor/bin/pint --test          # style
vendor/bin/phpstan analyse      # si le projet l'a
```

Une réponse qui n'a exécuté aucune de ces commandes n'a rien prouvé.

Ces commandes ont été réellement exécutées le 2026-11-29 sur Laravel 13.44.1 et
PHP 8.4.28 : `about --only=environment` (valeurs réelles), `route:list --json`
(JSON valide, 4 routes), `make:migration` puis `migrate --pretend` (le SQL
s'affiche, rien n'est appliqué), `artisan test` (2 tests passés), `pint --test`
(propre), `composer validate --strict` (valide).

## Quand ne pas utiliser cette skill

- PHP pur, sans framework : `novahiz-php`.
- Modèle de données Supabase ou Prisma : `novahiz-data`.
- Conception d'écran ou de composant : les skills design, pas celle-ci.
- Débogage d'une erreur dont le message exact n'est pas encore connu : d'abord
  `storage/logs/laravel.log` et le stack trace, pas une réécriture au hasard.
