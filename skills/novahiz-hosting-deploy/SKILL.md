---
name: novahiz-hosting-deploy
description: Déploie une application sur un hébergement mutualisé ou un serveur (cPanel, Plesk, DirectAdmin, VPS, Passenger) par une procédure vérifiable : pré-vol local, archive contrôlée, transfert, mise en service sans downtime, migration de base sauvegardée, vérification post-déploiement et retour arrière prouvé. Déclenché sur déploiement, mise en production, uploader le build, release serveur, rollback, mode maintenance, migration en production, déployer une app sur un hébergement. Ne pas confondre avec novahiz-o2switch (faits spécifiques O2switch) ni novahiz-panel-ops (agir sur le panneau lui-même).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-hosting-deploy

## Objectif

Mettre une version en production sur un hébergement que l'on ne contrôle pas entièrement, avec une preuve à chaque étape et un retour arrière déjà prêt avant la première modification. Le livrable n'est pas « les fichiers sont en ligne » : c'est « la version attendue répond, la base est saine, et je peux revenir à l'état précédent en une commande ».

## Quand ce skill s'applique

- Déployer une application (Laravel, Next.js, Node, PHP) sur un hébergement mutualisé ou un VPS via cPanel, Plesk, DirectAdmin, FTP/SFTP, SSH.
- Préparer et vérifier une archive de déploiement.
- Lancer une migration de base en production.
- Revenir en arrière (rollback) après un déploiement raté.

Hors périmètre : la configuration du panneau lui-même (voir `novahiz-panel-ops`), les faits propres à O2switch (voir `novahiz-o2switch`), les stores mobiles (voir `eas-app-stores`).

## Règle 0 — pas de déploiement sans retour arrière prouvé

Avant de toucher la production, il existe :

1. un dump de la base, testé (taille > 0, entête lisible, restauration essayée sur une copie) ;
2. la release précédente intacte sur le serveur (dossier daté ou copie de l'archive) ;
3. les commandes exactes de retour arrière écrites, avec leur auteur et leur effet.

Sans ces trois éléments, la bonne réponse est de préparer le retour arrière, pas de déployer.

## 1. Pré-vol, en local

```
# la version déployée est identifiable
git rev-parse HEAD
# le build et les tests passent sur cette version exacte
npm.cmd test
npm.cmd run build
# l'archive ne porte ni secret ni piège
novahiz deploy check dist/release.zip
# aucun secret dans le build
novahiz secrets scan
```

- Figer le hash de commit déployé (`.git/HEAD` peut être absent du serveur : l'écrire dans un fichier `VERSION` de la release).
- `.env` ne part **jamais** dans l'archive. Les variables sont créées sur le serveur (panneau ou `.env` en SSH) et vérifiées une par une contre `.env.example`.
- `node_modules`, `project-memory`, `.git`, caches et logs ne partent pas. Pour Node, construire sur le serveur (`npm ci && npm run build`) ou envoyer le build seul selon la plateforme.
- Vérifier la contrainte de version imposée par le serveur (PHP, Node) dans le projet (`engines.node`, `composer.json`) et sur l'hébergement. Un déploiement « réussi » sur la mauvaise version plante à la première requête.

## 2. Transfert

- Préférer SSH/SFTP à FTP quand il existe ; FTP en clair transporte `.env` et mots de passe.
- Un seul transfert complet, vers un dossier de release neuf (`releases/<sha>/` ou `releases/<date>/`), jamais par-dessus le code qui sert les visiteurs.
- Après transfert : vérifier le nombre de fichiers et la taille de l'archive extraite (`du -sh`, `find . -type f | wc -l`) contre l'archive locale. Une extraction partielle est un déploiement corrompu qui « répond » quand même.

## 3. Mise en service

Le but : la bascule est atomique, jamais un état intermédiaire.

- Symlink supporté : `ln -sfn releases/<sha> current` puis recharger le serveur web.
- Sans symlink (Passenger/cPanel classique) : activer le mode maintenance, copier, puis désactiver. L'indisponibilité se déclare, elle ne se découvre pas.
- Commandes de post-installation dans l'ordre : dépendances (`composer install --no-dev -o`, `npm ci`), cache de config (`php artisan config:cache`), routes et vues, migrations, lien de stockage (`storage:link`), permissions (`storage`, `bootstrap/cache` en écriture).
- Un redémarrage de l'application ou du worker peut être nécessaire (Passenger, `queue:restart`, PM2). Le faire explicitement.

## 4. Base de données

```
# dump avant toute migration
mysqldump --single-transaction ... > backup-$(date +%F-%H%M).sql
# migrations en une seule commande, sans interaction
php artisan migrate --force
```

- Jamais de migration destructive sans dump et sans avoir vérifié sa réversibilité.
- Après migration : vérifier le schéma réel (`migrate:status`, ou une requête d'information_schema), pas seulement le code de sortie.
- Si la migration échoue à mi-chemin : s'arrêter, restaurer le dump si le schéma est incohérent, et lire l'erreur exacte. Ne pas relancer en boucle.

## 5. Vérification post-déploiement (preuves)

| Preuve | Commande ou observation | Attendu |
|---|---|---|
| Page d'accueil | `curl -sS -o /dev/null -w "%{http_code}" https://domaine/` | 200 |
| Page authentifiée | `curl` sur une route protégée, ou connexion manuelle | 200/302 correct, pas 500 |
| Asset | `curl -I https://domaine/build/...` | 200 et bon type |
| TLS | `curl -vI https://domaine/` ou le panneau | certificat valide, pas d'avertissement |
| Version servie | un endpoint ou un fichier `VERSION` | hash attendu |
| Logs applicatifs | `tail -n 50 storage/logs/laravel.log` | pas de nouvelle erreur fatale |
| Logs serveur | `tail -n 50 ~/logs/error.log` (cPanel) | pas de 500 ni de permission refusée |
| Base | une requête de lecture réelle sur une table migrée | données présentes |
| Worker/cron | `crontab -l`, statut du worker | tâche présente et tourne |

Un déploiement est terminé quand chaque ligne du tableau a été observée, pas quand la dernière commande a rendu 0.

## 6. Retour arrière

Déclencher si : erreur 500 non expliquée sur les routes principales, migration en échec, version servie différente de la version déployée, données incohérentes.

```
ln -sfn releases/<sha-precedent> current   # ou restauration du dossier précédent
php artisan migrate:rollback --step=N      # seulement si la migration est réversible
mysql ... < backup-....sql                # si la base est incohérente
```

Puis refaire la section 5. Un retour arrière non vérifié est un second incident.

## Ce qu'on ne fait jamais

- Éditer un fichier directement en production pour « réparer vite » : la correction existe en local, testée, puis redéployée.
- Envoyer `.env`, le coffre de credentials ou `project-memory/` dans une archive.
- Lancer une migration sans dump.
- Annoncer « c'est en ligne » sans la table de preuves remplie.
- Garder un mot de passe ou une clé dans l'historique du shell ou du chat : passer par le coffre (`novahiz credentials`).

## Checklist de sortie

- [ ] hash de commit déployé noté
- [ ] archive passée par `novahiz deploy check` sans erreur
- [ ] dump de base fait et vérifié
- [ ] release précédente conservée
- [ ] migration passée et schéma vérifié
- [ ] chaque preuve du tableau 5 observée et citée
- [ ] commande de retour arrière écrite
- [ ] ce qui n'a pas été vérifié est listé explicitement
