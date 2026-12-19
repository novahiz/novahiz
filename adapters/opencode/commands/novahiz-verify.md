---
description: Run a declared project verification and record the proof (exit code, output tail, duration, hash). Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. Read `.novahiz/verify.json` (written by `novahiz init`) and list the declared names when `$ARGUMENTS` is empty.

3. Run `novahiz verify <name> $ARGUMENTS --session $OPENCODE_SESSION_ID`.

4. Report the verbatim result: exit code, output tail, duration. Exit 0 proves the claim, 1 contradicts it, 3 means the measurement was impossible (say which reason `attribution` gives).

5. Never weaken a test and never edit the command to make it pass: a red verification is the finding.
