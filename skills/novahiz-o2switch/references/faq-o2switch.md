# Faits documentaires O2switch

Résumé des pages officielles utilisées pour écrire ce skill. Consultées le 2026-11-28.
Le panneau cPanel du compte fait foi en cas de divergence avec ces dates.

## Sommaire

- [Node.js et Setup Node.js App](#nodejs-et-setup-nodejs-app)
- [Binaires node, npm et yarn](#binaires-node-npm-et-yarn)
- [SSH et liste blanche](#ssh-et-liste-blanche)
- [Terminal cPanel](#terminal-cpanel)
- [Domaines, DNS et multisite](#domaines-dns-et-multisite)
- [Éditeur de zone DNS](#éditeur-de-zone-dns)
- [Certificat Let's Encrypt](#certificat-lets-encrypt)
- [Sources](#sources)

## Node.js et Setup Node.js App

`https://faq.o2switch.fr/cpanel/logiciels/hebergement-nodejs-multi-version/`

L'outil Setup Node.js App permet de déployer une application web conçue avec Node.js.
Il crée un projet, choisit la version de Node.js, associe un nom de domaine à
l'application et installe les dépendances avec NPM. En arrière-plan, l'outil utilise
**Phusion Passenger**.

Versions proposées au 04/06/2026 : 6, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24.

La documentation insiste sur la distinction frontend / backend :

- une application frontend exécute son JavaScript dans le navigateur et se déploie
  avec `npm run build` puis des fichiers HTML/JS/CSS statiques ;
- une application backend exécute son JavaScript sur l'hébergement et retourne des
  réponses HTTP : c'est le cas qui justifie Setup Node.js App.
- `npm start` est acceptable en développement mais ne constitue pas une méthode de
  déploiement pour une application frontend.

Un projet Next.js avec SSR, routes API ou Server Actions appartient à la catégorie
backend.

Tableau récapitulatif des langages (`https://faq.o2switch.fr/guides/langages-supportes-php-node-ruby-python/`) :
Node.js utilise Setup Node.js App avec npm, yarn ou bun ; Python utilise Setup Python
App avec pip ; Ruby utilise Setup Ruby App avec gem/bundler ; PHP utilise le
sélecteur de version et composer.

## Binaires node, npm et yarn

`https://faq.o2switch.fr/guides/nodejs/utiliser-binaire-nodejs-npm-yarn/`

Chemins des exécutables :

```
/opt/alt/alt-nodejs24/root/usr/bin/node
/opt/alt/alt-nodejs24/root/usr/bin/npm
```

Versions disponibles en remplaçant le numéro : 10, 12, 14, 16, 18, 20, 22, 24.
La version de npm dépend de la version de Node (exemples documentés : npm 6.14.12
avec Node 10, npm 8.1.2 avec Node 16).

Ajout au PATH dans `~/.bashrc` :

```
export PATH="$PATH:/opt/alt/alt-nodejs24/root/usr/bin/"
source ~/.bashrc
```

La page montre un exemple de heredoc avec `alt-nodejs22` alors que le commentaire
et le premier exemple parlent de 24 : utiliser le même numéro de version partout.

Installation de yarn documentée :

```
npm install --prefix ~/bin yarn
sed -i '/export PATH=/d' ~/.bashrc
```

## SSH et liste blanche

`https://faq.o2switch.fr/guides/webmastering/connexion-ssh/`

- Avant toute connexion SSH, ajouter son adresse IP dans l'outil **Autorisation SSH**
  de cPanel (5 exceptions maximum par compte).
- Une adresse dynamique de type NoIP/DynDNS est acceptée ; la mise à jour prend
  3 à 5 minutes en moyenne.
- Authentification : mêmes identifiant et mot de passe que cPanel, port 22.
- L'hôte peut être l'un des domaines hébergés.
- Exemple : `ssh identifiantcpanel@nomduserveur.o2switch.net`.
- Un `timeout` signifie une IP absente de la liste blanche ou un DNS dynamique
  périmé.
- Trois méthodes : Terminal depuis cPanel, mot de passe, clé SSH (générée avec
  `ssh-keygen -t rsa -b 4096`, ou PuTTYgen sur Windows).

## Terminal cPanel

`https://faq.o2switch.fr/cpanel/outils-avances/terminal-ssh-web/`

Le Terminal donne un shell SSH depuis le navigateur, sans client externe ni liste
blanche. Il impose des restrictions supplémentaires sur le nombre de processus et
la mémoire : erreurs `wasm memory`, `fork failed`, `out of memory`. Dans ce cas,
utiliser un client SSH classique. Sur un compte ancien, l'outil peut ne pas être
visible et nécessiter une demande au support.

## Domaines, DNS et multisite

`https://faq.o2switch.fr/nom-de-domaine/pointage-domaine/`

Trois méthodes pour utiliser un domaine enregistré chez un autre prestataire :

1. transfert complet du domaine (payant, 5 à 7 jours, gestion administrative et
   technique transférée) ;
2. changement des serveurs DNS, le domaine reste chez le registrar ; propagation
   d'environ 24 h ;
3. pointage manuel vers l'IP de l'hébergement, déconseillé quand d'autres services
   doivent rester chez le registrar.

Dans tous les cas, configurer ensuite le domaine avec **Domaines Configurés** :
c'est cet outil qui associe le nom de domaine à un répertoire (VirtualHost).

`https://faq.o2switch.fr/questions/heberger-plusieurs-sites/`
L'offre est multisite et multidomaine, sans limite de nombre de sites. Chaque site
est indépendant et séparé dans un dossier distinct.

`https://faq.o2switch.fr/nom-de-domaine/changer-dns/`
`https://faq.o2switch.fr/questions/serveurs-dns-o2swich/`

Serveurs DNS o2switch :

- primaire : `ns1.o2switch.net` (109.234.160.5) ;
- secondaire : `ns2.o2switch.net` (109.234.161.5).

## Éditeur de zone DNS

`https://faq.o2switch.fr/cpanel/domaines/editeur-zone-dns/`

L'éditeur de zone liste les domaines configurés et offre deux vues : la liste des
zones et la modification d'une zone. Types supportés : A, AAAA, CAA, CNAME, DMARC,
MX, SRV, TXT.

Avertissement important : les liens rapides **A Record**, **CNAME Record** et
**MX Record** ajoutent une entrée supplémentaire. Ils ne modifient pas l'entrée
existante. Pour faire pointer un domaine vers une autre cible, utiliser **Gérer**
et éditer l'enregistrement existant, sinon le domaine pointe vers deux cibles.

## Certificat Let's Encrypt

`https://faq.o2switch.fr/cpanel/securite/lets-encrypt-ssl-gratuit/`

L'outil **Let's Encrypt SSL** de cPanel délivre un certificat gratuit reconnu,
nécessaire pour servir le site en HTTPS sans avertissement de sécurité.

## Sources

- `https://faq.o2switch.fr/guides/nodejs/`
- `https://faq.o2switch.fr/cpanel/logiciels/hebergement-nodejs-multi-version/`
- `https://faq.o2switch.fr/guides/nodejs/utiliser-binaire-nodejs-npm-yarn/`
- `https://faq.o2switch.fr/guides/langages-supportes-php-node-ruby-python/`
- `https://faq.o2switch.fr/guides/webmastering/connexion-ssh/`
- `https://faq.o2switch.fr/cpanel/outils-avances/terminal-ssh-web/`
- `https://faq.o2switch.fr/nom-de-domaine/pointage-domaine/`
- `https://faq.o2switch.fr/nom-de-domaine/changer-dns/`
- `https://faq.o2switch.fr/questions/serveurs-dns-o2swich/`
- `https://faq.o2switch.fr/questions/heberger-plusieurs-sites/`
- `https://faq.o2switch.fr/cpanel/domaines/editeur-zone-dns/`
- `https://faq.o2switch.fr/cpanel/securite/lets-encrypt-ssl-gratuit/`
