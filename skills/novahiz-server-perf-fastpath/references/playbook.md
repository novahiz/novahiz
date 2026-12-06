# Playbook — diagnostic rapide

## Mesures

- Endpoint de santé : latence attendue < 100 ms.
- Page lente : mesurer `time_starttransfer` puis la fin du stream.
- Si TTFB faible mais stream long : chercher un Suspense non résolu ou un self-fetch.

## Patterns à corriger

- `fetch('/api/...')` dans un Server Component : accès direct au pool.
- `export const dynamic = 'force-dynamic'` sans nécessité métier : retirer ou justifier.
- `getCachedPublicProducts()` dans une fiche produit : requête ciblée par slug.
- Absence de `unstable_cache` sur les lectures publiques : ajouter revalidate.

## PWA

- Navigations : network-first, fallback cache.
- Assets : cache-first avec version bump.
- Exclusions : `/api`, `/admin`, `/client`, `/auth`.

## Pièges

- Ne pas supprimer le skeleton pour masquer une lenteur serveur.
- Ne pas supprimer une dépendance sur la seule sortie de knip : vérifier les imports et les outils externes.
