---
description: Create, list, verify or restore a snapshot of the Novahiz home. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. No arguments: run `novahiz backup list` (kind and file count per snapshot) and `novahiz backup verify --id <newest>`.

3. `create [--note "…"]`: run `novahiz backup create --kind auto-improve --note "…"`. Use `pre-restore` before any restore, `native` only for a deliberate baseline (it is never pruned).

4. `restore <id>`: run it with `--dry-run` first, show what would be written, then require explicit confirmation before `--yes`. Report `needsRebuild` when present and propose `--rebuild`.

5. Never call a snapshot safe without its `verify` result.
