# Skill scope policy

## Principle

A skill must remain useful when the surrounding stack changes. Scope is therefore explicit in the directory layout and in the frontmatter description.

## Layout

- `skills/technologies/<technology>/<skill>/SKILL.md` — technology rules that stay true anywhere the technology is used. Example: `novahiz-mariadb-backend`.
- `skills/hosts/<host>/<skill>/SKILL.md` — constraints tied to one hosting provider or runtime environment. Example: `novahiz-o2switch-node-backend`.
- `skills/migration/<skill>/SKILL.md` — vendor-neutral migration method. Example: `novahiz-system-migration`.
- `skills/design/`, `skills/security/`, and other existing domains keep their current layout.

Current state (2026-12-20): the installer copies top-level `skills/<name>/`
entries only, so the scoped subfolders above are not installed. The stale
subfolder copies of the six recovered skills were removed (one name must be
carried by one content); the flat `skills/<name>/` copy is the installed one,
and the scope stays expressed in each frontmatter description.

## Rules

1. A technology skill must not contain host-specific commands, paths or provider names. Put those in a host skill.
2. A host skill must not redefine generic technology rules; it adds constraints to the technology skills already loaded.
3. A migration skill must not name a particular source or target in its core rules. It delegates to technology and host skills.
4. Every new skill must include `evals.json` and pass `scan-skill.py` before integration.
5. After adding or moving a skill, run `novahiz sync` and verify the new name appears in `build/installed-skills.json`.
6. Third-party skills are downloaded to a staging directory outside the installation, never copied directly as active skills. Proprietary skills are written from the research findings.

## Current mapping

| Skill | Scope | Reason |
|---|---|---|
| `novahiz-mariadb-backend` | technology/mariadb | SQL and data-access rules valid on any MariaDB host |
| `novahiz-secure-auth` | technology/auth | Password, session, OTP and role rules independent of provider |
| `novahiz-private-storage` | technology/storage | Private file rules independent of provider |
| `novahiz-o2switch-node-backend` | host/o2switch | Passenger, cPanel, webpack and cron constraints specific to O2switch |
| `novahiz-hosting-deploy` | technology/deploy | Deploy procedure (pre-flight, archive, release, migration, proofs, rollback) valid on any host or panel |
| `novahiz-panel-ops` | technology/panel | Safe operation of a hosting panel (cPanel, Plesk, DirectAdmin, WHM): one change at a time, before value kept, verified after |
| `novahiz-system-migration` | migration/generic | Applies to any source-to-target migration |
