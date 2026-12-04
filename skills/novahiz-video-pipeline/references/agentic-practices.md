# Pratiques agentiques vérifiées et traduites pour Novahiz

Sources consultées le 04/12/2026. Aucun code ni texte de ces dépôts n'est recopié : seules les leçons sont conservées.

## 1. Template reviewé puis rendu à l'échelle

Concevoir la template une fois, la faire approuver par un humain, puis générer les autres vidéos en injectant des champs mesurés. C'est le passage d'un « agent qui essaie » à un « système de production ». Source : https://shotstack.io/learn/agentic-video-editing-best-practices/

## 2. Couche de rendu déterministe

La génération doit être pure : mêmes données, même résultat. Pas d'horloge locale, pas d'URL supposée, pas de nom de champ deviné. Les animations sont indexées sur la durée mesurée. Source : https://shotstack.io/learn/agentic-video-editing-best-practices/

## 3. Texte d'abord, visuel à la demande

Garder la transcription comme surface de lecture permanente et ne demander une planche contact ou un extrait qu'à un point de décision précis. Éviter de saturer le contexte avec des images inutiles. Source : https://raw.githubusercontent.com/browser-use/video-use/main/README.md

## 4. L'EDL est la source de vérité du montage

Travailler sur un document d'édition structuré, pas sur des frames. Découper en silence, conserver la respiration, snapper les beats sur la timeline de sortie. Source : https://raw.githubusercontent.com/agamm/video-agent/main/.claude/skills/edl-edit/SKILL.md

## 5. Rythme conversationnel

Les coupes saccadées viennent d'un manque de chevauchements son/image (J-cut, L-cut) et d'une variation insuffisante des durées de plans. Valeurs repères et ordre des opérations dans `novahiz-video-editing/references/pacing-and-rhythm.md`. Source : https://raw.githubusercontent.com/agamm/video-agent/main/.claude/skills/cutting-rhythm/SKILL.md

## 6. Vérification en échelle, pas confiance au rendu

Un rendu réussi ne prouve pas le contenu. Procéder par paliers : validation hors ligne → ébauche → images aux moments requis → rendu final → retranscription → diff. Source : https://shotstack.io/learn/agentic-video-editing-best-practices/

## 7. Mesurer le texte réel

Timings mot à mot via `timestamp_granularities[]=word` (whisper-1 déprécié, arrêt annoncé 26/02/2027) ; diarisation via `diarized_json` ; mesure de durée avec `ffprobe -show_entries format=duration -of json`. Source : https://platform.openai.com/docs/guides/speech-to-text

## 8. Diff de script fiable

`difflib.SequenceMatcher` fournit `get_opcodes()`, `get_matching_blocks()` et `ratio()`. L'heuristique `autojunk` ignore les items > 1 % quand la seconde séquence dépasse 200 éléments : la désactiver pour un diff de script. Source : https://docs.python.org/3/library/difflib.html

## Traduction Novahiz

Ces huit leçons deviennent dans notre système : un contrat de template validé, un rendu déterministe, une couche texte permanente, une EDL validée, un rapport de rythme, une échelle de vérification, une retranscription obligatoire et un diff sans `autojunk`. Aucune ne dépend d'un service propriétaire.
