---
description: Inspect, clean or write memory: project slots, global harness memory, vault search. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. No arguments: run `novahiz memory status` and summarize (slot counts, orphans, ghosts, stale lock, pending queue). It is strictly read-only.

3. `clean`, `prune` or `check-docs`: run the subcommand WITHOUT `--apply` first, show the plan as a table, and apply only after explicit confirmation.

4. `search <terms>`: run `novahiz second-memory search "<terms>" --k=5`, then read the best note before quoting it.

5. `write <text>`: append a durable fact with `novahiz memory global write --section journal --text "<text>"` (use `preferences` or `profile` for a lasting trait). Nothing ephemeral.

6. Never put a secret in memory: credentials belong to `novahiz credentials`.
