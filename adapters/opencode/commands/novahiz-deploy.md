---
description: Pre-flight a deployment archive and verify the live site afterwards. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The CLI is `<home>/src/cli.ts`.

2. `check <archive...>`: run `novahiz deploy check <archive>` and report every error finding first (`secret`, `traversal`, `symlink-escape`, `self`, `truncated`, `unreadable`), then the warnings, with the uncompressed size next to the archive size.

3. `verify <url...>`: run `novahiz deploy verify <url> --expect-status 200` (add `--expect-body "…"` when a marker matters) and report status, final URL, response time, marker presence and TLS state per URL.

4. With no arguments: ask which archive and which URL, or propose `check` on the newest build archive found in the project.

5. A deployment is verified by what the server returns, never by the upload's exit code. If `check` exits 1, stop and list what must be removed or repackaged before any upload.
