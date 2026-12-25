---
name: novahiz-threejs
description: Doctrine Novahiz pour tout travail Three.js, WebGL, WebGPU, React Three Fiber, glTF, GLSL, TSL ou WebXR. Chargez-la avant de lire ou d'écrire du code 3D : elle fixe la version réelle de three à utiliser, les principes stables indépendants de la version, et la procédure pour générer ou rafraîchir la couche de version vérifiée. Déclenchée sur la catégorie threejs et les fichiers .glsl, .gltf, .glb, .usdz, .hdr.
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# Novahiz Three.js — doctrine versionnée

Le code 3D ne se écrit pas depuis la mémoire d'un modèle. Entre deux versions majeures de `three`, des chargeurs sont renommés, des passes sont supprimées et des modules entiers changent de chemin. Un exemple plausible qui ne s'exécute pas coûte plus cher qu'une lecture de documentation.

Ce skill tient en deux parties : un **noyau stable** écrit par Novahiz, valable quel que soit le numéro de version, et une **couche de version** générée à la demande pour le `three@X.Y.Z` réellement installé dans le projet.

## 1. Établir le fait de version avant toute proposition

1. Lire `package.json` et le lockfile du projet pour obtenir la version exacte de `three` (et de `@react-three/fiber`, `drei`, `@gltf-transform/cli`, `@dimforge/rapier3d-compat` si présents).
2. Appeler `novahiz_threejs_status` pour savoir si la couche de version de cette version existe déjà et si elle a été vérifiée.
3. Si elle est absente, périmée ou liée à une autre version, appeler `novahiz_threejs_sync`. La génération part de la documentation officielle de la version cible et du paquet installé ; elle échoue fermé dès qu'un symbole ou un import cité n'existe pas dans ce paquet.
4. Ne jamais inventer un nom de classe, de module ou d'option. Si le projet n'a pas encore de version installée, annoncer l'incertitude et demander laquelle cibler.

Les deux outils vivent dans le serveur `novahiz-core`. Un utilisateur peut aussi les demander en langage naturel : « mets à jour mes skills Three.js » déclenche `novahiz_threejs_sync`, ou `novahiz threejs sync` dans un terminal.

Deux skills noyau complètent ce routeur sur des sujets indépendants de la version : `novahiz-threejs-performance` (mesure et optimisation) et `novahiz-threejs-lifecycle` (ressources GPU, DOM et audio).

## 2. Noyau stable

Ces principes ne dépendent pas du numéro de version. Ils s'appliquent sous `WebGLRenderer` comme sous `WebGPURenderer`.

**Boucle et temps.** Confier la boucle au renderer plutôt que d'empiler des appels `requestAnimationFrame` : la gestion du contexte WebXR et la synchronisation des framebuffers dépendent de ce point d'entrée. Bornier le delta entre deux frames pour qu'un onglet laissé en arrière-plan ne provoque pas un saut de simulation à son retour.

**Cycle de vie GPU.** Le retrait d'un objet de la scène ne libère rien. Géométries, matériaux, textures et cibles de rendu partagées doivent être libérés explicitement quand plus aucun objet ne les référence, et les écouteurs ou éléments DOM associés retirés en même temps. Un objet qui disparaît de l'écran en gardant ses buffers est une fuite, invisible jusqu'à ce que la session ralentisse.

**Couleur et affichage.** Une texture qui porte une couleur et une texture qui porte une donnée (normale, rugosité, masque) n'ont pas le même espace : les traiter à l'identique fausse l'éclairage. Définir une seule politique de tone mapping et d'exposition pour toute la scène, au niveau du renderer ou de la pipeline, plutôt que de la compenser matériau par matériau.

**Mesurer avant d'optimiser.** Recueillir le nombre de draw calls, l'usage mémoire GPU et le temps par frame avant de modifier la scène. Réduire les appels de dessin par fusion, instanciation ou lots, et réduire le remplissage (résolution, ombres, passes plein écran) avant d'ajouter du matériel ou du code spéculatif.

**Interaction.** Limiter le raycasting à une liste d'objets sélectionnables au lieu de parcourir toute la scène. Pour isoler un objet sur une couche, activer la couche sans remplacer le masque existant, sinon la caméra par défaut cesse de le voir.

**Physique.** Avancer le monde à pas fixe avec un accumulateur, puis interpoler le rendu. Un pas variable rend les collisions dépendantes de la fréquence d'images. Appliquer les transformations depuis le corps rigide vers le maillage, jamais l'inverse, et réveiller un corps endormi avant de lui appliquer une impulsion.

**Mutations à chaud.** Une texture ou un matériau déjà rendu ne répercute pas certaines modifications sans invalidation explicite. Un overlay HTML attaché à un objet 3D doit être retiré du document quand l'objet l'est, et sa visibilité pilotée par l'objet plutôt que par un style CSS que le renderer réécrit.

**Audio.** Le démarrage sonore dépend d'un geste utilisateur. Un effet joué deux fois sur le même nœud ne se superpose pas : utiliser un pool de lecteurs. Arrêter le moteur audio quand l'objet auquel il est attaché disparaît.

## 3. Couche de version

La couche générée par `novahiz_threejs_sync` est la seule autorité pour les noms d'API, les chemins d'import, les signatures et les options de la version cible. Elle est insertionnée entre les marqueurs `NOVAHIZ:THREEJS:VERSION:BEGIN` et `NOVAHIZ:THREEJS:VERSION:END` de ce fichier, avec la version et la date de vérification.

<!-- NOVAHIZ:THREEJS:VERSION:BEGIN -->
Couche de version non générée. Appelez `novahiz_threejs_sync` depuis le projet cible pour l'établir à partir de la documentation officielle et du paquet installé, puis vérifiez le résultat avant d'écrire du code 3D spécifique à une version.
<!-- NOVAHIZ:THREEJS:VERSION:END -->

## 4. Vérification avant de livrer

1. Confirmer que chaque import et chaque symbole utilisé appartient à la version déclarée par le projet.
2. Parser chaque bloc JavaScript comme module ES et exécuter le rendu dans un navigateur réel quand le projet en dispose.
3. Vérifier le nettoyage : retirer un objet, puis confirmer que ses ressources et ses overlays DOM ont disparu.
4. Mesurer une frame après le changement, pas seulement avant, et citer les deux mesures.

## Anti-patterns

- Écrire un exemple « connu pour marcher » sans avoir vérifié la version installée.
- Copier un chemin `three/examples/jsm/...` sans vérifier le chemin d'import de la version cible.
- Remplacer le masque de couches d'un objet au lieu d'y activer une couche.
- Dupliquer des maillages pour obtenir beaucoup d'instances au lieu d'utiliser l'instanciation.
- Livrer une couche de version dont le vérificateur a échoué : un rapport d'échec est une information, pas un détail à contourner.
