---
description: Classify a text like the prompt hook does: categories, primary, required skills, roadmap. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. Run `novahiz classify "$ARGUMENTS"` (quote the text). With no arguments, ask for the text instead of classifying an empty string.

3. Present: each category with its score, confidence and margin; the primary category; the tier; required vs enforced skills; the providers; and the roadmap steps with their kind.

4. Say it when confidence is low or the margin is thin: that is exactly what forces a clarification question before a plan locks.

5. Do not treat the classification as a verdict on the work: it routes skills, nothing else.
