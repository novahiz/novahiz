---
description: Reload the real session state after a restart (skills, classification, task, todos, claims, evidence). Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. Run `novahiz resume --session $OPENCODE_SESSION_ID` (installed launcher first, else `node src/cli.ts resume --session $OPENCODE_SESSION_ID` from the home). Pass `$ARGUMENTS` through when it carries `--root` or an explicit `--session`.

3. Report, in this order: recorded skills, classification (categories and primary), active task and open todos, claims held, recent evidence, and the other sessions live on the project.

4. If the payload says `session: null`, say it plainly: nothing was recorded for that id. Propose `novahiz stats` or `/novahiz-status` instead of inventing state.

5. Never claim to have restored something the payload does not contain.
