---
name: novahiz-php
description: |
  PHP moderne au niveau du langage : typage strict, enums, readonly, gestion
  d'erreur par exceptions, analyse statique, Composer, sécurité des entrées.
  Déclenché sur un fichier PHP hors framework, un problème de type, une erreur
  fatale, un audit PSR, ou une dépendance Composer à trancher.
  Ne pas utiliser pour Laravel (novahiz-laravel) ni pour une couche de données
  gérée par un ORM (novahiz-data).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-php

## D'abord la version, toujours

La moitié des conseils PHP trouvés en ligne sont faux pour ta version.

```bash
php -v
php -r 'echo PHP_VERSION, " ", PHP_INT_SIZE, " ", extension_loaded("opcache") ? "opcache" : "no-opcache", PHP_EOL;'
composer show --direct
```

Ce qui n'existe pas avant : `readonly` sur classe en 8.2, les hooks de propriété
et la visibilité asymétrique en 8.4, `never` en 8.1. Écrire du 8.4 dans un projet
8.1 produit une erreur de syntaxe, pas un avertissement.

## Typage

- `declare(strict_types=1);` en première ligne de **chaque** fichier, pas
  seulement du point d'entrée : la directive est par fichier.
- Paramètres et retours typés partout, `mixed` seulement quand c'est vrai.
- `array` en paramètre cache un contrat : préférer un DTO, un enum ou une
  collection typée dès que le tableau a une forme.
- `?Type` pour « absent autorisé », `Type|null` pour un nullable explicite en
  union. Les deux disent la même chose, choisir une convention et s'y tenir.

```php
final readonly class Money
{
    public function __construct(
        public int $amount,
        public string $currency,
    ) {}
}
```

- `final` par défaut sur les classes de service : l'héritage se justifie, il ne
  s'anticipe pas.
- Enum plutôt que constantes de classe dès qu'un ensemble est fermé, et
  `match` plutôt que `switch` pour forcer l'exhaustivité.

## Erreurs

- Une fonction qui peut échouer lève une exception, elle ne retourne pas
  `false`. Les exceptions silencieuses (`@`, `??` posé sur un appel faillible)
  cachent l'erreur jusqu'en production.
- Une exception doit porter un contexte : le message dit quoi, les données
  attachées disent avec quoi.
- Attraper large (`\Throwable`) uniquement à la frontière d'un processus, pour
  journaliser puis convertir. Dans une couche métier, attraper précis.
- `set_exception_handler` et `set_error_handler` au point d'entrée : sans eux,
  une erreur fatale produit une page blanche.

## Analyse statique

C'est le seul filet qui attrape les erreurs avant l'exécution.

```bash
composer validate --strict
vendor/bin/phpstan analyse --level=max --no-progress
vendor/bin/php-cs-fixer fix --dry-run --diff
```

- Monter le niveau progressivement et corriger, jamais baisser le niveau pour
  faire passer la CI.
- Un `@phpstan-ignore` porte un commentaire expliquant pourquoi : sinon c'est une
  dette déguisée.

## Composer

```bash
composer why vendor/package
composer outdated --direct
composer audit
```

- Une contrainte de version ouverte (`^`) sur une bibliothèque interne est un
  pari : les bibliothèques internes se verrouillent.
- `composer.lock` versionné pour une application, ignoré pour une bibliothèque.
- `composer audit` fait partie de la CI : une vulnérabilité connue n'est pas un
  détail de style.

## Sécurité des entrées

- Mots de passe : `password_hash($p, PASSWORD_ARGON2ID)` et `password_verify`.
  Jamais `md5`, `sha1`, ni un `hash()` nu.
- Comparaison de jetons : `hash_equals`, pas `===`.
- Jamais `unserialize()` sur une entrée utilisateur. `json_decode` oui.
- Requêtes SQL : requêtes préparées avec paramètres liés. Une concaténation, même
  sur un entier casté, se relit un jour sans le cast.
- Chemins de fichiers : `realpath()` puis vérifier que le résultat reste sous la
  racine autorisée. Un `../` dans un nom de fichier suffit sinon.
- Sortie shell : `escapeshellarg`, ou mieux, `proc_open` avec un tableau
  d'arguments.

## Performance

```bash
php -d opcache.enable_cli=1 -r 'echo ini_get("opcache.enable_cli");'
php -d xdebug.mode=off vendor/bin/phpunit   # Xdebug fausse toute mesure
```

- **Sur le build Windows, opcache n'est pas chargé par défaut.** Mesuré : `php -m`
  ne liste pas « Zend OPcache » tant que `php.ini` ne contient pas
  `zend_extension=opcache`. Sans cette ligne, la commande de preuve ci-dessus
  renvoie une chaîne vide et on croit à tort que le cache est actif.
- Mesurer avant d'optimiser, et avec Xdebug désactivé : sinon on mesure le
  débogueur.
- `opcache` en production, avec `opcache.validate_timestamps=0` et un redémarrage
  explicite au déploiement. Garder `opcache.enable_cli=0` en développement, sinon
  on débogue du code mis en cache.
- Les allocations dans une boucle chaude se déplacent hors de la boucle ; le
  tableau se pré-dimensionne quand la taille est connue.

## Preuve avant de dire « c'est fait »

```bash
php -v
php -l chemin/vers/fichier.php
composer validate --strict
vendor/bin/phpstan analyse --no-progress
vendor/bin/phpunit --testsuite unit
```

## Quand ne pas utiliser cette skill

- Laravel, Eloquent, Artisan : `novahiz-laravel`.
- Schéma de base, migrations, index : `novahiz-data`.
- Une erreur dont le message exact n'est pas encore lu : le log et le stack
  trace d'abord, la réécriture après.
