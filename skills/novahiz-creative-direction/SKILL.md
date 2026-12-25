---
name: novahiz-creative-direction
description: Doctrine Novahiz pour reproduire proprement le style d'une video de reference dans Novahiz Studio, en Three.js et HyperFrames. Chargez-la quand l'utilisateur fournit une video exemple, demande « la meme chose que » ou veut une coherence visuelle sur une serie de videos. Couvre l'analyse en six couches, l'extraction de 20 a 30 captures, la creation d'un skill de style proprietaire et les questions a poser quand le rendu final n'est pas specifie.
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# Novahiz Creative Direction — reproduire un style sans copier

Une reference video sert a **comprendre une grammaire**, pas a recopier des plans. Le resultat attendu est une direction reutilisable : un `VIDEO.md` factuel, 20 a 30 captures de travail, et un skill de style proprietaire qui maintient la coherence sur toute une serie.

## 1. Droits et source avant toute extraction

Confirmer avec l'utilisateur qu'il a le droit d'analyser la reference. Pour un lien public, `yt-dlp` reste un outil externe : verifier d'abord les metadonnees en mode simulation, puis ne telecharger que si l'usage est confirme. Aucun plan, aucune musique, aucune voix ni ressemblance de tiers ne se retrouvent dans la video produite.

## 2. Cadrage par questions pointues

Lancer `novahiz_studio_brief_start` et parcourir la production complete. Quand les specifications de rendu manquent ou sont vagues, utiliser les relances : convertir un adjectif en reference concrete ou en contre-exemple, demander un seul objectif, un seul spectateur, une seule phrase a retenir, un seul approbateur et la liste explicite des must-have / must-avoid. Ne jamais combler une ambiguite par une supposition silencieuse.

## 3. Extraction de 20 a 30 captures

Appeler `novahiz_studio_reference_frames { projectId, sourcePath, minFrames: 20, maxFrames: 30 }`. L'outil mesure la video avec ffprobe, repere les changements de plan, echantillonne entre 20 et 30 images reparties sur la duree et ecrit un `VIDEO.md` initial dans le dossier de reference du projet (hors arbre de composition, pour ne pas polluer la timeline).

Lire les captures extraites avant d'ecrire la moindre analyse. Une affirmation sur un plan sans chemin de capture ni horodatage est une invention. Les sous-titres natifs sont preferes a toute transcription externe ; si aucune piste de texte n'existe, le rapport le dit au lieu d'inventer des paroles.

## 4. Analyse en six couches

| Couche | Ce qui doit etre etabli |
|---|---|
| Eclairage | Direction, nature de la source, contraste, temperature, ombres, sources visibles dans le cadre |
| Camera | Cadre, hauteur, angle, mouvement, focale ressentie, plans fixes ou mouvement continu |
| Animation | Courbes d'entree et de sortie, cadence, synchronisation du texte et des compteurs avec la voix |
| Montage | Rythme des coupes, alignement sur le tempo, transitions, aretes et temps de maintien |
| Son | Voix, musique, effets, ducking, niveau, position des accents |
| Implementation technique | Prise de vue, generation, code (Three.js / HyperFrames / Remotion) ou mixte ; ce qui est reconstruisible en code, ce qui exige des assets et ce qui exige des droits |

Separer dans `VIDEO.md` ce qui est **observe** a l'ecran de ce qui est **infer**. Une estimation de BPM ou de focale est une inference, jamais un fait mesure, sauf outil de mesure a l'appui.

## 5. Choix du moteur

- Eclairage physique, matieres, profondeur, camera 3D continue -> Three.js avec couche de version verifiee (`novahiz_threejs_status`, `novahiz_threejs_sync`), puis composition HyperFrames.
- Typographie animee, cartes, diagrammes, moches de donnees, transitions cadencees -> HyperFrames seul.
- Interfaçage reel ou capture de site -> verifier d'abord dans le navigateur approuve (Edge / WebKit via le Playwright MCP), jamais Chromium.
- Melange -> une composition HyperFrames qui encadre des scenes Three.js, avec un seul `data-width` / `data-height` / `data-fps` / `data-duration` coherent.

## 6. Skill de style proprietaire

`novahiz_studio_style_save { projectId, styleName, ... }` cree un `SKILL.md` Novahiz original qui fixe : roles de couleurs, appariement typographique, grammaire de camera, regles de mouvement, regles sonores, elements obligatoires et interdits, et liste des captures de reference. Ce skill est charge avant chaque nouvelle video de la meme famille, ce qui assure la coherence sans recopier la reference.

Le skill de style passe le controle d'originalite `scripts/threejs-originality.mjs` : zero n-gramme de prose partage avec le corpus tiers audite.

## 7. Verification avant livraison

1. `novahiz_studio_preflight` avant `render_start`.
2. `novahiz_studio_verify_render` avec extraction de frames apres rendu, puis lecture visuelle des images.
3. Comparer au brief signe : une seule phrase a retenir, un seul objectif, un seul approbateur, et la liste des must-have respectee.

## Anti-patterns

- Ecrire une analyse de plans sans avoir lu les captures.
- Extraire moins de 20 ou plus de 30 captures pour une reference de plusieurs secondes.
- Recopier le script, les plans, la musique ou les personnages de la reference.
- Lancer un rendu de livraison avant l'approbation du brief et d'une version draft.
