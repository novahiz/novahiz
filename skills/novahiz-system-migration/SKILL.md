---
name: novahiz-system-migration
description: Plans and executes a migration between systems in a verifiable and reversible way. Handles inventory, capability mapping, data conversion, dual-run, parity testing, cutover, rollback and evidence. Use for any migration between a source and a target system, regardless of vendor: cloud to self-hosted, database to database, auth provider to auth provider, storage to storage, or realtime to polling.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-system-migration

## Objective

Move a running system from a source implementation to a target implementation without silent functional loss, using explicit evidence at each stage.

## Scope boundary

This skill is vendor-neutral. Technology-specific rules belong to technology skills (for example `novahiz-mariadb-backend`), and host-specific constraints belong to host skills (for example `novahiz-o2switch-node-backend`).

## Rules

1. Write the inventory before the design: tables, relationships, identities, policies, files, scheduled jobs, external integrations and failure modes.
2. Build a capability map: each source capability maps to a target capability, an explicit substitute, or an accepted loss. No blank cells.
3. Convert data with a script, never by hand. The script is idempotent and rerunnable.
4. Preserve identity stability: user IDs, foreign keys and references remain consistent or a mapping table is kept.
5. Dual-run when possible: both implementations read the same inputs, outputs are compared before cutover.
6. Write parity tests: authentication, CRUD, authorization, file access, notification delivery and scheduled work.
7. Cutover is one documented moment with a rollback procedure and a backup taken immediately before.
8. Every step records evidence: command, result, timestamp and responsible session.
9. A migration is not done when code compiles; it is done when production traffic uses the target and parity checks pass.

## Procedure

1. Phase 0 — Freeze scope and inventory the source.
2. Phase 1 — Design the target and the capability map.
3. Phase 2 — Implement the target in parallel with the source.
4. Phase 3 — Convert data and verify integrity.
5. Phase 4 — Run parity tests and fix differences.
6. Phase 5 — Cut over, monitor, and keep rollback available for one full business cycle.

## DONE WHEN

- Every source capability has a target or an accepted loss.
- Data conversion is reproducible on a clean target.
- Parity tests pass with recorded output.
- Cutover and rollback procedures are written and tested.
- Production health checks pass after cutover.
