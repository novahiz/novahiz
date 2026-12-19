---
description: Token economy readout: what the session avoided, what was trimmed, what is configured. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. Run `novahiz tokens $ARGUMENTS` (add `--format json` when a number must be reused).

3. Report bytes and estimated tokens avoided by gate refusals and by the skill/memory machinery. It is a magnitude (3.2 bytes per token convention), not an invoice.

4. If `NOVAHIZ_TOKEN_ECONOMY` is unset, remind the user that the trimming plugin stays inert until it is set to `1`, and that a restart is required after changing it.
