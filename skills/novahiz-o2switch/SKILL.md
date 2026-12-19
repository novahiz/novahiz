---
name: novahiz-o2switch
description: Déploie et administre une application sur l'hébergement mutualisé O2switch via cPanel. Couvre Setup Node.js App (versions Node 6 à 24, Phusion Passenger), binaires node/npm, variables d'environnement, liste blanche SSH, Gestionnaire de fichiers, Domaines Configurés, éditeur de zone DNS et certificat Let's Encrypt. Déclenché sur O2switch, cPanel O2switch, hébergement O2switch, déploiement Node.js sur O2switch, créer une application Node.js, remplacer Vercel par O2switch, DNS O2switch, connexion SSH O2switch, ns1.o2switch.net.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.1.0"
---

# novahiz-o2switch

## Objectif

Déployer puis vérifier une application sur un hébergement mutualisé O2switch, sans supposer que les réglages ressemblent à ceux de Vercel. Le livrable est une application qui répond sur son domaine système avant toute bascule DNS, puis un domaine final servi en HTTPS, avec les preuves de chaque étape.

## Quand ce skill s'applique

- Déployer une application Node.js (SSR, API, Server Actions) sur O2switch.
- Remplacer un autre hébergeur (Vercel, Netlify) par O2switch.
- Créer une application dans **Setup Node.js App**, choisir une version Node, déclarer des variables d'environnement.
- Ouvrir l'accès SSH, transférer des fichiers, configurer un domaine ou une zone DNS.
- Installer un certificat Let's Encrypt sur un domaine hébergé.

Hors périmètre : les offres « domaine seul » sans cPanel, les serveurs dédiés/infogérés, la tarification, et le déploiement d'une application purement frontend statique (voir la règle frontend/backend ci-dessous).

Sources : documentation officielle `https://faq.o2switch.fr/` (pages listées dans `references/faq-o2switch.md`, consultées le 2026-11-28). Les faits datés sont à re-vérifier sur le panneau, qui fait foi. Le retour d'expérience d'un déploiement Next.js réellement mené à bien le 2026-11-28 est dans `references/deploiement-retour-experience.md` ; les pièges qui ont bloqué le build et le certificat sont résumés dans la section « Pièges observés en production » plus bas.

## Règle 0 — frontend ou backend

La documentation O2switch est explicite : **Setup Node.js App sert une application backend**, dont le code s'exécute sur le serveur et retourne des réponses HTTP (Phusion Passenger en arrière-plan). Une application frontend se déploie avec `npm run build` et des fichiers statiques, pas avec `npm start`.

Un projet Next.js avec rendu serveur, routes API, Server Actions ou authentification côté serveur est un **backend** : utiliser Setup Node.js App. Un site entièrement statique (`output: "export"`) ne doit pas y être déployé.

Vérifier dans le projet : `package.json` (scripts `build`/`start`), `next.config`, présence de routes dynamiques, de middleware et de Server Actions. Noter la version Node exigée (`engines.node` ou `node_modules/next/package.json`) avant de choisir la version dans cPanel.

## Faits vérifiés à connaître

| Sujet | Fait |
|---|---|
| Versions Node proposées | 6, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24 (documentation mise à jour le 04/06/2026) |
| Binaires Node 24 | `/opt/alt/alt-nodejs24/root/usr/bin/node` et `/opt/alt/alt-nodejs24/root/usr/bin/npm` |
| Autres binaires | même chemin en remplaçant `24` par `10`, `12`, `14`, `16`, `18`, `20`, `22` ; la version npm suit la version Node |
| SSH | port 22, mêmes identifiant/mot de passe que cPanel, hôte = un domaine hébergé ; IP obligatoirement en liste blanche (5 exceptions max par compte) |
| Liste blanche | outil **Autorisation SSH** dans cPanel ; un DNS dynamique (NoIP) est accepté si l'IP n'est pas fixe |
| Terminal cPanel | shell via navigateur, mais restrictions mémoire/processus : erreurs `wasm memory`, `fork failed`, `out of memory` possibles ; préférer un client SSH pour les builds |
| Serveurs DNS o2switch | `ns1.o2switch.net` (109.234.160.5) en primaire, `ns2.o2switch.net` (109.234.161.5) en secondaire |
| Propagation | environ 24 h après changement des serveurs DNS chez le registrar |
| Multisite | nombre de domaines illimité ; chaque domaine est un VirtualHost indépendant, configuré avec **Domaines Configurés** |
| Certificat | outil **Let's Encrypt SSL** de cPanel |

## Étape 1 — Décider et cadrer avant tout changement

