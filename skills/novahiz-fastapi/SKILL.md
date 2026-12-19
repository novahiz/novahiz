---
name: novahiz-fastapi
description: |
  FastAPI : modèles Pydantic comme frontière, asynchrone sans appel bloquant,
  dépendances pour l'authentification et la session, gestion d'erreur explicite,
  schéma OpenAPI vérifié, tests avec pytest.
  Déclenché sur une route, un modèle de requête ou de réponse, une dépendance,
  une erreur 500 sous charge, ou une latence inexpliquée.
  Ne pas utiliser pour Django (novahiz-django) ni pour un service Node ou Go.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-fastapi

## Démarrer et vérifier

```bash
uvicorn app.main:app --reload
python -c "from app.main import app; print(len(app.routes), 'routes')"
pytest -q
```

Si `app.main:app` ne s'importe pas, aucune route ne fonctionnera et le message
d'uvicorn sera moins utile que l'import direct : commencer par là.

## Pydantic : la frontière, pas une formalité

- Un modèle par intention : `OrderCreate` (entrée), `OrderRead` (sortie). Réutiliser
  le modèle de table comme modèle d'entrée expose les champs qu'on ne veut pas
  écrire depuis l'extérieur.
- `response_model` sur chaque route : sans lui, un champ ajouté au modèle
  interne fuit dans la réponse.
- Les contraintes vivent dans le modèle (`Field(gt=0, max_length=64)`), pas dans
  un `if` au début de la fonction.
- Pydantic v2 : `model_dump()` et `model_validate()`, pas les méthodes v1. Un
  projet à moitié migré produit des `dict` non validés.

## Asynchrone : le piège principal

- Une route `async def` qui appelle une bibliothèque **bloquante** (driver
  synchrone, `requests`, lecture disque) bloque toute la boucle : une requête
  lente gèle le service.
- Deux issues propres : une route `def` (exécutée dans un pool de threads) avec un
  client synchrone, ou `async def` avec un client réellement asynchrone.
- Ne pas mélanger : `async def` + `Session` SQLAlchemy synchrone est le cas qui
  casse en production sous charge.
- Toute opération de plus de quelques centaines de millisecondes sort du cycle
  requête (file d'attente, tâche de fond).

## Dépendances

- `Depends` pour la session de base, l'utilisateur courant, les paramètres
  communs. Une dépendance `yield` ferme la ressource même en cas d'erreur.
- L'authentification est une dépendance, pas un contrôle recopié dans chaque
  route : `current_user: User = Depends(get_current_user)`.
- Une dépendance qui interroge la base à chaque requête d'une liste est un N+1
  déguisé : charger une fois, passer la valeur.

## Erreurs

- `HTTPException(status_code=..., detail=...)` pour un refus attendu ; la
  validation Pydantic produit déjà un 422 détaillé.
- Un gestionnaire d'exception global pour les erreurs non prévues : sans lui, le
  client reçoit une page HTML au lieu d'un JSON.
- Ne jamais renvoyer la trace interne au client ; la journaliser avec un
  identifiant de corrélation renvoyé dans la réponse.

## Base de données

- Une session par requête, fermée par la dépendance.
- SQLAlchemy : `selectinload` / `joinedload` pour charger une relation, sinon le
  N+1 revient par la sérialisation (un attribut relationnel lu paresseusement
  pendant `model_dump`).
- `expire_on_commit=False` sur une session longue, sinon un accès après commit
  déclenche une requête surprise.

## Schéma et sécurité

```bash
python -c "from app.main import app; import json; print(json.dumps(app.openapi()['paths'].keys().__iter__().__length_hint__()))"
```

- `/docs` fait partie du livrable : un schéma faux est un contrat faux pour les
  clients.
- CORS explicite, origines listées. `allow_origins=["*"]` avec credentials est
  refusé par les navigateurs et souvent « corrigé » en désactivant la sécurité.
- Un identifiant utilisateur ne vient jamais du corps de la requête quand il peut
  venir du jeton.

## Tests

```bash
pytest -q
pytest -q -k "auth or orders"
```

- `TestClient` pour les routes, avec une base de test isolée et recréée.
- Tester le 422 : une validation qui n'est jamais testée finit par être retirée.
- Un test de concurrence légère (`httpx.AsyncClient` + `asyncio.gather`) révèle le
  blocage de boucle qu'aucun test séquentiel ne voit.

## Preuve avant de dire « c'est fait »

```bash
python -c "from app.main import app; assert app.routes"
pytest -q
ruff check .
```

## Quand ne pas utiliser cette skill

- Django : `novahiz-django`.
- Python hors framework : `novahiz-python`.
- Un service Node ou Go : `novahiz-node`, `novahiz-go`.
