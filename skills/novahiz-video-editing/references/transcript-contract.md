# Contrat de transcription agentique

La transcription est la couche de lecture permanente du montage. Le visuel est une couche à la demande.

## Ce que la couche texte doit contenir

- `start`, `end`, `texte`, `confiance`, `locuteur` par segment ;
- timings **mot à mot** si disponibles, sinon segments avec avertissement explicite ;
- événements audio : silence, musique, bruit, chevauchement de parole ;
- frontières VAD ou équivalent, pour chercher les coupes dans les silences.

## Coupes et bords

La gigue des timings de mots est de l'ordre de ±0,3 à 0,7 s. Une coupe posée sur le mot lui-même tombe donc fréquemment dans une syllabe. Règle : **chercher le bord de silence le plus proche, puis vérifier qu'il ne supprime pas la respiration**. La phrase « on coupe sur les mots » décrit l'intention sémantique ; l'exécution se fait sur l'énergie audio.

## Limites documentées à ne pas masquer

- WhisperX : les mots contenant des caractères absents du dictionnaire d'alignement (ex. « 2014. », « £13.60 ») ne reçoivent pas de timing. URL : https://raw.githubusercontent.com/m-bain/whisperX/main/README.md
- WhisperX : chevauchement de paroles mal géré, diarisation imparfaite. Même URL.
- OpenAI : `timestamp_granularities[]=word` avec `response_format=verbose_json` donne des timings mot à mot ; `diarized_json` donne les locuteurs ; `chunking_strategy` pour les fichiers > 30 s. `whisper-1` est déprécié, arrêt annoncé le 26/02/2027. URL : https://platform.openai.com/docs/guides/speech-to-text
- OpenAI recommande de mesurer le fichier exporté avec `ffprobe -show_entries format=duration -of json`. Même URL.

## Diff final vs script voulu

Après rendu, retranscrire puis comparer au script avec `scripts/transcript-diff.mjs`. Le diff distingue `equal`, `replace`, `delete`, `insert` et calcule un ratio. L'heuristique d'items « populaires » (équivalent d'`autojunk=False` dans `difflib`) est désactivée pour un diff fiable sur les scripts longs. URL de la référence : https://docs.python.org/3/library/difflib.html

Un mot supprimé ou remplacé par la coupe est un défaut ; un mot ajouté par le locuteur peut être uneAmélioration ou une dérive : le signaler, ne pas le corriger silencieusement.

## Règle de budget contextuel

Ne charger que le texte par défaut. Demander une planche contact, une forme d'onde ou un extrait uniquement au point de décision qui l'exige, puis le charger partiellement. C'est ce qui permet de traiter des vidéos longues sans saturer le contexte.
