---
name: novahiz-data
description: |
  Couche de données applicative : schéma et migrations Supabase ou Prisma,
  politiques RLS, index et plans de requête, pagination par curseur, transactions
  et pooling de connexions. Prouve une modification par un plan avant/après.
  Déclenché sur un schéma à faire évoluer, une requête lente, une policy RLS, un
  N+1 d'ORM, ou un choix de modélisation Prisma contre Supabase.
  Ne pas utiliser pour l'API Supabase côté client (novahiz-supabase) ni pour du
  Postgres nu sans ORM (novahiz-postgres).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-data

## Trancher le modèle avant d'écrire une requête

Trois formes, trois conséquences :

- **Supabase** (Postgres géré) : la vérité est la base, la sécurité vit dans les
  policies RLS, et le client parle directement au Postgres. Le schéma se versionne
  par migrations SQL.
- **Prisma** : la vérité est `schema.prisma`, les migrations sont générées, et le
  client est typé. La sécurité reste côté serveur : Prisma ne remplace pas RLS.
- **Les deux** : possible, mais alors une seule source de migration. Deux
  générateurs sur la même base produisent une dérive garantie.

```bash
npx prisma migrate status
npx prisma validate
supabase migration list
supabase db diff --linked
```

## Index et plans

Aucune optimisation sans plan avant/après.

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT ...;
```

```bash
npx prisma studio --help >/dev/null  # l'outil est là, pas dans le chemin chaud
```

- Un `Seq Scan` sur une table de production qui grossit est une dette, pas un
  hasard. Vérifier d'abord si un index existe et s'il est utilisable par la
  requête réelle.
- Mesuré sur 50 000 lignes, filtre `where user_id = 4242` : `Seq Scan` à 8,7 ms
  avant index, `Index Only Scan` à 0,33 ms après, soit 27 fois moins. Le nombre
  de lignes lues passe de 50 000 à 10.
- **L'ordre des colonnes décide, pas la présence de l'index.** Le même index
  composite `(user_id, status)` interrogé sur `status` seul lit tout l'index
  (16 666 lignes, 17,6 ms) : la première colonne absente du prédicat rend
  l'index inutile pour filtrer. Un index sur `(status, user_id)` serait le bon
  pour cette requête-là.
- Index sur les clés étrangères **et** sur les colonnes de filtre réelles. Un
  index sur une colonne jamais filtrée coûte de l'écriture pour rien.
- Index composite : l'ordre des colonnes suit l'usage (égalité d'abord, plage
  ensuite).
- Un index partiel (`WHERE deleted_at IS NULL`) quand la requête exclut toujours
  la même catégorie de lignes.

## Pagination

- `OFFSET` grandit en coût à mesure que la page avance. Au-delà de quelques
  milliers de lignes, passer en pagination par curseur (clé de tri + `WHERE (a,b)
  > (?,?)`).
- Mesuré sur 50 000 lignes : `offset 40000 limit 10` coûte 25,8 ms, le même
  saut par curseur (`where id > 40000 order by id limit 10`) coûte 0,11 ms.
  L'écart n'est pas une constante, il grandit avec l'offset.
- Toute liste exposée publiquement a un ordre total et stable, sinon la pagination
  duplique ou saute des lignes.

## RLS Supabase : ce qui se rate le plus

- RLS n'est **pas** actif par défaut sur une table nouvellement créée : l'activer
  explicitement dans la même migration.
- **RLS ne sert à rien sans `GRANT`.** Mesuré : sans `grant select ... to
  app_user`, la requête renvoie `permission denied for table orders` (code
  42501), pas un résultat vide. Le privilège se donne, puis la policy filtre.
- Une table avec RLS actif et aucune policy renvoie **zéro ligne, sans erreur**.
  Mesuré. C'est un silence, pas un diagnostic : vérifier sous un rôle réel, sinon
  on conclut « ça marche » sur une table qui ne renvoie jamais rien.
- **Une `UPDATE` sans policy `UPDATE` modifie zéro ligne, sans erreur.** Mesuré :
  `affected_rows = 0`, aucune exception, la ligne est restée intacte. Un
  formulaire qui « enregistre » peut donc mentir en silence. Compter les lignes
  affectées et refuser quand le compte est nul.
- `using (true)` sur une table de données personnelles équivaut à la rendre
  publique. Chaque policy s'écrit pour un rôle et une opération précis.
- `auth.uid()` en policy, jamais un identifiant passé en paramètre depuis le
  client.
- Une fonction `security definer` contourne RLS : mesuré, elle renvoie 4 lignes
  là où l'appelant n'en voit que 2. Elle doit fixer `set search_path = ''` et
  qualifier chaque nom de table — vérifié : sans qualification, l'appel échoue en
  `42P01 relation "orders" does not exist`. Une fonction definer non qualifiée ou
  non autorisée est un chemin d'escalade de privilèges, pas un raccourci.

```sql
alter table public.orders enable row level security;

