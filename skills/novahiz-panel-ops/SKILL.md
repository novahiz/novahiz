---
name: novahiz-panel-ops
description: Agit sur un panneau d'hébergement (cPanel, Plesk, DirectAdmin, CloudPanel, WHM) sans casser le site : inventaire en lecture seule d'abord, une modification à la fois, valeur d'avant notée, vérification après, et liste explicite des actions destructrices à confirmer. Déclenché sur panneau d'hébergement, cPanel, Plesk, DirectAdmin, WHM, zone DNS, certificat SSL, cron job, version PHP, base de données du panneau, compte email, quota disque, redémarrage Passenger. Complément de novahiz-hosting-deploy (qui déploie l'application) et de novahiz-o2switch (faits propres à O2switch).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-panel-ops

## Objectif

Faire une opération sur un panneau d'hébergement et repartir avec un site qui fonctionne encore, la valeur d'avant conservée et une preuve de l'après. Le panneau est une interface sur des ressources partagées : une suppression y est définitive, un changement de version PHP s'applique à tous les domaines, une réécriture de zone DNS coupe le mail et le TLS.

## Quand ce skill s'applique

- Créer, modifier ou supprimer une ressource dans cPanel/Plesk/DirectAdmin/WHM : base de données, utilisateur, domaine, sous-domaine, compte email, cron, certificat, version PHP.
- Éditer une zone DNS, installer un certificat, redémarrer une application Passenger.
- Diagnostiquer un site qui ne répond plus après une manipulation dans le panneau.

Hors périmètre : déployer le code de l'application (voir `novahiz-hosting-deploy`), les faits O2switch (voir `novahiz-o2switch`).

## Règle 0 — lire d'abord, une modification à la fois

1. **Inventaire en lecture seule.** Avant tout, noter l'état : domaines, version PHP, base et utilisateurs, crons, certificats, quota disque, uptime HTTP du site.
2. **Une seule modification par étape.** Jamais « je change la version PHP et la zone DNS pendant que j'y suis ».
3. **Noter la valeur d'avant** (texte, pas de mémoire) : nom exact de la base, de l'utilisateur, du document root, du cron, de l'enregistrement DNS.
4. **Vérifier après chaque modification** : page HTTP, logs d'erreur, connexion à la base, réception mail si concerné.
5. **Journaliser** dans le fichier de déploiement du projet : quoi, avant, après, preuve, heure.

## Les actions destructrices : confirmer avant

Ces actions exigent l'accord explicite de l'utilisateur, une sauvegarde et un plan de restauration :

| Action | Conséquence possible |
|---|---|
| Supprimer une base ou un utilisateur de base | données perdues, site mort |
| Restaurer une sauvegarde du panneau | écrase l'état actuel (fichiers et base) |
| Changer la version PHP/Node | toutes les applications du compte peuvent planter |
| Réécrire une zone DNS | mail, TLS et site tombent le temps de la propagation |
| Révoquer/réémettre un certificat | avertissement navigateur pendant l'opération |
| Supprimer un compte email | perte des messages non sauvegardés |
| Changer le document root | 404/403 global, configuration Passenger cassée |
| Purger les crons | sauvegardes et workers arrêtés silencieusement |
| Changer un mot de passe lié à une application | application en erreur 500 jusqu'à mise à jour du `.env` |

Avant chacune : sauvegarde du fichier ou de la base concernée, puis confirmer avec `question`. Le compte à rebours de restauration se prépare **avant** le clic.

## Procédure type

```
# 1. état initial (lecture seule)
crontab -l
php -v && which php
ls -la ~/public_html 2>/dev/null || true
curl -sS -o /dev/null -w "%{http_code}\n" https://domaine/

# 2. une modification, avec sa valeur d'avant notée
#    (panneau : une seule action, puis fermeture de l'onglet)

# 3. vérification immédiate
curl -sS -o /dev/null -w "%{http_code}\n" https://domaine/
tail -n 30 ~/logs/error.log 2>/dev/null || true
```

En navigateur, le panneau se pilote avec `playwright` : snapshot avant l'action, action, snapshot après. Jamais de clic « de mémoire », jamais d'action groupée sélectionnée en masse, jamais un champ rempli sans avoir relu la valeur exacte.

## Pièges connus

- Le panneau affiche « succès » alors que l'opération est partielle (certificat « installé » mais mauvaise clé privée, base créée mais l'utilisateur n'y est pas rattaché). La preuve est côté application, pas côté message du panneau.
- Les modifications de version PHP s'appliquent par domaine ou par application : vérifier la portée réelle avant.
- Un cron avec un chemin relatif ou un `cd` manquant s'exécute ailleurs et échoue en silence ; le tester à la main avec l'environnement du cron.
- Les permissions après upload : fichiers 644, dossiers 755, `storage/` et `bootstrap/cache/` en écriture par l'utilisateur de l'application.
- Le quota disque plein fait échouer les migrations et les écritures de session sans message clair ; vérifier `df -h` / le quota du panneau.
- Ne jamais coller un mot de passe ou une clé dans un chat, un log ou le panneau d'un tiers : le coffre `novahiz credentials` est le seul endroit.

## Quand s'arrêter et demander

- L'action est dans le tableau des actions destructrices.
- Le panneau propose une restauration globale ou une « réparation » automatique.
- L'opération touche un domaine ou une boîte mail qui n'est pas dans le périmètre de la tâche.
- Deux causes possibles subsistent et le prochain essai pourrait détruire l'état actuel.

## Checklist de sortie

- [ ] inventaire initial noté
- [ ] une seule modification par étape, valeur d'avant conservée
- [ ] vérification après chaque étape (HTTP, logs, base, mail)
- [ ] sauvegarde faite avant toute action destructrice
- [ ] journal avant/après écrit dans le projet
- [ ] ce qui n'a pas pu être vérifié est listé
