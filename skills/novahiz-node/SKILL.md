---
name: novahiz-node
description: |
  Node.js et Express : erreurs asynchrones, arrêt propre, ESM, validation à la
  frontière, sécurité HTTP, tests avec le lanceur intégré. Couvre Express 5 et ses
  ruptures de compatibilité (routes joker nommées, propagation des rejets).
  Déclenché sur un serveur Node, une route Express, un middleware, une erreur
  non gérée, ou une fuite de mémoire.
  Ne pas utiliser pour du PHP ou Laravel : voir novahiz-php et novahiz-laravel.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-node

## Vérifier la version avant de parler de syntaxe

```bash
node -v
npm ls express
node -p "process.platform + ' ' + process.arch + ' node ' + process.version"
```

La version décide de ce qui existe : `node --test` et `--watch` sont stables sur
les LTS récentes, `import.meta.dirname` n'existe qu'à partir de Node 20.11, et
Express 5 change des choses qui cassent silencieusement le code Express 4.

Les comportements décrits ci-dessous ont été exécutés sur Node 26.13.0 et
Express 5.3.0 dans un bac à sable, pas recopiés d'un article.

## Express 5, ce qui casse

- Les rejets de promesse dans un handler asynchrone sont **transmis au
  middleware d'erreur** automatiquement. Inutile de garder les `try/catch` de
  câblage, mais l'erreur doit rester une `Error` avec un `status` lisible.
- Les jokers de route doivent être nommés : `/*splat`, `/*splat/parts`. Un `*` nu
  est refusé à l'enregistrement — mesuré : `app.get("*", …)` lève immédiatement.
- **Le paramètre capturé est un tableau de segments, pas une chaîne.** Mesuré sur
  Express 5.3.0 : `/files/*splat` sur `/files/a/b.txt` donne `["a","b.txt"]`, et
  sur un seul segment `["only.txt"]`. Pour reconstruire un chemin :
  `req.params.splat.join("/")`. Sans le `join`, on écrit `"a,b.txt"` en
  production et on ne le voit qu'au premier fichier dans un sous-dossier.
- `req.query` est un accesseur recalculé : ne pas le muter en espérant un effet.
- Le middleware d'erreur garde la signature à 4 arguments et reste **en dernier**.

```js
app.use((err, req, res, next) => {
  const status = Number(err.status) || 500;
  if (status >= 500) req.log?.error({ err }, "unhandled");
  res.status(status).json({ error: status >= 500 ? "internal_error" : err.message });
});
```

## Arrêt propre

Un `process.exit()` dans un handler tronque les réponses en vol et vide les
buffers. Le bon ordre :

```js
const server = app.listen(port);
const shutdown = (signal) => {
  server.close(async () => {
    await pool.end();
    process.exitCode = 0;
  });
  setTimeout(() => { process.exitCode = 1; }, 10_000).unref();
};
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, shutdown);
```

## ESM ou CJS : trancher une fois

- `"type": "module"` puis `import` partout, ou CJS partout. Le mélange produit
  des erreurs `ERR_REQUIRE_ESM` incompréhensibles en production.
- En ESM, pas de `__dirname` : `import.meta.dirname` (Node 20.11+) ou
  `fileURLToPath(import.meta.url)`.
- Un paquet consommé en `require` doit rester CJS ou exposer un export double.

## Frontière d'entrée

- Valider **au bord**, avec un schéma explicite (zod, ajv, valibot), puis
  travailler sur l'objet validé. `req.body` non validé est une entrée hostile.
- `express.json({ limit: "100kb" })` : la limite par défaut est trop généreuse.
- Derrière un proxy : `app.set("trust proxy", 1)`, sinon `req.ip` et le rate
  limiting mentent.
- `helmet()` en tête, `express-rate-limit` sur les routes d'authentification.

## Flux et mémoire

- Copier un gros flux en mémoire sur une route est une fuite qui attend son
  heure : utiliser `pipeline()` de `node:stream/promises`.
- Un `EventEmitter` qui garde une closure par requête ne se libère jamais :
  passer `{ once: true }` et retirer les listeners.
- Pour localiser une fuite :

```bash
node --expose-gc -e "global.gc(); console.log(process.memoryUsage())"
node --inspect app.js   # heap snapshot avant et après charge
```

## Tests

```bash
node --test
node --test --test-name-pattern="checkout"
```

- `node:test` suffit pour un service HTTP ; supertest quand il faut parler au
  serveur réel.
- Chaque test d'intégration démarre son serveur sur le port 0 et lit le port
  réellement attribué.

## Preuve avant de dire « c'est fait »

```bash
node -v
node --check src/server.js
node --test
curl -sS -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:$PORT/health"
```

## Quand ne pas utiliser cette skill

- PHP ou Laravel : `novahiz-php`, `novahiz-laravel`.
- Couche de données Supabase ou Prisma : `novahiz-data`.
- Choix d'hébergement et de déploiement : skills devops, pas celle-ci.
- Une erreur dont le message exact n'est pas encore lu : le stack trace d'abord.