create policy "orders_select_own" on public.orders
  for select to authenticated
  using (user_id = (select auth.uid()));
```

## Prisma : la CLI a changé, et c'est un piège

Vérifier la version **avant** de taper une commande. Mesuré le 2026-11-29 :

- `prisma@latest` installe une **release candidate de la v8** (`8.0.0-rc.x`). Sa
  CLI est restructurée : `prisma orm init`, `prisma db`, `prisma migration`,
  `prisma contract`. Le `prisma migrate dev` classique n'y est plus.
- La **v7 stable** (`prisma@7`) garde la CLI classique mais change trois choses :
  - la configuration vit dans `prisma7.config.ts`, chargée automatiquement ;
  - `datasource db` ne porte plus d'`url`, elle vient de la config ;
  - le client exige un **driver adapter** : `@prisma/adapter-better-sqlite3`
    exporte `PrismaBetterSqlite3` (attention à la casse du nom).

```bash
npx prisma --version
npx prisma migrate status
npx prisma migrate deploy      # production, jamais migrate dev
```

## Prisma : les pièges qui coûtent des requêtes

Mesuré sur 20 utilisateurs et 40 commandes :

| Forme | Requêtes | Octets renvoyés |
|---|---|---|
| boucle `findMany` par utilisateur | **20** | 40 lignes |
| `findMany` avec `userId: { in: ids }` | **1** | 40 lignes |
| `include: { orders: true }` | 2 | 2 835 |
| `select` ciblé | 2 | **1 302** |

- Une boucle d'appels par identifiant est un N+1 : 20 requêtes au lieu d'une.
  Regrouper par `in` puis répartir en mémoire.
- `select` explicite renvoie 54 % de moins que `include` sur le même jeu : la
  différence est faite des colonnes inutiles, et elle grandit avec les `text`.
- `$transaction` interactif annule bien tout : mesuré, une exception au milieu
  laisse le compte inchangé (40 avant, 40 après). Réserver le mode interactif à
  la logique conditionnelle ; pour des écritures indépendantes, passer un tableau
  d'opérations, qui tient moins longtemps une connexion.
- Pooling : derrière PgBouncer ou Supavisor, le client Prisma porte
  `?pgbouncer=true&connection_limit=1`. Sans cela, les connexions s'épuisent au
  premier pic. Non mesuré ici : aucun pooler disponible sur le poste de test.

## Migrations

- Une migration appliquée ne se réécrit pas. Corriger par une nouvelle migration.
- Migration destructive (drop de colonne, changement de type) : sauvegarde
  vérifiée et déploiement en deux temps, jamais dans la même fenêtre que le code
  qui lisait l'ancienne colonne.
- En production, `migrate deploy` (jamais `migrate dev`, qui peut réinitialiser).

```bash
npx prisma migrate deploy
```

## Preuve avant de dire « c'est fait »

```bash
npx prisma validate
npx prisma migrate status
supabase db diff --linked
psql "$DATABASE_URL" -c 'EXPLAIN (ANALYZE, BUFFERS) <requête>;'
```

Un avant/après de plan, avec le nombre de lignes lues, est la seule preuve
acceptable qu'un index sert à quelque chose.

Les règles RLS de cette skill ont été exécutées le 2026-11-29 sur un Postgres 17
réel (PGlite) : `permission denied` sans `GRANT`, 2 lignes visibles sur 4 avec
policy, 0 ligne sur une table sans policy, `affected_rows = 0` sur une `UPDATE`
sans policy `UPDATE`, échec `42P01` sur un nom non qualifié en `search_path`
vide, et fonction definer voyant 4 lignes là où l'appelant en voit 2.

## Quand ne pas utiliser cette skill

- Client et authentification Supabase (sessions, SSR, Edge Functions) :
  `novahiz-supabase`.
- Postgres nu, réglages serveur, réplication : `novahiz-postgres`.
- Modèle métier et découpage applicatif : `novahiz-plan` d'abord.