1. Identifier le domaine final et son registrar actuel. Lire les enregistrements existants avant de les modifier.
2. Décider de la méthode de pointage : transfert complet du domaine, changement des serveurs DNS, ou pointage manuel vers l'IP (déconseillé par la documentation quand d'autres services doivent être conservés).
3. **Toute bascule DNS est une action externe difficile à annuler** : demander confirmation explicite à l'utilisateur avant de l'appliquer, avec le créneau et le risque de coupure pendant la propagation.
4. Vérifier que l'hébergeur actuel continue de servir le site jusqu'à la bascule. Ne pas annuler l'ancien déploiement avant que le nouveau soit vérifié.

## Étape 2 — Préparer localement

1. Dans le projet source, vérifier `node -p "require('./node_modules/next/package.json').engines.node"` ou l'équivalent, et choisir une version Node disponible sur O2switch qui la satisfait.
2. Lancer le build local et la suite de tests. Un build qui échoue en local ne réussira pas sur l'hébergement.
3. Inventorier les variables d'environnement nécessaires (`process.env.*`) et noter les **noms** uniquement.
4. Stocker les valeurs dans le coffre chiffré Novahiz (`credentials_save`) — jamais dans un fichier versionné, un argument de commande, un `SKILL.md` ou un artefact transmis.
5. Préparer un paquet de déploiement propre : sources nécessaires, `package.json`, lockfile, dans un dossier temporaire sans secrets.

Ne pas copier un `.env.local` dans le dossier de déploiement. Les valeurs seront déclarées dans l'interface de l'application Node.js.

## Étape 3 — Ouvrir l'accès SSH

1. Ouvrir cPanel dans un onglet de navigateur distinct, marqué (par exemple un paramètre `?onglet=o2switch-deploy`) pour ne pas mélanger les sessions.
2. Outil **Autorisation SSH** → ajouter l'IP publique de la machine (`mon-ip.io`, `api.ipify.org`) sur le port 22. Vérifier le compteur d'autorisations.
3. Tester depuis la machine locale : `ssh <identifiant>@<domaine-hébergé>`. Une erreur `timeout` signifie presque toujours une IP absente de la liste blanche.
4. Si le client SSH est indisponible, le Terminal cPanel dépannera pour des commandes courtes, mais pas pour un `npm install` complet.

## Étape 4 — Créer l'application Node.js

Dans **Setup Node.js App** → **Créer une application** :

1. **Version de Node.js** : choisir la version vérifiée à l'étape 2, c'est-à-dire la plus récente proposée par le panneau au moment de l'action (24.22.3 lors de notre vérification). Le bouton peut être intercepté par un élément superposé ; un clic via l'API du navigateur fonctionne si le clic normal échoue.
2. **Mode d'application** : `Production` (pose `NODE_ENV=production`).
3. **Racine de l'application** : un dossier dédié, sous le domaine système ou le futur domaine, jamais la racine du compte.
4. **URL de l'application** : le domaine système fourni par O2switch pour les premiers essais.
5. **Fichier de démarrage** : le script du projet qui lance le serveur Next.js en production.
6. **Variables d'environnement** : déclarer les noms de l'étape 2 avec leurs valeurs lues dans le coffre au moment de la saisie. Ne pas les réécrire dans un fichier.

Après création, l'outil affiche une commande pour entrer dans l'environnement Node en SSH : l'utiliser pour les opérations `npm` sur le serveur.

## Étape 5 — Transférer et installer

Deux voies, à choisir selon l'accès disponible :

- **SSH (recommandé)** : envoyer les sources dans la racine de l'application, puis entrer dans l'environnement Node et lancer `npm install` **complet**. Un `--omit=dev` exclut `@tailwindcss/postcss`, nécessaire au build, et fait échouer Next.js dès `next/font`. Les modules natifs sont ainsi compilés avec la bonne version Node.
- **Gestionnaire de fichiers** : déposer une archive, la décompresser sur place, puis installer les dépendances via le Terminal ou l'environnement SSH.

Dans les deux cas : vérifier que le dossier ne contient aucun secret en clair, que le lockfile est présent, et que la version Node utilisée pour `npm install` est celle de l'application.

Pour un projet Next.js SSR, **construire sur le serveur Linux cible**. Une build Windows standalone embarque des binaires natifs Windows (observé : `sharp-win32-x64.node`) qui ne se chargent pas sur l'hébergement. Documenter le choix de l'endroit du build.

Pour Next.js 16 sur un mutualisé O2switch, utiliser `npm run build -- --webpack` : le binaire Turbopack natif exige `GLIBC_2.29`, absent sur le serveur observé, et Next retire alors vers les bindings WASM, insuffisants pour Turbopack. Ajouter `experimental.cpus: 2` à `next.config.ts` : sans ce réglage, la collecte des données spawn 51 workers et échoue en `EAGAIN` sur la limite de processus du compte.

Avec `output: "standalone"`, copier `.next/static` dans `.next/standalone/.next/static` et `public` dans `.next/standalone/public`, puis copier le contenu de `.next/standalone/` dans la racine de l'application. Le fichier de démarrage est alors `server.js`.

