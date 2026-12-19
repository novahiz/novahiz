---
name: novahiz-django
description: |
  Django : ORM et N+1, migrations vérifiables, settings par environnement,
  durcissement via check --deploy, validation à la frontière, tests parallèles.
  Déclenché sur un modèle, une vue, un serializer, une migration, une erreur 500
  en production, ou une lenteur de liste.
  Ne pas utiliser pour Python hors framework (novahiz-python) ni pour un schéma
  Postgres posé hors ORM (novahiz-data).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-django

## État réel du projet

```bash
python -m django --version
python manage.py check
python manage.py check --deploy
python manage.py showmigrations --plan | tail -5
```

`check --deploy` liste les réglages qui coûtent cher en production : `DEBUG`,
`SECURE_HSTS_SECONDS`, cookies `Secure`, `ALLOWED_HOSTS`. C'est le premier
diagnostic à lancer, pas le dernier.

## ORM : le N+1 est la première cause de lenteur

- `select_related` pour une clé étrangère (jointure), `prefetch_related` pour une
  relation multiple (requête séparée puis regroupement). Confondre les deux donne
  soit des requêtes en trop, soit un produit cartésien.
- `QuerySet.exists()` quand on veut seulement savoir si une ligne existe ;
  `len(qs)` charge tout.
- `only()` / `defer()` pour éviter de tirer des colonnes `TextField` dans une
  liste.
- Mesurer les requêtes réellement émises :

```python
from django.db import connection
from django.test.utils import CaptureQueriesContext

with CaptureQueriesContext(connection) as captured:
    list(Order.objects.select_related("user")[:50])
print(len(captured))
```

Un compteur de requêtes dans un test vaut mieux qu'un `django-debug-toolbar`
qu'on oublie de regarder.

## Migrations

- Une migration appliquée ne se modifie jamais. Correction par une nouvelle.
- `makemigrations --check --dry-run` en CI : échoue si un modèle a changé sans
  migration, ce qui est le seul moyen d'éviter la dérive silencieuse.

```bash
python manage.py makemigrations --check --dry-run
```

- `RunPython` avec une fonction inverse réelle, sinon `migrate` devient à sens
  unique.
- Index dans la migration qui ajoute la colonne, pas six mois plus tard.
- Sur une grosse table, séparer schéma et données : `AddField` puis `RunPython`
  dans deux migrations distinctes.

## Settings

- Une seule source par environnement, lue depuis l'environnement (`os.environ`),
  avec des valeurs par défaut sûres : `DEBUG = os.environ.get("DJANGO_DEBUG") == "1"`.
- `SECRET_KEY` hors du dépôt, sans exception. Un secret commité est un incident,
  pas un détail de style.
- `ALLOWED_HOSTS` explicite ; `["*"]` désactive une protection réelle.
- `USE_TZ = True` et des dates conscientes du fuseau. `datetime.now()` sans
  fuseau est un bug qui se déclare six mois plus tard.
- `DATABASES` avec `CONN_MAX_AGE` en production, et un pooler si l'hébergeur en
  fournit un.

## Vues et validation

- La validation vit dans les formulaires et les serializers, pas dans la vue.
  Une vue qui « nettoie » un `request.POST` à la main est une faille en attente.
- Autorisation par objet (`has_object_permission`, `get_queryset` filtré), pas
  seulement `@login_required`. Une vue protégée qui renvoie l'objet d'un autre
  utilisateur reste une fuite.
- `@require_POST` ou vérification du verbe explicite sur toute action d'écriture.
- CSRF actif : ne jamais l'exempter pour « faire passer » un appel front.

## Tests

```bash
python manage.py test --parallel
pytest -q            # si le projet utilise pytest-django
```

- `TestCase` (transaction annulée) par défaut ; `TransactionTestCase` seulement
  quand on teste vraiment une transaction.
- Une factory par modèle, pas de fixtures JSON géantes qui pourrissent.
- Tester l'effet observable (statut, base, message) plutôt que l'appel interne.
- Un test qui compte les requêtes SQL est le seul garde-fou N+1 qui survit aux
  refactorings.

## Preuve avant de dire « c'est fait »

```bash
python manage.py check
python manage.py check --deploy
python manage.py makemigrations --check --dry-run
python manage.py test --parallel
```

## Quand ne pas utiliser cette skill

- Python pur, typage, packaging : `novahiz-python`.
- Schéma Postgres, RLS, plans de requête : `novahiz-data`.
- Un front séparé (React, Angular, Svelte) : sa skill dédiée.
