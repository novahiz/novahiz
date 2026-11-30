# Retour d'expérience — déploiement Next.js sur O2switch

Faits observés le 2026-11-28 lors du remplacement de Vercel par O2switch pour
`sejournia.com` (Next.js 16.4.6, Node cible 24.22.3, Server Actions, Supabase,
routes SSR, middleware). Chaque ligne est issue d'une commande exécutée ou d'un
écran cPanel lu, pas d'une recommandation générale.

## Sommaire

- [Accès SSH](#accès-ssh)
- [Choix du paquet et du lieu de build](#choix-du-paquet-et-du-lieu-de-build)
- [Installation des dépendances](#installation-des-dépendances)
- [Build : Turbopack puis webpack](#build--turbopack-puis-webpack)
- [Limite de workers](#limite-de-workers)
- [Mise en place de la sortie standalone](#mise-en-place-de-la-sortie-standalone)
- [Variables d'environnement](#variables-denvironnement)
- [Test avant bascule DNS](#test-avant-bascule-dns)
- [Bascule DNS et propagation](#bascule-dns-et-propagation)
- [Certificat Let's Encrypt](#certificat-lets-encrypt)
- [Vérification finale et retrait de l'ancien hébergeur](#vérification-finale-et-retrait-de-lancien-hébergeur)

## Accès SSH

Le port 22 est bloqué par défaut. L'outil **Autorisation SSH** accepte une IP
publique ou un résolveur dynamique, 5 exceptions maximum par compte. Après
ajout, le panneau affichait `1/5` et l'IP sur les entrées « Connexion Sortante »
et « Connexion Entrante ».

Le Terminal cPanel rend sa sortie dans un canvas xterm : ni
`document.body.innerText`, ni l'arbre d'accessibilité n'exposent le résultat des
commandes. Un client SSH externe est nécessaire pour tout travail scriptable.

Les identifiants cPanel ont été lus au coffre chiffré Novahiz au moment de la
connexion, puis passés au client SSH en mémoire. Aucune valeur n'a été écrite
dans un fichier ni passée en argument de commande.

## Choix du paquet et du lieu de build

Trois options avaient été envisagées :

1. construire localement sur Windows puis transférer `.next` et `node_modules` ;
2. transférer les sources et construire sur le serveur ;
3. déposer des fichiers statiques.

L'option 1 a été écartée après inspection de la sortie standalone locale :
`/opt/...` côté serveur, mais `node_modules/@img/sharp-win32-x64/lib/sharp-win32-x64-0.35.5.node`
côté archive Windows. Un binaire natif Windows ne se charge pas sur Linux.
L'option 3 est impossible pour une application SSR avec Server Actions.

Un build Windows local reste utile comme contrôle de compilation, pas comme
artefact de production. Un build local réussi (`EXIT=0`) ne prouve pas que le
build serveur réussira.

## Installation des dépendances

Premier essai : `npm install --omit=dev` → `INSTALL_OK`. Le build échoue ensuite :

```
Error: Cannot find module '@tailwindcss/postcss'
```

`@tailwindcss/postcss` est une dépendance de développement utilisée par la
configuration CSS de Next. Un build Next.js complet doit disposer des
dépendances de développement, même si le serveur de production final n'en a
pas besoin. Correctif : `npm install` complet.

## Build : Turbopack puis webpack

Premier build sur le serveur, avec Node 24.22.3 :

```
⚠ Attempted to load @next/swc-linux-x64-gnu, but an error occurred:
  /lib64/libm.so.6: version `GLIBC_2.29' not found
Error: Turbopack is not supported on this platform (linux/x64) because native
bindings are not available. Only WebAssembly (WASM) bindings were loaded.
```

Next.js recommande lui-même `next build --webpack`. La commande retenue :

```
export PATH=/opt/alt/alt-nodejs24/root/usr/bin:$PATH
eval $(python3 o2env.py --export)
npm run build -- --webpack
```

`o2env.py` lit le fichier de configuration de l'application cPanel
(`.cl.selector/node-selector.json`) et émet des lignes `export` évaluées par
bash. Les valeurs ne sont jamais affichées ni écrites dans un fichier.

## Limite de workers

Deuxième build : compilation réussie en 31,6 s, TypeScript terminé en 12,4 s,
 puis :

```
Collecting page data using 51 workers ...
uncaughtException Error: spawn /opt/alt/alt-nodejs24/root/usr/bin/node EAGAIN
```

Le mutualisé limite le nombre de processus. Ajout dans `next.config.ts` :

```
experimental: {
  cpus: 2,
  ...
}
```

Troisième build : `BUILD_EXIT=0`, routes `●` SSG et `ƒ` dynamiques générées,
`Proxy (Middleware)` actif.

## Mise en place de la sortie standalone

`output: "standalone"` dans `next.config.ts` produit `.next/standalone/server.js`,
qui écoute sur `process.env.PORT` fourni par Phusion Passenger. Séquence retenue :

```
cd /home/<compte>/<app>
cp -r .next/static .next/standalone/.next/static
mkdir -p .next/standalone/public
cp -r public/. .next/standalone/public/
cp -r .next/standalone/. .
```

Résultat observé : `DEPLOY_OK`, `server.js` de 8 176 octets, `node_modules`
de 552 Mo. Le fichier de démarrage déclaré dans cPanel est `server.js`.

## Variables d'environnement

Cinq variables déclarées dans l'outil **Setup Node.js App** et conservées après
rechargement de la page :

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `RESEND_API_KEY`
- `SITE_URL`

Les valeurs sensibles ont d'abord été importées dans le coffre chiffré Novahiz
(`novahiz credentials set <provider> <field> --stdin`), puis lues depuis le
coffre au moment de la saisie dans le formulaire. Aucune valeur n'a été copiée
dans le paquet transféré.

Le projet contenait une ancienne variable `INTERNAL_NOTIFY_SECRET` dans une copie
Vercel, absent du code source actif (`grep` sur `*.ts*` → aucune occurrence).
Ne pas recopier un ancien `.env` par réflexe : inventorier les variables réellement
utilisées.

## Test avant bascule DNS

Le domaine pointait encore vers Vercel. Test du serveur O2switch sans modifier
le DNS public :

```
curl --resolve sejournia.com:80:109.234.167.228 -L http://sejournia.com/
→ HTTP_FINAL=200 URL=http://sejournia.com/fr TAILLE=1018396
```

Le `307` initial vers `/fr` et le `Set-Cookie: NEXT_LOCALE=fr` confirment que
Next.js traite la requête, et non le serveur web par défaut.

## Bascule DNS et propagation

Le domaine était géré chez Amen avec `A @ 76.76.21.21` et
`CNAME www → cname.vercel-dns.com.`. Deux méthodes étaient possibles : changer
les NS pour `ns1/ns2.o2switch.net`, ou modifier finement les enregistrements.
La seconde a été retenue parce que MX, SPF, DMARC et SRV devaient rester chez
le registrar : un changement de NS aurait déplacé aussi la gestion des emails.

Valeurs appliquées : `A @ 109.234.167.228`, `CNAME www → sejournia.com.`.
Vérification après enregistrement :

```
dig +short @8.8.8.8 sejournia.com A       → 109.234.167.228
dig +short @8.8.8.8 www.sejournia.com CNAME → sejournia.com.
dig +short @8.8.8.8 sejournia.com MX      → 10 mail-fr.securemail.pro.
```

## Certificat Let's Encrypt

Première émission : échec.

```
Updating challenge for cpanel.sejournia.com: acme: error code 400
"urn:ietf:params:acme:error:dns": DNS problem: NXDOMAIN looking up A for
cpanel.sejournia.com
```

Le formulaire cPanel propose une colonne « Ajouter les sous-domaines liés à
cPanel » (`proxydomain`) qui inclut `cpanel`, `webmail`, `webdisk`,
`cpcontacts`, `cpcalendars`. Elle était cochée. Ces noms n'ont pas d'enregistrement
public. La décocher et ne conserver que le domaine et `www` permet l'émission :

```
Le certificat SSL est à présent installé sur le domaine « sejournia.com ... »
avec l'adresse IP « 109.234.167.228 ».
```

## Vérification finale et retrait de l'ancien hébergeur

Après émission du certificat et propagation DNS :

```
curl -L https://sejournia.com/     → HTTP=200 SSL_VERIFY=0 finale=https://sejournia.com/fr
curl -L https://www.sejournia.com/ → HTTP=200 SSL_VERIFY=0 finale=https://www.sejournia.com/fr
/fr, /fr/villas, /fr/nous-contacter, /fr/espace-client, /robots.txt → 200
/api/documents/contrat/test → 404 (attendu)
```

Le HTML rendu contient `kypztfbzgaetpwacptxg.supabase.co`, preuve que les données
du projet Supabase de production remontent côté serveur.

Le projet Vercel n'a été supprimé qu'après ces vérifications, sur demande
explicite :

```
vercel project delete sejournia --confirm-name sejournia --scope sejournia
→ ✓ Deleted sejournia
vercel project ls → No projects found under sejournia
curl -L https://sejournia.com/ → SITE=200 SSL=0
```

Garder l'ancien hébergeur actif jusqu'à la vérification complète évite toute
fenêtre d'indisponibilité. Sa suppression est une action irréversible à ne
faire qu'après observation du nouveau service.
