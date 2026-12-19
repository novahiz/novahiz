---
description: End-of-task learning draft: what is worth remembering from this session, read-only. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. Run `novahiz learn --session $OPENCODE_SESSION_ID` (read-only, it never writes memory).

3. Present the lessons it derives: a skill that blocked repeatedly, failed evidence, tasks left open, held claims, a roadmap that blocked far more than it allowed.

4. For each lesson, propose the exact global-memory command with its section (`journal`, `preferences`, `profile` or `projects`).

5. Write only the lessons the user keeps: `novahiz memory global write --section <section> --text "<lesson>"`. An unreviewed lesson is noise the next session would trust.
