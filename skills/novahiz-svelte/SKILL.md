---
name: novahiz-svelte
description: |
  Svelte 5 et SvelteKit : runes ($state, $derived, $effect), load côté serveur,
  actions de formulaire, sécurité SSR, avertissements d'accessibilité du
  compilateur, vérification par svelte-check et build.
  Déclenché sur un composant, une page de route, un load, une action de
  formulaire, une erreur d'hydratation, ou un avertissement de compilation.
  Ne pas utiliser pour React, Next.js ou Angular : chaque framework a sa skill.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-svelte

## Version et vérification de base

```bash
npx sv check                                # CLI actuelle : lance svelte-check
npx svelte-check --tsconfig ./tsconfig.json # equivalent, projet par projet
npm run build
```

`svelte-check` est le seul outil qui type-check un composant `.svelte` : ni `tsc`
seul ni le build ne remplacent ce contrôle. La doc officielle appelle désormais
`sv check` depuis la CLI `sv`.

## Runes (Svelte 5)

- `$state` pour l'état mutable, `$derived` pour une valeur calculée, `$effect`
  pour un effet de bord. Un `$effect` qui écrit dans un `$state` est une boucle
  en puissance : calculer avec `$derived` à la place.
- `$state` sur un objet suit les mutations profondes ; sur un tableau, réassigner
  reste plus lisible que muter en place.
- `$bindable` pour une liaison bidirectionnelle explicite sur une prop.
- Les runes remplacent `export let` et `$:` : mélanger les deux styles dans un
  même projet produit des comportements incohérents.

## SvelteKit : où vit la logique

- `+page.server.ts` / `+layout.server.ts` pour le `load` qui touche une base ou
  un secret. Le `load` universel (`+page.ts`) s'exécute aussi dans le navigateur :
  y lire une variable d'environnement serveur est une fuite.
- Une action de formulaire (`actions`) valide côté serveur et renvoie `fail(400,
  {...})` avec les messages ; jamais de validation uniquement côté client.
- `handle` (hooks serveur) pour l'authentification, pas un contrôle répété dans
  chaque `load`.

## SSR

- Aucun accès à `window`/`document` au niveau module : le composant est rendu sur
  le serveur d'abord. `onMount` pour le navigateur seulement.
- Une donnée qui diffère entre serveur et client provoque une erreur
  d'hydratation : dériver la même valeur des deux côtés, ou la charger côté
  serveur.
- Les `load` asynchrones se déclarent correctement : un `load` non attendu
  n'empêche pas le rendu mais laisse la page vide.

## Accessibilité

- Le compilateur signale les manques réels (`a11y-click-events-have-key-events`,
  `label` sans contrôle). Ces avertissements ne sont pas du bruit : ce sont des
  bugs d'usage.
- Un `div` cliquable devient un `button` ; une image a un `alt`.
- `svelte:head` pour un titre de page unique.

## Style

- Les styles sont encadrés par composant par défaut ; `:global` seulement quand
  c'est voulu, et il fuit.
- Les variables CSS pour les thèmes, plutôt que des classes conditionnelles
  partout.

## Tests

```bash
npx vitest run
npx playwright test
```

- Un composant se teste par son rôle accessible, pas par sa classe CSS.
- Un parcours Playwright attrape ce que Vitest ne voit pas : la frontière
  serveur, les redirections et les erreurs d'hydratation.

## Preuve avant de dire « c'est fait »

```bash
npx svelte-check --tsconfig ./tsconfig.json
npm run build
npx vitest run
```

## Quand ne pas utiliser cette skill

- React, Next.js, Angular : leurs skills dédiées.
- Un service back-end : `novahiz-node` ou `novahiz-php`.
