---
name: novahiz-rails
description: |
  Ruby on Rails : N+1 et includes, migrations réversibles, strong parameters et
  autorisation par objet, credentials hors du dépôt, files d'attente et tests
  parallèles.
  Déclenché sur un modèle ActiveRecord, un contrôleur, une migration, un job, une
  lenteur de page, ou une erreur 500 en production.
  Ne pas utiliser pour Ruby hors framework, ni pour Django ou Laravel.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-rails

## L'état réel de l'application

```bash
bin/rails --version
bin/rails db:migrate:status | tail -10
bin/rails test
```

Faits vérifiés dans les notes de version Rails 8.0 (guides officiels, novembre
2026, Rails 8.1.4.1) : **Kamal 2, Thruster, Solid Cable, Solid Cache, Propshaft
par défaut et un générateur d'authentification** figurent dans les nouveautés
majeures, et SQLite est la base par défaut de `rails new`. Jobs et cache peuvent
donc tourner en base, sans Redis. Vérifier les fichiers de configuration avant
d'affirmer qu'un service externe est nécessaire.

## ActiveRecord et N+1

- `includes` choisit la stratégie, `preload` force une requête séparée,
  `eager_load` force une jointure. `includes` est le bon défaut ; `eager_load`
  quand la condition porte sur la table jointe.
- Une vue qui itère `@users.each { |u| u.orders.count }` génère une requête par
  utilisateur : `includes(:orders)` puis `size`, pas `count`.
- `size` lit la collection chargée, `count` refait une requête, `length` charge
  tout. Choisir en connaissance de cause.
- `select(:id, :name)` pour une liste ; un `Model.all` qui charge des `text`
  volumineux se sent sur une page de 100 lignes.
- Un test qui compte les requêtes SQL est le seul garde-fou durable :

```ruby
assert_queries(3) { get users_path }
```

## Migrations

- Réversibles : `change` quand c'est possible, `up`/`down` sinon, jamais `up`
  seul.
- Une migration appliquée ne se modifie pas.
- `add_index` dans la même migration que la colonne, avec `algorithm: :concurrently`
  sur une table en production (hors transaction explicite).
- `bin/rails db:prepare` en déploiement, pas `db:create` + `db:migrate` à la main.

## Contrôleurs et sécurité

- Strong parameters systématiques : `params.require(:order).permit(:total_cents)`.
  Un `params[:order]` passé à `update` est une escalade de privilèges.
- Autorisation par objet : une `before_action` qui vérifie l'appartenance, ou
  Pundit. `current_user.orders.find(params[:id])` vaut mieux qu'un
  `Order.find` suivi d'un `if`.
- `protect_from_forgery` actif ; ne pas l'exempter pour « faire passer » un front.
- Credentials : `bin/rails credentials:edit`, `RAILS_MASTER_KEY` hors du dépôt.
  Une clé commitée est un incident.

## Jobs et temps

- Un job idempotent : un retry ne doit pas dupliquer un effet.
- `retry_on` avec un nombre fini et un backoff ; une boucle de retry infinie
  sature la file.
- `Time.current` (fuseau applicatif) plutôt que `Time.now` ; `Date.today` est
  local, pas applicatif.
- `with_lock` ou une contrainte unique en base pour les écritures concurrentes :
  un `if` en Ruby ne protège de rien.

## Tests

```bash
bin/rails test
bin/rails test:system
```

- Fixtures ou factories : une seule des deux, sinon les données se contredisent.
- Un test système Playwright/Capybara pour les parcours critiques ; le reste en
  test d'intégration.
- `assert_changes` / `assert_no_difference` pour les effets de bord.

## Preuve avant de dire « c'est fait »

```bash
bin/rails db:migrate:status
bin/rails test
bin/rubocop          # si le projet l'a
bin/brakeman -q      # analyse de sécurité statique
```

## Quand ne pas utiliser cette skill

- Django ou Laravel : `novahiz-django`, `novahiz-laravel`.
- Ruby hors framework : pas de skill dédiée, rester sur les conventions Ruby.
- Schéma Postgres et index : `novahiz-data`.
