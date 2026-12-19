---
description: Append or read the structured PROGRESS.md of the project. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. No arguments: run `novahiz progress show --tail 20`.

3. `append <text>`: run `novahiz progress append --kind <decision|todo|note|blocker> --text "<text>"` (default kind: `note`). One dated line; an identical retry is idempotent and is not written twice.

4. `show [--tail N]`: print the last entries.

5. Keep entries factual: what changed, what was proven, what is blocked, the next action. Never write a progress line for work you did not do.