## Étape 6 — Démarrer et vérifier avant DNS

1. Démarrer l'application depuis l'outil Node.js de cPanel et lire son statut.
2. Ouvrir l'URL sur le **domaine système** (`<compte>.universe.wf`) dans le navigateur.
3. Vérifier au minimum : page d'accueil, une page rendue côté serveur, une route API, la présence des variables d'environnement (une page qui dépend de Supabase suffit), et l'absence d'erreur 500.
4. Consulter les logs de l'application si le statut est « erreur » ou si la page reste blanche.
5. Ne passer à l'étape 7 que lorsque ces vérifications sont observées, pas supposées.

## Étape 7 — Domaine final et DNS

1. Dans **Domaines Configurés**, ajouter le domaine final et associer la racine du document au dossier de l'application. Le panneau crée un VirtualHost ; sans cette étape, le domaine pointe vers le mauvais répertoire.
2. Chez le registrar, remplacer les anciens serveurs DNS par `ns1.o2switch.net` et `ns2.o2switch.net` (ou ajuster finement les enregistrements si le pointage manuel a été retenu). **Confirmé par l'utilisateur avant exécution.**
3. Avant la bascule, tester le serveur O2switch sans modifier le DNS public : `curl --resolve <domaine>:80:<IP_O2SWITCH> http://<domaine>/`. Ne basculer que si la page répond en 200/307 avec le contenu attendu.
4. Vérifier la propagation avec une résolution DNS réelle (`dig +short @8.8.8.8 <domaine> A` et `dig +short @8.8.8.8 www.<domaine> CNAME`), puis ouvrir `https://<domaine>` et refaire les contrôles de l'étape 6.
5. Quand le domaine porte MX, TXT SPF/DMARC ou SRV chez le registrar, préférer le pointage manuel A/CNAME à la délégation des NS : changer les NS déplacerait aussi la gestion des emails. Vérifier que ces enregistrements restent intacts après la modification.
6. Piège documenté : dans l'éditeur de zone DNS, les liens rapides **A Record** et **CNAME Record** *ajoutent* une entrée, ils ne remplacent pas l'existante. Les utiliser pour un changement de cible crée deux enregistrements contradictoires. Passer par **Gérer** pour modifier l'entrée existante.
7. Si l'application ne répond qu'en HTTP, installer le certificat avec **Let's Encrypt SSL**. Dans le formulaire d'émission, laisser **décochée** la case « ajouter les sous-domaines liés à cPanel » (`proxydomain`) : elle inclut `cpanel.<domaine>`, `webmail.<domaine>` et autres, absents du DNS public, et Let's Encrypt échoue alors avec `NXDOMAIN looking up A for cpanel.<domaine>`. Cocher uniquement le domaine et `www`, puis vérifier le HTTPS (`curl -L` avec `ssl_verify_result`) et la redirection.

## Pièges observés en production (2026-11-28)

| Symptôme | Cause vérifiée | Correctif |
|---|---|---|
| `Cannot find module '@tailwindcss/postcss'` au build | `npm install --omit=dev` a exclu une dépendance de développement | `npm install` complet sur le serveur |
| `Turbopack is not supported on this platform (linux/x64)` | bindings natifs SWC incompatibles avec la glibc de l'hébergement | `npm run build -- --webpack` |
| `spawn .../node EAGAIN` pendant `Collecting page data` | 51 workers dépassent la limite de processus du mutualisé | `experimental.cpus: 2` dans `next.config.ts` |
| Image cassée après déploiement d'un build Windows | binaire `sharp-win32-x64.node` transporté sur Linux | builder sur le serveur Linux |
| Let's Encrypt : `NXDOMAIN looking up A for cpanel.<domaine>` | case « sous-domaines cPanel » cochée | la décocher ; ne garder que domaine et `www` |
| Deux A Records contradictoires | lien rapide « A Record » de l'éditeur de zone qui ajoute au lieu de remplacer | modifier l'entrée existante via **Gérer** |

Le détail, avec les commandes et sorties observées, est dans `references/deploiement-retour-experience.md`.

## Contraintes

- Les identifiants O2switch ne sortent jamais du coffre chiffré : ni dans un fichier, ni dans un argument, ni dans ce skill, ni dans un compte rendu.
- Ne jamais annoncer une bascule DNS réussie sans mesure de propagation et sans test HTTP observé.
- Ne pas confondre le domaine système de test et le domaine final : vérifier d'abord le premier.
- Ne pas relancer une migration de base de données à l'aveugle si l'historique des migrations est connu pour être en décalage ; réconcilier avant.
- Garder l'ancien hébergeur en service jusqu'à la vérification complète du nouveau.
- Dire explicitement ce qui n'a pas pu être vérifié (accès cPanel indisponible, SSH bloqué, propagation en cours).
