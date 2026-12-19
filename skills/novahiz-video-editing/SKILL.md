---
name: novahiz-video-editing
description: Edits talking-head footage into a verified short or vertical video using a local-first workflow: preflight, transcript, edit decision list, beat design, stills review, render and QC. Use when the user asks to cut, subtitle, reframe, translate, assemble or render a short video, or when an edit decision list must be validated before rendering. Produces an EDL and a QC report, not an unverified export.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: 1.0.0
---

# Novahiz Video Editing — montage vérifiable

Cette skill transforme une prise de parole en vidéo courte selon un contrat d'édition explicite. Elle ne promet pas un rendu artistique : elle garantit que chaque coupe est documentée, que les plans sont dans l'ordre, et que le fichier exporté est contrôlé.

Réécrite pour Novahiz à partir de patterns observés dans un dépôt public de skills de montage. Aucun script, icône ou texte de ce dépôt n'est recopié.

## Déclencheurs

- « monte ce short », « coupe cette vidéo », « recadre en 9:16 »
- « ajoute des sous-titres », « ajoute des plans de coupe », « traduis ce short »
- « vérifie mon EDL », « rends la vidéo »

## Prérequis vérifiables

Avant toute édition, vérifier et annoncer :

| Outil | Rôle | Si absent |
|---|---|---|
| `ffmpeg`, `ffprobe` | mesure, rendu | arrêter et donner la commande d'installation |
| moteur de transcription | mots + timestamps | proposer une transcription manuelle horodatée |
| Éditeur ou moteur de composition | assemblage | produire l'EDL seulement, sans rendu |

Ne jamais simuler une durée, un niveau audio ou un sous-titre : si la mesure n'a pas été faite, l'écrire dans `NOT VERIFIED`.

## Lecture en couches — jamais de vidéo diffusée en vrac dans le contexte

