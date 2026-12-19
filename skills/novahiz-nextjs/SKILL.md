---
name: novahiz-nextjs
description: |
  Next.js App Router : frontière serveur/client, cache et revalidation, routes
  et route handlers, métadonnées, images, rendu statique contre dynamique,
  vérification par build complet.
  Déclenché sur une page, un layout, un route handler, un `use client` posé par
  défaut, une donnée périmée, ou un build qui échoue alors que le dev passe.
  Ne pas utiliser pour React seul avec Vite (novahiz-react), ni pour Angular ou
  Svelte.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-nextjs

## La version décide de l'API

```bash
npx next --version
npx tsc --noEmit
```

Entre deux majeures, Next.js déplace des choses. Vérifié sur la doc officielle :
**`next lint` a été retiré en v16**, avec une section « Migrate from `next lint`
to the ESLint CLI » dans le guide de migration. Lancer ESLint directement, et
relire le guide de mise à jour avant d'écrire une configuration de mémoire.

## Frontière serveur / client

- Par défaut, un composant est un **Server Component**. `"use client"` se pose
  au plus bas dans l'arbre, sur le composant qui a réellement besoin d'état ou
  d'un événement.
- Un `"use client"` en haut de l'arbre transforme toute la page en bundle client
  et annule le bénéfice du rendu serveur.
- Un Server Component ne peut pas passer de fonction à un Client Component : lui
  passer une donnée sérialisable, ou une action serveur.
- Aucun accès direct à `window`/`localStorage` dans un composant serveur, ni au
  niveau module d'un composant partagé.

## Données et cache

- Le cache est le premier suspect d'une donnée périmée. Comprendre ce qui est
  mis en cache avant de désactiver quoi que ce soit : `fetch` a un comportement
  par défaut qui change selon la version, les segments statiques sont pré-rendus.
- `revalidate` explicite plutôt que « ça finira par se rafraîchir ».
- Une page qui dépend d'une session ou d'un cookie est dynamique : le déclarer
  plutôt que subir un rendu statique qui fuit des données entre utilisateurs.
- Revalider par étiquette (`revalidateTag`) après une mutation, pas par un
  rechargement complet.

## Mutations

- Les Server Actions remplacent la route API pour un formulaire simple. Valider
  côté serveur même si le client valide : le client est contournable.
- Une action qui échoue renvoie un état exploitable, pas une exception nue.
- Une route API (`app/api/.../route.ts`) reste le bon choix pour un webhook ou
  un appel tiers qui a besoin d'en-têtes spécifiques.

## Rendu et performance

```bash
npm run build
```

Le `build` est la vraie vérification : il type-check, il échoue sur une erreur de
pré-rendu, et il affiche la taille de chaque route. Un dev qui passe et un build
qui casse est le cas classique du `window` utilisé pendant le rendu serveur.

- `next/image` avec `sizes` : sans `sizes`, l'image est servie trop grande sur
  mobile.
- Les polices par `next/font` évitent une requête tierce et le décalage de mise
  en page.
- Un composant client volumineux dans un layout global pèse sur toutes les pages.

## Métadonnées et accessibilité

- L'API `metadata` par route, plus `generateMetadata` quand le titre dépend des
  données.
- Un `h1` par page, une hiérarchie de titres continue.
- Un lien de navigation est un `Link`, pas un `a` : sinon rechargement complet.

## Tests

```bash
npx vitest run          # si Vitest est en place
npx playwright test     # parcours bout en bout
```

- Tester une Server Action revient à tester une fonction serveur : appel direct,
  sans navigateur.
- Un parcours Playwright qui traverse une frontière serveur→client attrape les
  erreurs d'hydratation qu'aucun test unitaire ne voit.

## Preuve avant de dire « c'est fait »

```bash
npx tsc --noEmit
npm run build
npx eslint . --max-warnings=0
```

## Quand ne pas utiliser cette skill

- React avec Vite, sans rendu serveur : `novahiz-react`.
- Angular ou Svelte : leurs skills dédiées.
- Un back-end séparé : `novahiz-node` ou `novahiz-php`.
