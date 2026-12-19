---
name: novahiz-mariadb-backend
description: Design and implement a MariaDB backend for a Next.js application hosted on O2switch shared hosting, without Supabase. Covers schema design, versioned migrations, the mysql2 driver, parameterized queries, indexes, transactions, backups and parity verification. Use when migrating from Supabase to MariaDB, building an O2switch MariaDB backend, designing MySQL schema for Next.js, replacing Postgres/Supabase, writing mysql2 queries, or converting Supabase SQL migrations to MySQL.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-mariadb-backend

## Objective

Replace the Supabase data layer with a MariaDB/MySQL database hosted at O2switch, with a verifiable migration path and no functional regression.

## Verified facts

- O2switch provides **MariaDB 10.6** (`serverVersion=10.6.x-MariaDB` in cPanel) and PostgreSQL 9.6, which is old and likely to be discontinued. Do not build on PostgreSQL 9.6.
- Shared hosting provides **no Docker, no root, no arbitrary ports**; the backend runs inside the Node.js/Next.js application through Phusion Passenger.
- The recommended Node driver is **mysql2/promise** (pure JavaScript, no native compilation).
- MariaDB has no RLS: every authorization check must live in the server-side data-access layer.

## Rules

1. Never access the database directly from the browser. Use route handlers or server components only.
2. Always use **parameterized queries** (`?`); never concatenate values into SQL.
3. Read the user's role from the database (`profiles.role`), never from a client token.
4. Every user-owned table carries `user_id`, and every query filters by it.
5. Migrations are versioned, idempotent, runnable from a Node script, and recorded in a `schema_migrations` table.
6. Supabase `jsonb` becomes validated `JSON`/`LONGTEXT`; `uuid` becomes `CHAR(36)` with `crypto.randomUUID()`.
7. `gen_random_uuid()` becomes an application-side Node call; `now()` becomes `CURRENT_TIMESTAMP(6)`; `ON CONFLICT` becomes `INSERT ... ON DUPLICATE KEY UPDATE`.
8. Take a `mysqldump` backup before each migration and test restoration.

## Procedure

1. Inventory tables, columns, constraints, indexes, functions, triggers, RLS policies and Storage buckets.
2. Write the MariaDB schema and a data migration script.
3. Write a `query(sql, params, user)` adapter that always applies the ownership filter.
4. Replace Supabase calls with adapter calls, one source file at a time.
5. Compare old and new outputs on a representative query set before switching traffic.
6. Switch environment variables, then monitor errors and query timings.

## DONE WHEN

- `npx tsc --noEmit` → 0.
- Migration is reproducible on an empty database → 0.
- No non-parameterized query (grep the source).
- Isolation test: a user never reads another user's data.
- `mysqldump` restore verified.
