---
name: novahiz-angular
description: |
  Angular : signaux et composants autonomes, détection de changement maîtrisée,
  RxJS sans fuite d'abonnement, routes paresseuses, budgets de bundle, templates
  strictes, accessibilité CDK.
  Déclenché sur un composant, un service, une route, un formulaire réactif, un
  build qui grossit, ou une boucle de détection inattendue.
  Ne pas utiliser pour React, Next.js ou Svelte : chaque framework a sa skill.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-angular

## Lire la version avant de choisir une syntaxe

```bash
ng version
npx tsc --noEmit -p tsconfig.json
```

Angular change de modèle tous les deux ans. Faits vérifiés dans la documentation
officielle (novembre 2026, Angular 22) : les composants sont **autonomes par
défaut** et les signaux sont le primitif de réactivité documenté. En revanche la
doc n'affirme **pas** que les signaux sont la stratégie de détection par défaut :
ne pas l'écrire. Une syntaxe récente dans un projet ancien produit une erreur de
compilation, pas un avertissement — vérifier la mineure avant de proposer
`input()` / `output()` ou un composant sans `NgModule`.

## Composants et état

- Préférer l'état local et les signaux aux `BehaviorSubject` pour l'état d'écran :
  un signal se lit comme une valeur, un observable se souscrit.
- `computed()` pour une valeur dérivée, jamais un `effect()` qui réécrit un
  autre état : un effet qui synchronise deux sources crée des boucles.
- `changeDetection: OnPush` par défaut sur les composants de présentation, puis
  alimenter par signaux ou `async` pipe. Sans `OnPush`, chaque événement
  parcourt tout l'arbre.
- Un `input()` requis se déclare requis ; un `@Input()` optionnel mal typé est la
  première cause de `undefined` dans un template.

## RxJS : la fuite est le défaut par défaut

- `takeUntilDestroyed()` (contexte d'injection) ou `take(1)` sur un flux fini.
  Un `subscribe` nu dans `ngOnInit` survit à la destruction du composant.
- `switchMap` pour une requête déclenchée par une saisie, `concatMap` quand
  l'ordre compte, `exhaustMap` pour ignorer les doubles clics. `mergeMap` sans
  limite est un générateur de requêtes concurrentes.
- Les erreurs se traitent dans le flux (`catchError`) : une erreur non gérée
  tue l'abonnement pour de bon.
- `async` pipe gère l'abonnement et le désabonnement : c'est le choix par défaut
  dans un template.

## Routes et chargement

- Toute route secondaire se charge paresseusement (`loadComponent` /
  `loadChildren`). Un `import` statique de page dans le routeur annule le
  découpage du bundle.
- Un garde fonctionnel (`CanActivateFn`) plutôt qu'une classe, sur les versions
  récentes.
- `providers` au niveau route pour un service propre à une fonctionnalité.

## Formulaires

- Réactifs (`FormGroup`/`FormControl`) pour tout formulaire non trivial : les
  formulaires template deviennent illisibles dès la validation conditionnelle.
- Validateurs personnalisés en fonctions pures, testables sans composant.
- `updateOn: 'blur'` sur les champs coûteux ; une validation à chaque frappe sur
  un formulaire de 30 champs se sent.

## Build et budgets

```bash
ng build --configuration production
ng build --stats-json
```

- Les budgets d'`angular.json` sont un contrat : un dépassement doit casser la
  CI, pas produire une ligne dans un log.
- Vérifier le poids réel des dépendances avant d'en ajouter une :

```bash
npx source-map-explorer dist/**/*.js
```

## Accessibilité

- `cdkTrapFocus` pour les modales, `aria-live` pour les mises à jour asynchrones.
- Un bouton sans texte visible porte un `aria-label` ; une icône seule n'est pas
  un libellé.
- Tester au clavier reste la vérification la plus rapide.

## Preuve avant de dire « c'est fait »

```bash
ng build --configuration production
npx tsc --noEmit -p tsconfig.json
ng test --watch=false
```

## Quand ne pas utiliser cette skill

- React, Next.js, Svelte : leurs skills dédiées.
- Un back-end Node ou PHP : `novahiz-node`, `novahiz-php`.
