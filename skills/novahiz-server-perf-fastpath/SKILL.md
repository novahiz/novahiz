---
name: novahiz-server-perf-fastpath
description: |
  Audit et correction ciblés d'un site Next.js ralenti par le rendu serveur : auto-appel HTTP interne, requête catalogue trop large, absence de cache inter-requêtes, squelette de chargement mal diagnostiqué ou PWA incomplète. Déclenché sur lenteur serveur, TTFB élevé, streaming qui ne se termine pas, self-fetch /api/* dans un Server Component, cache Next ou service worker. Ne pas utiliser pour un audit webperf complet 31 règles (novahiz-webperf-audit) ni pour du pur design de loader sans cause serveur.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-server-perf-fastpath

## Décision centrale

Un skeleton ou un spinner ne ralentit jamais un serveur. Il rend immédiatement un état pendant que le serveur finit sa réponse. Mesurer avant de modifier l'UI.

## Diagnostic obligatoire

1. Mesurer la santé et le TTFB : endpoint de santé, puis requête de la page lente avec `time_starttransfer`.
2. Vérifier si un Server Component appelle un route handler de la même app via `fetch('/api/...')`. C'est un self-fetch : le serveur attend son propre worker.
3. Repérer les pages `force-dynamic` inutiles et les requêtes qui chargent tout un catalogue pour un seul enregistrement.
4. Vérifier la présence d'un cache inter-requêtes (`unstable_cache`) et d'une requête ciblée par id/slug.
5. Vérifier la PWA : manifest, icônes 192/512, service worker, enregistrement, stratégie network-first pour les navigations et exclusion de `/api`, `/admin`, `/client`, `/auth`.
6. Nettoyer seulement les dépendances prouvées inutiles par recherche d'imports, jamais sur la seule sortie d'un outil heuristique.

## Correction type

- Remplacer le client HTTP interne par un accès direct au pool MariaDB/Postgres via `executeSpec`.
- Mettre les lectures publiques en cache avec `unstable_cache` et `revalidate` explicite.
- Ajouter une requête ciblée `getPublicProductBySlug` et l'utiliser dans la fiche produit.
- Garder le skeleton si le serveur est rapide ; le simplifier seulement s'il est prouvé coûteux.
- Polir le service worker sans transformer la PWA en cache de données dynamiques.

## Outil fourni

`node <skill>/scripts/audit-server-perf.mjs <projectRoot>` retourne un JSON avec les signaux détectés.

## Sortie attendue

Rapport daté avec : mesure avant/après, fichiers corrigés, dépendances retirées ou conservées avec raison, statut typecheck/build, et ce qui reste non vérifié.
