# Profils de diffusion et contrôle qualité — sources

Tout chiffre est accompagné de son origine. Un chiffre issu d'une source secondaire n'est jamais présenté comme une spécification officielle.

## Loudness

| Source | Statut | Valeur | URL |
|---|---|---|---|
| Spotify for Artists | officiel | −14 dB LUFS intégré ; gain positif **et** négatif ; 1 dB de headroom ; true peak < −1 dBTP, < −2 dBTP si le master est plus fort que −14 | https://artists.spotify.com/help/article/loudness-normalization |
| Apple Podcasts | officiel | −16 LKFS ±1 dB stéréo, −19 LKFS ±1 dB mono, pic −1 dBFS, AAC 128 kbps 44,1 kHz 16-bit | https://podcasters.apple.com/support/893-audio-requirements |
| EBU R128 (2014) | officiel | −23 LUFS intégré, true peak ≤ −1 dBTP stéréo, ITU-R BS.1770-2/3 | https://tech.ebu.ch/docs/r/r128-2014.pdf |
| YouTube | secondaire | ≈ −14 LUFS, < −1 dBTP, normalisation à la baisse seulement | https://www.loudmeter.net/youtube-loudness |
| YouTube | secondaire | −14 LUFS, < −1 dBTP, « turns loud videos down, doesn't turn quieter ones up » | https://www.storycut.com/blog/best-lufs-for-tiktok-youtube-shorts |
| TikTok / Instagram | aucune cible officielle trouvée | compromis proposé −14 LUFS / < −1 dBTP | https://www.storycut.com/blog/best-lufs-for-tiktok-youtube-shorts |

La divergence Spotify (up + down) contre YouTube (down only, source secondaire) doit être explicitée dans chaque rapport qui parle de loudness.

## Sous-titres et zone sûre

- BBC Subtitle Guidelines : zone sûre centrale 90 % en largeur et hauteur ; 25 caractères dans une région de largeur 90 % pour une vidéo 9:16 ; « prefer verbatim », ne pas simplifier, conserver les premiers et derniers mots, attacher sur l'attaque de parole, retard minimal, éviter de chevaucher un changement de plan. URL : https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles
- Meta Reels/Stories : 9:16, 1080×1920 recommandé, message clé dans les 3 premières secondes ; laisser les 40 % inférieurs libres si des mentions légales sont présentes ; « design for sound-off », sous-titrer tout dialogue. URLs : https://www.facebook.com/business/help/188534925073536 et https://www.facebook.com/business/help/980593475366490
- TikTok TopView (publicité, specs officielles, oct. 2026) : 9:16, ≥ 540×960, 5–60 s (recommandation 9–15 s), ≤ 500 Mo, bitrate ≥ 2 500 kbps ; deux zones sûres, celle du flux in-feed étant plus restrictive ; audio non silencieux, pas de bruit dur ni de blanc pur dans les 3 premières secondes. URL : https://ads.tiktok.com/help/article/tiktok-reservation-topview?lang=en-GB
- YouTube Shorts : vidéos carrées ou verticales jusqu'à 3 minutes ; pour un 9:16 natif, téléverser une vidéo verticale. URL : https://support.google.com/youtube/answer/12779649?hl=en
- TikTok accessibilité : sous-titres automatiques activables/désactivables et modifiables par le créateur. URL : https://support.tiktok.com/en/using-tiktok/creating-videos/accessibility

Les chiffres BBC ne sont pas des règles officielles des plateformes : ils servent de bonnes pratiques vérifiables.

## Commandes de mesure (ffmpeg/ffprobe)

URL commune : https://www.ffmpeg.org/ffprobe-all.html

| Outil | Défaut documenté | Usage |
|---|---|---|
| `ffprobe -show_format -show_streams -show_entries format=duration -of json` | — | durée, flux, résolution |
| `silencedetect` | noise −60 dB, d = 2 s | silences et respiration |
| `blackdetect` | pix_th 0,10 ; black_ratio_th 0,98 ; d = 2 s | plans noirs |
| `freezedetect` | freeze_duration = 2 s ; noise −60 dB | plans figés |
| `scdet` | threshold = 10 | coupures vidéo |
| `loudnorm` deux passes, `print_format=json` | I −24 LUFS, TP −2 dBTP, LRA 11 LU | mesure puis normalisation ; `linear=true` pour un gain unique |
| `ebur128` | −23 LUFS, sorties M/S/I/LRA, `peak=true` | conformité R128 |

Les valeurs ci-dessus sont les **défauts des filtres ffmpeg**, pas des seuils éditoriaux. Novahiz choisit ses propres seuils et les documente dans `qc-report.json`.

## Règle de rapport

Un contrôle non exécuté est listé dans `NOT_VERIFIED`. Un contrôle exécuté porte la commande, la valeur observée et la cible. Aucune annonce de conformité sans mesure.
