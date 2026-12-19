---
name: novahiz-dotnet
description: |
  .NET et ASP.NET Core : durées de vie d'injection, EF Core sans N+1 ni suivi
  inutile, asynchrone de bout en bout avec CancellationToken, types nullables
  stricts, secrets hors du dépôt, build et tests vérifiables.
  Déclenché sur un contrôleur ou une minimal API, un DbContext, une erreur de
  build liée aux nullable, un test lent, ou un secret dans appsettings.
  Ne pas utiliser pour Java, Node ou PHP : voir la skill correspondante.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-dotnet

## L'état réel du SDK

```bash
dotnet --version
dotnet --list-sdks
dotnet build --nologo
```

La documentation officielle suit **.NET 11** en novembre 2026. Une solution qui
compile chez un collègue et pas ici est presque toujours un SDK différent, pas un
paquet manquant — vérifier les SDK installés avant de toucher au `global.json`.

## Injection de dépendances

- `Singleton` : un état partagé pour toute la vie du processus. Un `DbContext` en
  singleton est un bug de concurrence.
- `Scoped` : une instance par requête. C'est la durée de vie d'un `DbContext`.
- `Transient` : une instance par résolution. Une dépendance coûteuse en transient
  se reconstruit à chaque injection.
- Une dépendance `Scoped` injectée dans un `Singleton` est capturée pour toujours :
  .NET le détecte au démarrage en développement, pas en production.

## EF Core

- `AsNoTracking()` sur toute lecture seule : le suivi de changement coûte de la
  mémoire et du temps pour rien.
- `Include` / `ThenInclude` pour charger explicitement, puis **projeter** avec
  `Select` : projeter évite de transporter des colonnes entières.
- Une boucle avec `FirstOrDefaultAsync` par identifiant est un N+1 :
  `Where(x => ids.Contains(x.Id))` puis regroupement en mémoire.
- Le chargement paresseux (`UseLazyLoadingProxies`) rend le N+1 invisible :
  à éviter en production, ou à surveiller par un test qui compte les commandes.
- `ExecuteUpdateAsync` / `ExecuteDeleteAsync` pour une mise à jour en masse, au
  lieu de charger mille entités pour en changer un champ.

## Asynchrone

- `async` jusqu'au bout : `.Result` et `.Wait()` bloquent un thread du pool et
  provoquent des interblocages sous charge.
- Propager le `CancellationToken` jusqu'aux appels EF et HTTP. Sans lui, une
  requête abandonnée par le client continue de travailler.
- `ConfigureAwait(false)` n'est pas nécessaire dans ASP.NET Core (pas de contexte
  de synchronisation) ; le copier partout ajoute du bruit.

## Types nullables et avertissements

- `<Nullable>enable</Nullable>` et `<TreatWarningsAsErrors>` sur les projets
  applicatifs : les avertissements nullable sont des bugs non encore déclenchés.
- `!` (null-forgiving) se justifie par un commentaire, sinon il déplace le
  problème.
- `record` pour les DTO, avec validation explicite : un `record` positionnel
  n'est pas une validation.

## Sécurité

- Secrets par `dotnet user-secrets` en développement, variables d'environnement
  ou coffre en production. Jamais dans `appsettings.json` versionné.
- Authentification et autorisation par politique, pas un `if (user.IsInRole(...))`
  recopié dans chaque action.
- Validation d'entrée par DataAnnotations ou FluentValidation à la frontière ;
  lier directement une entité EF à un corps de requête expose les champs qu'on
  ne voulait pas exposer.
- CORS explicite : `AllowAnyOrigin` avec credentials est refusé par les
  navigateurs, et le forcer est une faille.

## Tests

```bash
dotnet test --nologo
dotnet test --collect:"XPlat Code Coverage"
```

- `WebApplicationFactory` pour tester une API de bout en bout, avec une base en
  mémoire ou un conteneur.
- Un test qui compte les commandes EF attrape le N+1 qu'aucune assertion
  fonctionnelle ne voit.

## Preuve avant de dire « c'est fait »

```bash
dotnet build --nologo
dotnet format --verify-no-changes
dotnet test --nologo
```

## Quand ne pas utiliser cette skill

- Front-end Angular ou React : leurs skills dédiées.
- Un service Node, PHP ou Python : `novahiz-node`, `novahiz-php`,
  `novahiz-fastapi`.
