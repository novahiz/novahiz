---
name: novahiz-threejs-performance
description: Doctrine Novahiz pour mesurer et améliorer la fluidité d'une scène Three.js, WebGL ou WebGPU. Chargez-la avant d'optimiser des draw calls, de la mémoire GPU, du remplissage, des ombres ou des temps de compilation de shaders. Indépendante de la version de three : les noms d'API spécifiques relèvent de novahiz-threejs.
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# Novahiz Three.js — performance mesurée

Une scène lente ne se corrige pas à l'intuition. Avant toute modification, établir une mesure reproductible sur le matériel réel : nombre d'appels de dessin par frame, mémoire GPU occupée, temps CPU de la boucle, temps GPU et nombre de recompilations de shaders. Sans ces deux points avant/après, une optimisation n'est pas prouvée.

## Ordre d'intervention

**1. Réduire le nombre d'appels de dessin.** Un objet répété des centaines de fois ne doit pas devenir des centaines de maillages. Regrouper les géometries statiques qui partagent un matériau, instancier les objets identiques, et découper en lots les collections trop grandes pour un seul tampon. La réduction du nombre d'appels prime sur le micro-optimisation du JavaScript de la boucle.

**2. Réduire le remplissage.** Le coût d'un fragment est multiplié par la résolution et par le nombre de couches superposées. Agir sur le facteur de résolution, la taille des cartes d'ombres, le nombre de passes plein écran et le surdessin des effets avant de toucher à la géométrie. Une scène qui sature le remplissage ne s'accélère pas en fusionnant des maillages.

**3. Contrôler la mémoire GPU.** Chaque texture compressée ou non, chaque cible de rendu et chaque géométrie occupe de la mémoire qui ne revient pas automatiquement. Vérifier la libération effective après suppression ou changement de niveau, et mesurer la mémoire après plusieurs cycles charge/décharge plutôt qu'une seule fois.

**4. Découper le travail de la boucle.** Sortir de la boucle de rendu tout ce qui ne change pas par frame : recalcul de matrices statiques, allocations d'objets temporaires, requêtes réseau, décodage de fichiers. Fixer une limite au delta entre deux frames pour absorber les pauses de l'onglet ou du système.

**5. Prévenir les à-coups de compilation.** Les shaders compilés à la première apparition d'un objet produisent une pause visible. Préparer les variantes de matériaux utilisés en amont et mesurer le temps de la première frame distinctement des suivantes.

**6. Restreindre le picking.** Tester les intersections contre une liste courte d'objets sélectionnables et filtrer par masque de couches, jamais contre l'arbre complet à chaque mouvement de pointeur.

## Règles de preuve

- Citer les valeurs mesurées avant et après, avec la résolution et le contexte (onglet actif, nombre d'objets, rendu logiciel ou matériel).
- Une baisse du temps CPU qui laisse le temps GPU identique n'est pas une accélération de la scène.
- Toute optimisation qui modifie le rendu doit être comparée visuellement dans les mêmes conditions d'éclairage et de caméra.
- Ne pas ajouter de niveau de détail ou de mise en cache spéculatif sans mesure qui le justifie.

## Anti-patterns

- Dupliquer un maillage pour obtenir beaucoup d'instances.
- Optimiser la géométrie alors que le goulot est le remplissage de l'écran.
- Mesurer une seule frame après le chargement, avant que les shaders soient compilés.
- Supprimer des ombres ou des effets sans le dire, pour faire baisser un compteur.
