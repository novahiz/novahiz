---
description: Work on a Novahiz Studio video project: create, edit, render, verify. Arguments: $ARGUMENTS
---

1. Locate the Novahiz home: `NOVAHIZ_HOME` if set, otherwise `~/.config/novahiz`. The studio server is `<home>/mcp/novahiz-studio/index.mjs` (MCP id `novahiz-studio`); the CLI entry is `<home>/src/cli.ts`.

2. The `novahiz-studio` MCP server exposes 17 typed tools, one verb per tool (no `action` enum). Every tool accepts `projectRoot`: pass the workspace root explicitly when the shell cwd is not the project root. State lives in `<projectRoot>/.novahiz/studio/<projectId>/`.

3. Map the arguments: with none, call `novahiz_studio_projects_list` and propose the next step. Otherwise pick the matching verbs:
   - create: `novahiz_studio_project_create` (ratio, fps, duration, optional `templateId`)
   - read: `novahiz_studio_project_get`, `novahiz_studio_file_read`, `novahiz_studio_diff`, `novahiz_studio_assets_list`
   - edit: `novahiz_studio_files_apply` with typed ops (`write`, `writeBase64`, `delete`, `rename`, `splice`), `novahiz_studio_asset_import`, `novahiz_studio_version_restore`
   - render: `novahiz_studio_render_start`, `novahiz_studio_render_status`, `novahiz_studio_render_log`, `novahiz_studio_render_cancel`
   - verify: `novahiz_studio_verify_render` (with `extractFrames: true`)
   - guides: `novahiz_studio_template_list`, `novahiz_studio_template_get`
   - health: `novahiz_studio_doctor`

4. Never edit `files/` on disk: every change goes through `novahiz_studio_files_apply` with the `revision` read from `project_get` as `expectRevision`. On `REVISION_CONFLICT`, re-read, re-merge, retry.

5. One render per project: after `render_start`, poll `render_status` until `completed`, `failed` or `cancelled`. A failure is diagnosed from `render_log`, not retried blindly.

6. A finished render is not a good render: run `verify_render` and report `checks`, probe dimensions/fps/duration and the observed black/freeze intervals. Load the `novahiz-studio-verify` skill for the full doctrine.

7. If the studio tools are unavailable, the MCP entry is missing from the live config: say so, point at `opencode.jsonc`, and suggest restarting opencode after the fix.