La transcription est la surface de lecture permanente : un fichier texte compact avec timings mot à mot, locuteur et événements audio. La vue visuelle (planche contact, forme d'onde, étiquettes de mots) est **generée à la demande**, uniquement aux points de décision : hésitation ambiguë, comparaison de prises, contrôle d'un point de coupe. Ne jamais déverser des milliers d'images dans le contexte : le coût est disproportionné et la décision s'en trouve moins fiable. Voir `references/transcript-contract.md`.

## Workflow

1. **Mesure** : durée exacte, fps, résolution, piste audio, présence de parole. Écrire `source.json`.
2. **Transcription** : segments avec `start`, `end`, `texte`, confiance. Les segments de faible confiance sont marqués, pas corrigés aveuglément.
3. **EDL** : liste ordonnée de beats `{ start, end, action, reason }` couvrant la durée cible sans chevauchement. Schéma dans `references/edl-schema.md`.
4. **Validation** : `scripts/edl-check.mjs <edl.json> --duration <secondes>` doit renvoyer 0 avant tout rendu.
5. **Design visuel** : un look par défaut, puis uniquement les modifications demandées. Décider des plans de coupe à partir du script, pas d'une recherche d'images au hasard.
6. **Revue par images** : générer une planche contact, la lire, corriger l'EDL, revérifier. Au moins une revue explicite avant rendu.
7. **Rendu** : exporter avec les réglages mesurés à l'étape 1. Ne pas écraser un fichier existant sans `--force`.
8. **QC** : durée, présence audio, sous-titres synchronisés, pas de noir superflu, niveau audio dans la plage cible. Rapport `qc-report.json`.

## Coupes et rythme

- Les timings de mots ont une gigue de l'ordre de ±0,3 à 0,7 s : **le bord de silence est la vérité**, le mot est l'intention. Chercher la coupure dans le silence, jamais au milieu d'une syllabe.
- Conserver la respiration avant une phrase. La supprimer donne une voix essoufflée.
- Découper d'abord les mots de remplissage, puis resserrer les silences, puis poser les structures et les chevauchements audio/vidéo. Ordre : filler → tighten → split edits → beats → reste.
- Un split edit (J-cut quand le son suivant arrive avant l'image, L-cut quand le son courant continue sur l'image suivante) est le principal levier contre un montage saccadé. Valeurs repères : 0,2–0,5 s en dialogue, 0,5–1,0 s en plan de coupe documentaire, jusqu'à 2 s sous une narration. En dessous de 0,15 s, l'effet est inaudible. Jamais de split edit sur le premier plan ni sur une rupture voulue.
- Varier les durées de plans : une variation inférieure à 15 % sonne mécanique. Accélérer vers le climax, puis tenir le dernier plan au moins aussi longtemps que la moyenne.
- Le « beat snap » s'applique sur la **timeline de sortie** (temps cumulé), pas sur les timestamps source. Détail complet : `references/pacing-and-rhythm.md`.

## Profils de diffusion et loudness

Les cibles numériques ne sont pas toutes officielles : les distinguer explicitement dans tout rapport.

| Usage | Citable | Cible |
|---|---|---|
| EBU R128 broadcast | officiel | −23 LUFS intégré, true peak ≤ −1 dBTP |
| Apple Podcasts | officiel | −16 LKFS ±1 dB stéréo, −19 mono, pic −1 dBFS |
| Spotify | officiel | −14 LUFS intégré, < −1 dBTP ; gain positif **et** négatif |
| YouTube / Shorts | sources secondaires | ≈ −14 LUFS, < −1 dBTP ; normalisation à la baisse seulement (à présenter comme hypothèse) |
| TikTok / Reels | aucune cible officielle publiée | profil commun −14 LUFS / −1 dBTP proposé comme compromis |

Sous-titres verticaux : zone sûre centrale 90 %, **25 caractères par ligne** dans cette zone (BBC), attache sur l'attaque de parole, retard minimal, pas de chevauchement d'un changement de plan. Meta recommande de laisser les 40 % inférieurs libres quand des mentions légales sont présentes. Détails et URL : `references/platform-and-qc.md`.

## Échelle de vérification — ne pas faire confiance à « rendu réussi »

1. Valider l'EDL hors ligne (`edl-check`) : gratuit, aucune API.
2. Lire un rapport de rythme et une planche contact avant le rendu.
3. Rendre une ébauche basse définition pour soi, jamais montrée à l'utilisateur.
4. Vérifier des images affichées aux moments où chaque élément requis doit être visible.
5. Rendre le fichier final, puis **le retranscrire** et comparer au script voulu (`transcript-diff`) : c'est le contrôle qui révèle un mot coupé ou répété qu'un contrôle d'images manque.
6. QC final avec mesures ffprobe/ffmpeg et rapport `qc-report.json`.

Un `done` de rendu signifie que le moteur a terminé, pas que le contenu est conforme. Ne jamais livrer avant l'étape 6.

## Règles strictes

- Aucune coupe sans `reason` dans l'EDL.
- Aucun plan de coupe dont la source n'a pas été vérifiée.
- Aucune musique ou image dont la licence n'est pas connue.
- Aucun appel à un service payant sans confirmation explicite de l'utilisateur.
- Aucun rendu si `edl-check` renvoie un code non nul.
- Un export est daté et nommé ; il n'écrase pas silencieusement le précédent.

## Formats de sortie

- `source.json` : mesure de la source.
- `edl.json` : décisions de montage.
- `handoff-report.json` : contrôle des fichiers si la source vient du pipeline.
- `qc-report.json` : `{ ok, checks: [{name, observed, expected, pass}], NOT_VERIFIED: [] }`.

## Intégration

En amont : `novahiz-video-pipeline` fournit `handoff-report.json`. En aval : la publication utilise les métadonnées et le fichier QC. Cette skill n'invente ni sujet ni script.

Références : `references/edl-schema.md`, `references/beat-design.md`, `references/qc-checklist.md`, `references/transcript-contract.md`, `references/pacing-and-rhythm.md`, `references/platform-and-qc.md`.
Scripts : `scripts/edl-check.mjs` (validation + rythme), `scripts/transcript-diff.mjs` (script voulu vs parole réelle). Tous deux ont `--help` intégré.
