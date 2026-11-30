# Audit des skills — 2026-11-30

Objectif : détecter les doublons réels avant qu'ils ne polluent le routage.

## Méthode

Deux racines scannées, une par une, sans exception :

- registre : `~/.config/novahiz/skills` → **117** skills
- runtime : `~/.config/opencode/skills` → **74** skills
- index construit par `novahiz sync` : **119** entrées

Mesures : nom de frontmatter, description tokenisée, empreinte SHA-256 de chaque
`SKILL.md`, similarité de Jaccard sur les descriptions, intersection des
mots-clés entre catégories, et règles exigeant le même ensemble de skills.

## Verdict

| Contrôle | Résultat |
|---|---|
| Noms de frontmatter en double | **0** |
| Doublons dans l'index de sync | **0** (119 entrées uniques) |
| Copies registre/runtime divergentes | **0** (aucune empreinte différente) |
| Règles exigeant exactement le même ensemble | **0** |
| Skills sans `name` | **0** |
| Paires de descriptions quasi identiques | **1** |
| Collisions de mots-clés entre catégories | **11** |
| Skills présentes au runtime seulement | **2** |

## Constats

### 1. Alias assumé — `memory` et `novahiz-memory` (aucune action)

Deux skills distinctes : `name: memory` et `name: novahiz-memory`. La première se
déclare explicitement comme alias de la seconde. Similarité de description 0,31,
ce qui est normal pour un alias. Ce n'est pas un doublon, c'est un raccourci
documenté.

### 2. `test-skill` — résidu de test au runtime (à retirer)

Présente dans `~/.config/opencode/skills/test-skill/`, absente du registre,
description « Un skill de test pour valider le système. ». C'est un artefact de
validation, pas une capacité. Elle est chargée à chaque session sans rien
apporter.

### 3. `lea-cj-product-research` — asymétrie registre/runtime (à trancher)

Présente au runtime avec `references/` et `evals.json`, absente du registre. Soit
elle a été créée directement dans le runtime et le registre est incomplet, soit
elle a été retirée du registre sans nettoyer le runtime. Dans les deux cas, une
installation neuve ne la recevra pas.

### 4. Onze collisions de mots-clés, une seule nuisible — corrigée

Les collisions entre `code` et les catégories technologiques sont voulues : le
poids décide. Une seule produisait un mauvais routage :

```
avant :  "ajoute un composant react pour le dashboard"
         primary=design-ui, enforcedSkills=[design-token-pipeline, novahiz-wireframe,
         novahiz-implement, impeccable, novahiz-converge]
```

Une tâche de code exigeait donc une maquette et une passe de design. Cause : le
mot générique « composant » pesait plus lourd que le nom du framework.

Correction appliquée : les noms de framework passent à un poids de 4 (`react`,
`jsx`, `tsx`, `angular`, `ng build`, `ng test`, `svelte`, `sveltekit`, `next.js`,
`nextjs`).

```
après :  "ajoute un composant react pour le dashboard"        -> primary=react
         "corrige le composant angular du tableau de bord"    -> primary=angular
```

### 5. Routage perfectible, non bloquant

```
"corrige les tests pytest qui echouent" -> primary=test, enforcedSkills=[]
```

`pytest` est bien un mot-clé de la catégorie `python`, mais `test` gagne et
n'impose aucune skill. Conséquence : aucune skill erronée n'est exigée, mais
`novahiz-python` n'est pas chargée sur un prompt Python. À traiter en montant le
poids de `pytest`, si le besoin se confirme.

## Résolutions appliquées (2026-11-30)

### `test-skill` — supprimée

Stub de 120 octets, présent au runtime seulement. Supprimée ; OpenCode a confirmé
la disparition de l'identifiant. Aucune référence dans le catalogue ni dans les
règles.

### `lea-cj-product-research` — conservée locale, décision documentée

Elle n'est **pas** un oubli de registre, et l'ajouter au registre aurait été une
faute. Son `SKILL.md` fait 29 Ko et nomme une boutique cliente (ESTAW Group), deux
fournisseurs (Yiwu Renfan, Guangzhou Manjiang) et une stratégie de marge avec des
seuils de prix par marché. `package.json > files` publie `skills/` en entier : la
mettre au registre l'aurait livrée à tous les utilisateurs du paquet npm.

Décision : elle reste dans le runtime OpenCode, avec un fichier `LOCAL-ONLY.md`
qui explique pourquoi. Un audit futur qui la retrouve « au runtime seulement » ne
verra pas un défaut mais cette décision.

### Routage `pytest` — corrigé et vérifié

```
avant : "corrige les tests pytest qui echouent"  -> primary=test, enforcedSkills=[]
après : "corrige les tests pytest qui echouent"  -> primary=python

gate("tests/test_money.py", même prompt, loaded: [])
  -> allow=false, roadmap=python-delivery, rules=[R25-python], missing=[novahiz-python]
gate(..., loaded: ["novahiz-python"]) -> allow=true
```

Le `enforcedSkills: []` affiché par `classify` était un artefact de lecture : la
sortie contient plusieurs tableaux et le premier est vide. Le gate, lui, impose
bien `novahiz-python`.

Non-régression vérifiée :

```
"ecris des tests unitaires pour le module de facturation" -> primary=code
"ajoute des tests end-to-end sur le panier"               -> primary=test
```

`sync` : 118 skills (117 + 1 retrait), 0 erreur.

## Ce que cet audit ne prouve pas

- Il compare des textes, pas des comportements : deux skills peuvent se
  chevaucher fonctionnellement sans partager un seul mot-clé.
- Les 46 skills présentes au registre seulement ne sont pas des oublis : plusieurs
  viennent de packs installés ailleurs que dans le dossier runtime d'OpenCode.
  L'audit ne prouve pas qu'elles sont chargées.
- La similarité de Jaccard sur des descriptions courtes est grossière : un score
  bas n'exclut pas un doublon de contenu.
