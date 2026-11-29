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

## Ce que cet audit ne prouve pas

- Il compare des textes, pas des comportements : deux skills peuvent se
  chevaucher fonctionnellement sans partager un seul mot-clé.
- Les 46 skills présentes au registre seulement ne sont pas des oublis : plusieurs
  viennent de packs installés ailleurs que dans le dossier runtime d'OpenCode.
  L'audit ne prouve pas qu'elles sont chargées.
- La similarité de Jaccard sur des descriptions courtes est grossière : un score
  bas n'exclut pas un doublon de contenu.
