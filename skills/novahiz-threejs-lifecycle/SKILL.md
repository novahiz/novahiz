---
name: novahiz-threejs-lifecycle
description: Doctrine Novahiz pour le cycle de vie des ressources dans une scène Three.js, WebGL ou WebGPU : chargement annulable, libération de la mémoire GPU, retrait des overlays DOM et arrêt de l'audio. Chargez-la quand un objet disparaît, qu'une scène est remontée ou que la mémoire augmente à chaque navigation. Indépendante de la version de three.
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# Novahiz Three.js — cycle de vie et ressources

Retirer un objet de la scène le rend invisible, pas gratuit. Tant que ses géométries, matériaux, textures, cibles de rendu, écouteurs ou éléments HTML restent référencés, la mémoire et les boucles associées continuent d'exister. Une application qui change de vue plusieurs fois le ressent d'abord comme un ralentissement progressif, puis comme une panne de contexte.

## Inventaire d'un retrait

Pour chaque objet retiré, parcourir les dépendances et libérer ce qui n'est plus partagé :

- géométries et attributs de sommets ;
- matériaux et textures qui leur sont propres, y compris les cartes d'environnement et de normales ;
- cibles de rendu temporaires et tampons de profondeur ;
- overlay HTML ou balises de légende attachées à l'objet, retirées du document ;
- écouteurs d'événements, abonnements et boucles audio associés ;
- références conservées dans les caches applicatifs ou les tableaux d'animation.

Une ressource partagée entre plusieurs objets n'est libérée qu'au retrait du dernier utilisateur. Tenir un compte de références explicite quand le partage est fréquent, plutôt que de libérer au retrait du premier objet venu.

## Chargement et annulation

Un chargement lancé puis abandonné ne doit pas apparaître plus tard dans la scène. Attacher les chargements à un gestionnaire capable d'annuler les requêtes en cours et de libérer les données déjà reçues. Définir un délai maximal et une action de repli : une ressource absente doit laisser un état lisible, pas un écran vide sans diagnostic.

Sur un changement rapide de vue, vérifier que la réponse tardive d'un ancien chargement ne réinjecte pas un objet dans la nouvelle scène : comparer un identifiant de génération avant d'attacher quoi que ce soit.

## Visibilité et overlay

Le rendu réécrit certaines propriétés CSS à chaque frame. Piloter l'affichage d'un label depuis l'objet 3D ou la structure de la scène, pas en modifiant directement le style que le moteur contrôle. Masquer un objet derrière un autre relève d'un test d'occlusion ou d'un marquage de visibilité, pas d'un empilement de styles.

## Audio

Un son attaché à un objet continue souvent après sa disparition : arrêter la lecture et libérer la source en même temps que le maillage. Les effets qui se chevauchent utilisent un pool de lecteurs, un seul nœud ne pouvant jouer deux fois simultanément. Le démarrage de l'audio reste soumis à une interaction utilisateur explicite.

## Règles de preuve

- Après une séquence charge / décharge répétée plusieurs fois, confirmer que le nombre de ressources vivantes revient à son niveau initial, et citer les deux mesures.
- Vérifier qu'aucun élément DOM de légende ne subsiste dans le document après retrait de la scène.
- Vérifier qu'aucune requête ni boucle audio ne reste active après annulation.

## Anti-patterns

- Appeler le retrait de l'objet sans libérer ses ressources propres.
- Libérer une texture partagée encore utilisée par une autre vue.
- Confondre masquage CSS et suppression réelle de l'overlay.
- Laisser une promesse de chargement attacher son résultat après un changement de scène.
