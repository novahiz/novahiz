---
name: novahiz-react
description: |
  React et son outillage Vite : effets qui ne synchronisent pas d'état dérivé,
  clés stables, mémoïsation mesurée, découpage du bundle, mode strict, tests
  Vitest, accessibilité.
  Déclenché sur un composant, un hook, une liste qui se réordonne, un rendu en
  boucle, un bundle qui grossit, ou un test qui passe seul et échoue en suite.
  Ne pas utiliser pour Angular, Next.js ou Svelte : chaque framework a sa skill.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-react

## Vérifier la chaîne réelle

```bash
node -v
npm ls react vite vitest
npx tsc --noEmit
```

Repères vérifiés dans la documentation officielle (novembre 2026) : **React 19.3**,
**Vite 8.x**. react.dev ne documente ni commande de build ni commande de test —
il renvoie explicitement vers un outil de build (`npm create vite@latest`) et
laisse le test à un runner tiers (Vitest). Un projet React n'a donc pas de CLI
unifiée : lire `scripts` dans `package.json` avant de dire « lance le build ».

## Effets : la source de la moitié des bugs

- Un `useEffect` qui recopie une prop dans un état est un état dupliqué. Calculer
  pendant le rendu, ou dériver avec `useMemo`.
- Un effet sans tableau de dépendances s'exécute à chaque rendu ; avec un tableau
  incomplet, il lit une valeur périmée. La dépendance manquante n'est pas un
  détail de lint.
- Un `setState` dans un effet déclenché par ce même état produit une boucle qui
  ne s'arrête que parce que React la coupe — c'est un bug masqué.
- Un abonnement (timer, socket, listener) retourne sa fonction de nettoyage.
  Sans elle, le mode strict double l'abonnement et le rend visible.
- Récupération de données : gérer les trois états (chargement, erreur, vide) et
  annuler avec `AbortController` au démontage, sinon la réponse tardive écrase
  l'état d'un composant démonté.

## Listes et clés

- Une clé stable et unique (`item.id`). Une clé d'index casse l'état local des
  enfants dès qu'on trie ou insère.
- Filtrer puis trier crée un nouveau tableau à chaque rendu : `useMemo` si la
  liste est grande, pas par réflexe.

## Mémoïsation : mesurer avant

- `memo`, `useMemo`, `useCallback` coûtent aussi. Les ajouter partout ralentit
  et obscurcit.
- Mesurer avec le profiler React DevTools : un composant qui se re-rend 200 fois
  se voit, un `useMemo` mal placé ne se voit pas.
- `useCallback` sur une fonction passée à un enfant `memo` a un sens ; sur une
  fonction utilisée dans le même composant, aucun.

## Contexte et état global

- Le contexte pour ce qui est réellement global (thème, session, locale). Un
  contexte qui change souvent re-rend tous ses consommateurs : découper, ou
  passer par un store externe (`useSyncExternalStore`).
- Un store global pour deux écrans est une dette : commencer local, extraire
  quand la duplication devient réelle.

## Build Vite

```bash
npm run build
npm run preview
```

- Vérifier la taille produite : un bundle qui double signale une dépendance
  importée en entier (`import _ from "lodash"` au lieu d'un import ciblé).
- Les imports dynamiques (`import()`) découpent réellement ; un import statique
  dans le composant racine annule le gain.
- Sourcemaps en production seulement si un service de collecte d'erreurs les
  consomme.

## Tests

```bash
npx vitest run
npx vitest run --coverage
```

- Tester le comportement visible (`getByRole`, `findByText`) plutôt que la
  structure du DOM : un test qui casse à chaque refonte de balisage ne teste pas
  le comportement.
- `act()` vient de React Testing Library : les mises à jour asynchrones non
  attendues produisent des avertissements qui cachent les vraies erreurs.

## Accessibilité

- Un élément cliquable est un `button` ou un `a`, pas un `div` avec `onClick`.
- Une image informative a un `alt` ; décorative, `alt=""`.
- Un formulaire associe chaque `label` à son champ par `htmlFor`/`id`.

## Preuve avant de dire « c'est fait »

```bash
npx tsc --noEmit
npx vitest run
npm run build
```

## Quand ne pas utiliser cette skill

- Angular, Next.js, Svelte : leurs skills dédiées.
- Un service HTTP Node : `novahiz-node`.
