---
name: novahiz-python
description: |
  Python moderne : typage et analyse statique, pièges de mutabilité, gestion
  d'erreur par exceptions chaînées, asynchrone sans blocage, packaging et audit
  de dépendances, sécurité des entrées.
  Déclenché sur un script ou module Python, une erreur de type, un import lent,
  un test qui passe en local et casse en CI, ou une dépendance douteuse.
  Ne pas utiliser pour Django (novahiz-django) ni pour du typage côté front.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-python

## La version et l'environnement avant tout

```bash
python -V
python -c "import sys; print(sys.executable, sys.version_info)"
pip list --format=freeze | wc -l
```

Un `ModuleNotFoundError` sur un projet qui « marchait hier » est presque toujours
un interpréteur différent, pas un paquet perdu. Vérifier `sys.executable` avant
d'installer quoi que ce soit.

- Un environnement virtuel par projet, jamais d'installation globale implicite.
- `pyproject.toml` comme source des dépendances ; pas de `requirements.txt`
  parallèle qui dérive.
- Épingler ce qui est installé, y compris les dépendances indirectes.

## Typage : ce qui attrape les bugs avant l'exécution

```bash
python -m mypy . --strict          # ou pyright
python -m ruff check .
python -m ruff format --check .
```

- Annoter les signatures publiques, pas les variables locales évidentes.
- `from __future__ import annotations` pour ne pas payer le coût d'évaluation.
- Un `Any` explicite porte un commentaire ; un `Any` implicite est une dette.
- Les generics se déclarent (`list[str]`, `dict[str, int]`) : `list` nu perd tout.

## Mutabilité : les trois pièges qui coûtent cher

```python
def collect(item, bucket=[]):   # JAMAIS : la liste vit entre les appels
    ...

def collect(item, bucket=None): # correct
    bucket = [] if bucket is None else bucket
```

- `None` comme défaut, jamais une structure mutable.
- `dataclass(frozen=True)` pour les objets-valeurs : le hash et l'égalité
  deviennent prévisibles.
- Copier explicitement (`list(x)`, `dict(x)`, `copy.deepcopy`) avant de muter une
  structure reçue d'un appelant.

## Erreurs

- Une exception, pas un `None` ambigu. `return None` pour signaler un échec se
  confond avec une valeur légitime.
- `except Exception as exc:` puis `raise RuntimeError("contexte") from exc` :
  la chaîne garde la cause. Sans `from exc`, le diagnostic est perdu.
- `except` nu attrape aussi `KeyboardInterrupt` et `SystemExit` : à réserver au
  processus racine, jamais dans une bibliothèque.
- Les erreurs de validation se déclarent en classes dédiées, pas en `ValueError`
  générique partout.

## Asynchrone

- Un appel bloquant dans une coroutine bloque toute la boucle. `requests`,
  `time.sleep`, une lecture disque : passer par `asyncio.to_thread(...)`.
- Mesurer au lieu de supposer :

```bash
PYTHONASYNCIODEBUG=1 python -X dev app.py
```

- Une `Task` non attendue disparaît sans bruit : garder la référence ou utiliser
  un `TaskGroup`.

## Performance

```bash
python -X importtime -c "import app"   # ou voir les imports lents
python -m timeit -s "import app" "app.work()"
```

- Un générateur au lieu d'une liste quand on ne consomme qu'une fois.
- Mesurer avec `timeit` ou `cProfile`, jamais avec un `print` chronométré.
- L'import lent est un coût de démarrage, pas un coût de requête : ne pas le
  confondre avec l'algorithme.

## Sécurité des entrées

- `subprocess.run([...], shell=False)`. Une chaîne avec `shell=True` et une
  variable interpolée est une injection de commande.
- `yaml.safe_load`, jamais `yaml.load` sans `Loader`.
- `pickle` et `marshal` sur des données non fiables : exécution de code.
- `eval`/`exec` sur une entrée : refus.
- `sqlite3` et les drivers SQL : paramètres liés, jamais de f-string dans le SQL.
- Audit des dépendances :

```bash
pip-audit
```

## Preuve avant de dire « c'est fait »

```bash
python -m compileall -q src
python -m ruff check .
python -m mypy src
python -m pytest -q
pip-audit
```

Si le projet n'a pas d'outil de type, le dire au lieu de prétendre avoir vérifié.

## Quand ne pas utiliser cette skill

- Django, ORM, migrations, vues : `novahiz-django`.
- Une base Postgres et ses index : `novahiz-data`.
- Un service HTTP asynchrone en Node : `novahiz-node`.
