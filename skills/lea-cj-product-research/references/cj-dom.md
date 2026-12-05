# CJ — contrat DOM et relevés terrain (vérifié 2026-11-23)

## Sélecteurs de recherche
- URL : `https://cjdropshipping.com/search/<mots-clés+.>.html`
- Cartes : `.product-card`
- Lien : `a.productCard--nLiHk`
- Titre : `.name--wYaCj`
- Prix : `.sellPriceSpan--bHFOC`
- Attendre que `.name--wYaCj` ait un texte non vide avant extraction.

## Sélecteurs de fiche produit
- Prix produit : regex `/\$\n([\d.]+)/` sur `document.body.innerText` (les bannières `$5K` cassent un regex plus large).
- Port : `/Shipping Cost:\s*\n\$([\d.]+)/`
- Pays : `[data-gtag-element=ship_to_country]` ; cliquer, puis utiliser le clavier (ArrowDown/ArrowUp + Enter) car l'option n'est pas toujours visible.
- Délai : `/Estimated Delivery Time:\s*\n([^\n]+)/`
- Poids : `/\n([\d]+g)\nInventory/`
- Fournisseur : texte autour de « Contact Now » / « Visit Store ».

## Fournisseur identifié
**Yiwu Renfan Trading Co., Ltd.** (« Renfan »), Zhejiang, CN, 6 ans, 300 employés, 4,9/5. Boutique : `https://shop.cjdropshipping.com/?shopId=1732315513847656450` (obtenue via « Visit Store » sur une fiche). Ce n'est pas un vendeur AliExpress connecté : c'est un fournisseur du catalogue CJ.

Couverture mesurée le 2026-11-23 sur 16 fiches candidates : 9 chez Renfan, couvrant 7 des 8 produits actifs Shopify. Hors Renfan : sac transport maille et cat carrier (PETART / Guangzhou Manjiang), sweat alternatives (Qigang, PETART), dog bed (PREMIUMGOODS), sac à dos (PREMIUMGOODS), reflective dog leash (Prallner / Fuzhou Hongke). La boutique Renfan n'a pas de recherche locale : `shop.cjdropshipping.com/list?shopId=...&keyword=...` renvoie toujours les mêmes 8 produits. Identifier le fournisseur sur chaque fiche via le texte précédant « Contact Now ».

## Deux fournisseurs de référence (dropshipping vérifié)
- **Renfan** — Yiwu Renfan Trading Co., Ltd. — `shop.cjdropshipping.com/?shopId=1732315513847656450` — Zhejiang CN, 6 ans, 300 employés, 4,9/5.
- **PETART** — Guangzhou Manjiang Technology Co., Ltd. — `https://petart.cjdropshipping.com/` — Guangdong CN, 5 ans, 865 employés, 4,7/5.
- Secondaire : **PREMIUMGOODS** Global Limited — `shop.cjdropshipping.com/?shopId=2057296601381519362`.

Marqueurs dropshipping présents sur les fiches des deux fournisseurs de référence : « Recommended Selling Site (3) : Shopify, Woocommerce, WED2C », boutons `List` / `Added Products`, `Visit Store`. Prix : 0 produit abordable en FR aux paramètres courants ; sac maille PETART viable en DE (plancher 35,90 € / médiane 51,71 €). Voir `.novahiz/lea-deux-fournisseurs.md`.

## Ports France relevés (USD)
| Produit | Produit | Port FR | Poids |
|---|---|---|---|
| Waterproof Dog Car Seat Cover 137×147 | 17,43 | 41,90 | 3025 g |
| Car Dog Seat Cover waterproof | 2,40 | 8,08 | 312 g |
| Cartoon Dog Winter Hoodie | 8,77 | 8,04 | 310 g |
| Self-heating Thermal Pet Bed Closed | 10,22 | 19,06 | 1135 g |
| Dog Bags Portable Carrier Mesh | 5,93 | 6,57 | 200 g |
| Reflective Dog Leash | 1,50 | 5,24 | 100 g |
| Red/Blue Light Acne Device | 4,32 | 5,74 | 47 g |
| Portable Dog Carrier Crossbody | 13,89 | 11,62 | 578 g |
| Cat Litter Four Seasons Villa (Renfan) | 8,01 | 14,85 | 820 g |
| Kennel Summer Waterproof Mat (Renfan) | 19,07 | 76,25 | 3620 g |
| Pet Backpack (Renfan) | 12,26 | 25,41 | 1610 g |
| Pet Harness Rope (Renfan) | 2,02 | 6,53 | 196 g |

## Demandes de sourcing
Formulaire : `https://cjdropshipping.com/mine/sourcing/postSourcing`, onglets « Store Existing Product » / « Individual Product », objet « To Get a Better Price » ou « To Ensure Better Quality », description riche `[contenteditable=true]`, cases `accept_similar` et `paid_sourcing`. Vérifier après envoi dans `/mine/sourcing/list` : le 2026-11-23 un clic a produit 4 demandes (CJSPU961140295 à 298) au lieu de 2.
