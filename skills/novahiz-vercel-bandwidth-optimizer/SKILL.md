---
name: novahiz-vercel-bandwidth-optimizer
description: Audits and reduces Vercel bandwidth consumption for Next.js and web projects. Reads Usage/Fast Data Transfer and Top Paths, audits next/image sizing and formats, SSR/SSG and API response payloads, and ISR/cache revalidation. Triggers on Vercel bandwidth, Fast Data Transfer, Top Paths, image optimization costs, CDN requests, ISR tuning, reduce Vercel usage.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-vercel-bandwidth-optimizer

## Objectif

Réduire la bande passante et les coûts CDN d'un déploiement Vercel, avec des chiffres lus dans le tableau de bord plutôt que des estimations. Le livrable est un tableau **Zone | Problème | Impact bande | Correctif**, puis des changements de code sûrs et une liste de vérification après déploiement.

## Quand ce skill s'applique

- Un projet approche des limites Hobby (100 Go Fast Data Transfer, 10 Go Fast Origin Transfer, 1 M CDN Requests par mois).
- Une facture Vercel ou un graphique Usage montre une hausse inexpliquée.
- Avant une mise à l'échelle, un audit de performance, ou un changement de configuration d'images.

Hors périmètre : le coût des fonctions compute, l'optimisation des bases de données, la tarification régionale (documentation Vercel à part).

## Les trois compteurs à ne pas confondre

| Compteur | Mesure | Inclus Hobby |
|---|---|---|
| Fast Data Transfer | CDN ↔ visiteur : corps, en-têtes, URL, compression | 100 Go |
| Fast Origin Transfer | CDN ↔ Functions, Middleware, Blob, Data Cache (ISR) | 10 Go |
| CDN Requests | Requêtes traitées par le CDN, assets et functions compris | 1 000 000 |

Un parallèle fréquent : réduire le poids d'une image agit sur Fast Data Transfer ; multiplier les rendus serveur agit sur Fast Origin Transfer ; un composant qui remonte 2 000 images agit sur CDN Requests. Diagnostiquer le bon compteur avant de changer du code.

Sources : `https://vercel.com/docs/manage-cdn-usage` (consulté le 2026-11-26, mis à jour le 2026-09-14).

## Étape 1 — Télémétrie du tableau de bord

1. Ouvrir le dashboard du projet cible, rubrique **Usage** → **Fast Data Transfer**. Noter la consommation du cycle en cours et les filtres Direction / Projects / Regions disponibles.
2. Ouvrir la vue agrandie du graphique, puis **Observability** et le panneau **Top paths**. Classer les chemins en trois groupes :
   - pages HTML et SSG ;
   - `/_next/image` (transformations) ;
   - routes API et SSR.
3. Consulter **Top referrers** pour distinguer un trafic réel d'un robot ou d'une boucle interne.
4. Noter les chemins avec beaucoup de réponses 304 : ils indiquent des ressources rechargées à chaque navigation au lieu d'être servies depuis le cache.

Ne jamais déduire une cause du seul volume total : deux paths à 2 Mo ne se corrigent pas comme un path à 2 Mo répété 100 000 fois.

## Étape 2 — Images et médias

1. Inventorier tous les points de rendu d'images : `next/image`, `<img>`, images de fond CSS, galeries, avatars, images Open Graph.
2. Pour chaque `next/image`, vérifier :
   - `sizes` correspond à la largeur réelle du conteneur dans la grille. Un `sizes` trop large fait servir une variante 2× plus grande que nécessaire.
   - `quality` explicite et bornée. Sur Next.js 16, déclarer `images.qualities` dans la configuration.
   - `priority` réservé à l'image au-dessus de la ligne de flottaison ; l'appliquer à toute une galerie force des téléchargements concurrents.
