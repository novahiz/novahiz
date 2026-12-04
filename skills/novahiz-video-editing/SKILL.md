---
name: novahiz-video-editing
description: Edits talking-head footage into a verified short or vertical video using a local-first workflow: preflight, transcript, edit decision list, beat design, stills review, render and QC. Use when the user asks to cut, subtitle, reframe, translate, assemble or render a short video, or when an edit decision list must be validated before rendering. Produces an EDL and a QC report, not an unverified export.
license: Apache-2.0
compatibility: opencode
metadata:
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

## Workflow

1. **Mesure** : durée exacte, fps, résolution, piste audio, présence de parole. Écrire `source.json`.
2. **Transcription** : segments avec `start`, `end`, `texte`, confiance. Les segments de faible confiance sont marqués, pas corrigés aveuglément.
3. **EDL** : liste ordonnée de beats `{ start, end, action, reason }` couvrant la durée cible sans chevauchement. Schéma dans `references/edl-schema.md`.
4. **Validation** : `scripts/edl-check.mjs <edl.json> --duration <secondes>` doit renvoyer 0 avant tout rendu.
5. **Design visuel** : un look par défaut, puis uniquement les modifications demandées. Décider des plans de coupe à partir du script, pas d'une recherche d'images au hasard.
6. **Revue par images** : générer une planche contact, la lire, corriger l'EDL, revérifier. Au moins une revue explicite avant rendu.
7. **Rendu** : exporter avec les réglages mesurés à l'étape 1. Ne pas écraser un fichier existant sans `--force`.
8. **QC** : durée, présence audio, sous-titres synchronisés, pas de noir superflu, niveau audio dans la plage cible. Rapport `qc-report.json`.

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

Références : `references/edl-schema.md`, `references/beat-design.md`, `references/qc-checklist.md`.
Script : `scripts/edl-check.mjs` (`--help` intégré).
