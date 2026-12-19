---
description: Query the workspace code graph: find a symbol, trace its blast radius, map a file or the repo. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. Map the arguments: `find <name>`, `all <ident>`, `trace <symbol> [--depth n]`, `api <file>`, `map`, `status`, `fresh`, `build`. With no arguments, run `novahiz graph status` and propose the queries it enables.

3. Run the subcommand with `--json` when you must reason over the result; keep the human output otherwise.

4. Report declarations with file:line. For `trace`, give the per-hop confidence (`local`, `import`, `unique`, `method`) and flag `uncertain` edges.

5. An ambiguous name returns candidates instead of a guess: present them and ask which one before tracing. Exit 1 means nothing matched: say so, do not retry blindly.
