---
description: Snapshot, diff or restore the SQLite ledger. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. No arguments: run `novahiz snap status` and `novahiz snap list` (newest first), summarized.

3. `save <message>`: run `novahiz snap save -m "<message>"`.

4. `diff <id>`: run `novahiz snap diff <id> current` and explain the row-level changes.

5. `restore <id>`: show the diff first, then ask for explicit confirmation before `novahiz snap restore <id> --force`. Never restore without a saved backup and a confirmed diff.

6. `verify` or `prune`: run them and report the object hash result. Every subcommand accepts `--json`.
