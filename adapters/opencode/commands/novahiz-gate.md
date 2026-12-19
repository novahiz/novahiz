---
description: Explain why an edit would be blocked (or allowed) and which skills would unblock it. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. With a file path in `$ARGUMENTS`: run `novahiz gate --tool edit --file <path> --session $OPENCODE_SESSION_ID` and report the verdict: allow/block, missing skills, unmatched required skills, warnings, commit state, reasons.

3. With no arguments: explain the current session state instead: the classification, the roadmap's enforced steps, and the skills already loaded. If a commit exists, show what it waived and why.

4. For each missing skill: give the exact `skill({id:"…"})` call to make, in the order the roadmap wants them.

5. `NOVAHIZ_GATE=off` exists as an escape hatch but is never the fix: the fix is loading the skill, or repairing the index with `novahiz sync`.
