---
description: Explore the skill catalog: what a category needs, what a pack contains, what is installed. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. `$ARGUMENTS` empty: run `novahiz skills` and group the installed skills by family.

3. `--category <id>` (or a bare category id): run `novahiz skills --category <id>`, then `novahiz skillpack --category <id>` for the compact map of the pack (purpose plus rules per skill) before loading anything.

4. `search <query>`: run `novahiz catalog "<query>" --limit 8` and rank the hits, saying why each one fits.

5. `roadmap <id>`: run `novahiz roadmap --category <id>` and display steps with their kind and required skills.

6. Close by reminding that the gate still requires the real `skill()` load: the map is for choosing, not for waiving.
