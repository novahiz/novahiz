# Rythme, splits et variation des plans

## Ordre des opérations

1. Retirer les mots de remplissage et les reprises.
2. Resserrer les silences **en conservant la respiration**.
3. Poser les structures : accroche, contexte, démonstration, conclusion.
4. Poser les split edits et les plans de coupe.
5. Snapper les beats sur la timeline de sortie.
6. Vérifier le rapport de rythme.

Traiter les étapes dans cet ordre évite de « corriger » une coupe déjà faite.

## Split edits

Un split edit décale le son par rapport à l'image :

- **J-cut** : le son du plan suivant arrive avant son image (`audioLead > 0`) ;
- **L-cut** : le son du plan courant se prolonge sur l'image suivante (`audioLead < 0`).

Repères issus de bonnes pratiques de montage conversationnel : 0,2–0,5 s sur un dialogue, 0,5–1,0 s sur un plan de coupe, jusqu'à 2 s sous une narration. En dessous de 0,15 s, l'effet est inaudible. Ne jamais poser de split edit sur le premier plan ni sur une rupture voulue. Exiger une réserve de source (`sourceHeadroom`) au moins égale au décalage : sinon le montage invente du son qui n'existe pas.

## Variation des durées

Un montage où tous les plans font la même durée paraît mécanique. Contrôler :

- coefficient de variation des durées ≥ 15 % ;
- dernier plan ≥ durée moyenne des plans ;
- accélération progressive vers le climax puis respiration finale.

`edl-check` calcule ces valeurs et les met dans `pacing.warnings` sans bloquer : ce sont des signaux éditoriaux, pas des violations de contrat.

## Beat snap sur la timeline de sortie

Les timestamps de l'EDL sont des temps **source**. Après suppression de segments, la timeline de sortie est plus courte. Les beats qui marquent une structure (fin de hook, début de démonstration) doivent être repositionnés sur les temps cumulés de sortie. Ne pas réutiliser un timestamp source comme s'il était un temps de sortie : c'est la cause la plus fréquente de sous-titres décalés après une coupe.

## Référence web

Pratiques de montage conversationnel et split edits : https://shotstack.io/learn/agentic-video-editing-best-practices/ (consulté le 04/12/2026). Les valeurs chiffrées sont des repères, pas des spécifications de plateforme.