3. Vérifier `next.config` :
   - `formats`: conserver `["image/webp"]` par défaut. Ajouter AVIF **double** le nombre de transformations et d'entrées de cache, pour environ 20 % d'octets en moins et 50 % de temps d'encodage en plus. Ne l'activer qu'après mesure.
   - `deviceSizes` et `imageSizes` limités aux largeurs réellement utilisées.
   - `remotePatterns` stricts : ne pas ouvrir un domaine entier si un seul chemin sert.
4. Pour les images déjà optimisées sur un stockage externe (Supabase Storage, Cloudinary, imgix), éviter de les repasser par `/_next/image` : le double traitement ajoute des transformations et un aller-retour CDN sans gain de taille.
5. Vérifier qu'aucun rendu ne charge une galerie entière quand une seule image est visible (carrousel, listes, fiches).

Source : `https://vercel.com/kb/guide/reduce-image-optimization-costs-on-vercel` et `https://nextjs.org/docs/app/api-reference/components/image` (consultés le 2026-11-26).

## Étape 3 — Routes, API et rendu

1. Distinguer les pages statiques (SSG/ISR) des pages rendues à chaque requête (SSR) dans la sortie de build et les en-têtes `Cache-Control`.
2. Sur chaque route API, vérifier que la réponse ne contient que les champs nécessaires. Un `select *` sur une table large gonfle Fast Origin Transfer à chaque appel.
3. Vérifier les en-têtes de cache des functions :
   - `Cache-Control` long sur les réponses immuables, avec invalidation par tag quand la donnée change ;
   - `ETag` ou `Last-Modified` pour permettre au CDN de répondre 304. Next.js les active par défaut ; une config qui les désactive est une régression.
4. Vérifier le middleware : un `matcher` trop large fait exécuter une function sur chaque asset et peut compter Fast Origin Transfer deux fois par requête.
5. Repérer les boucles de polling et les re-fetch au focus de fenêtre (SWR, React Query) sur des données qui changent peu.

## Étape 4 — Cache et revalidation

1. Inventorier les `revalidate` des pages et routes, les `revalidateTag` et `revalidatePath`, ainsi que les en-têtes `Cache-Control` et `Vercel-CDN-Cache-Control`.
2. Allonger l'intervalle des contenus qui changent rarement (articles publiés, catalogue, mentions légales). Raccourcir seulement les pages réellement dynamiques.
3. Préférer la revalidation à la demande par tag à un `revalidate` court : le tag garde la fraîcheur sans reconstruire à intervalle fixe.
4. Vérifier qu'aucun `dynamic = "force-dynamic"` n'est appliqué par défaut à des pages qui pourraient être statiques.
5. Trancher et documenter le compromis fraîcheur ↔ taux de cache hits avant toute modification.

## Étape 5 — Plan d'action et rapport

Produire un tableau :

| Zone / chemin | Problème trouvé | Impact bande | Correctif |
|---|---|---|---|

Classer chaque ligne par rapport coût/bénéfice. Appliquer d'abord les changements sûrs et réversibles : `sizes`, `priority`, `select` de champs, `matcher`, allongement d'un `revalidate` justifié. Reporter les changements à compromis (AVIF, passage d'un hébergeur d'images) avec leur mesure préalable.

Liste de vérification après déploiement :
- [ ] Comparer Fast Data Transfer sur 24 h avant/après, même plage horaire.
- [ ] Comparer CDN Requests et le nombre de 304.
- [ ] Vérifier que le contenu attendu est toujours frais après allongement du cache.
- [ ] Vérifier qu'aucune image n'est servie dans une variante plus grande que son conteneur.
- [ ] Noter les chiffres relevés, pas seulement « ça semble plus rapide ».

## Contraintes

- Lire le dashboard avant de modifier le code : un audit sans mesure n'est pas un audit.
- Ne pas présenter une estimation comme une mesure. Marquer `MISSING` les chiffres indisponibles.
- Ne pas désactiver la mise en cache pour masquer un problème de fraîcheur : corriger l'invalidation par tag.
- Toujours dire ce qui n'a pas pu être vérifié (dashboard inaccessible, compte sans droits, période trop courte).
