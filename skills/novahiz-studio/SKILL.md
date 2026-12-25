---
name: novahiz-studio
description: |
  Novahiz Studio: versioned HyperFrames video projects under <projectRoot>/.novahiz/studio,
  driven by the novahiz-studio MCP server (23 typed tools, no cloud, no queue server).
  Covers project creation, atomic file ops, revision locks, version restore, diff,
  asset import, adaptive production-complete video brief, reference frame extraction
  and style skills, pre-render preflight, render jobs, cancellation and verification handoff.
  Use when building or editing a studio video project, when the request mentions
  novahiz_studio_* tools, .novahiz/studio, "versionner la video", "annuler le rendu",
  or a render job that must be tracked and verified.
  Triggers on: novahiz studio, novahiz_studio_, .novahiz/studio, render job, cancel render,
  version restore, project diff, timeline project, "studio video project".
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-studio

Operate the Novahiz Studio MCP server (`novahiz-studio`, stdio). Every tool is typed and verb-scoped: no `action` enum, one tool per operation. State lives on disk in `<projectRoot>/.novahiz/studio/<projectId>/`; there is no database, no cloud, no daemon.

## Ground rules

1. **Project root.** Every tool takes an optional `projectRoot`. Omit it and the server uses its working directory (the session workspace). Pass it explicitly when the shell cwd is not the project root.
2. **Commit, never just edit files on disk.** The materialised `files/` directory is derived from the object store. Editing it directly is drift: use `novahiz_studio_files_apply` or `novahiz_studio_asset_import`, which stage, validate and commit all-or-nothing.
3. **Optimistic lock.** Read `revision` from `novahiz_studio_project_get`, pass it as `expectRevision`. A `REVISION_CONFLICT` means somebody committed first: re-read, re-merge, retry. Never drop the lock to "make it go through".
4. **One render per project.** `novahiz_studio_render_start` refuses with `JOB_IN_PROGRESS` while a job is non-terminal. Poll `novahiz_studio_render_status`, never spawn a second render in parallel.
5. **Renderer is fixed.** The server drives the HyperFrames CLI pinned to `0.10.52` (`novahiz_studio_doctor` reports the resolved CLI and browser). Do not shell out to `hyperframes render` yourself when a studio project is involved. Cancellation is `novahiz_studio_render_cancel`: it kills the whole child tree; on Windows a plain kill would leave ffmpeg and the browser running.

## Workflow

```
1. novahiz_studio_project_create    {projectId, title, ratio, fps, duration, templateId?}
2. novahiz_studio_brief_start       {projectId}   # production-complete interview + follow-ups
   novahiz_studio_brief_answer      {projectId, questionId, answer}
   novahiz_studio_brief_get         {projectId}   # signed one-page brief when ready
3. novahiz_studio_reference_frames  {projectId, sourcePath|sourceUrl, rightsConfirmed?}
   novahiz_studio_style_save        {projectId, styleName, ...}
4. novahiz_studio_project_get       -> revision, files, versions, recentJobs
5. novahiz_studio_files_apply       {ops, expectRevision, summary}
6. novahiz_studio_preflight         {projectId}   # read-only checks; render_start also runs them
7. novahiz_studio_render_start      {quality: draft|looks|delivery}
8. novahiz_studio_render_status     {jobId}   (poll until completed|failed|cancelled)
9. novahiz_studio_verify_render     {jobId, extractFrames:true}   # or load novahiz-studio-verify
```

For reference-based work, load `novahiz-creative-direction` and delegate to the
`creative-director` subagent. The brief starts with the full production set and
adds pointed follow-ups for vague adjectives, references, live shooting, 3D, UI
capture and fixed budgets. Reference frames (20-30) and style drafts live outside
`files/` so they never pollute the composition tree.

Quality guide: `draft` while iterating, `looks` for a review copy, `delivery` for the final. Only start a `delivery` render after the user approved what the preview shows.

## Preflight before a render

`novahiz_studio_preflight` is read-only and checks that the committed `index.html` carries `data-width`, `data-height`, `data-fps` and `data-duration` consistent with project metadata, that every referenced asset exists in the committed tree, and that a 3D composition signals the `novahiz-threejs` doctrine plus its version layer. `novahiz_studio_render_start` runs it and refuses with `PREFLIGHT_FAILED` on blocking errors; warnings stay advisory.

## Ops accepted by `novahiz_studio_files_apply`

| op | shape | notes |
| --- | --- | --- |
| `write` | `{op:"write", path, content}` | UTF-8 string file, any text asset |
| `writeBase64` | `{op:"writeBase64", path, contentBase64}` | decoded to bytes before staging; symbol/font or binary fixture |
| `delete` | `{op:"delete", path}` | file must exist in head |
| `rename` | `{op:"rename", from, to}` | target must not exist |
| `splice` | `{op:"splice", path, splices:[[offset, deleteBytes, insert]]}` | byte offsets, strictly increasing, no UTF-8 boundary split |

A batch is validated in full before any object is written, and the commit writes one version only. If any op fails, the head version is unchanged and no partial state exists.

## Project anatomy (HyperFrames)

- `index.html` carries the composition root with `data-composition-id`, `data-width`, `data-height`, `data-fps`, `data-duration`.
- `compositions/*.css`, `compositions/*.js` hold styling and timeline code.
- `hyperframes.json` points at the composition directories.
- `assets/` holds imported media (content-addressed by sha256 in the store).

Keep `data-width`/`data-height`/`data-fps`/`data-duration` on the root in sync with your project metadata: `novahiz_studio_verify_render` compares the rendered file to them.

## Errors you will meet

| code | meaning | action |
| --- | --- | --- |
| `PROJECT_EXISTS` / `PROJECT_NOT_FOUND` | id collision or typo | list with `novahiz_studio_projects_list` |
| `REVISION_CONFLICT` | head moved | re-read `revision` and retry |
| `FILE_NOT_FOUND` / `FILE_EXISTS` | op targets a path that is absent / taken | read the file list first |
| `INVALID_OP` | malformed op or splice out of range / splitting UTF-8 | fix the op, nothing was committed |
| `JOB_IN_PROGRESS` | a job is still running/cancelled not yet observed | status, wait or cancel |
| `PREFLIGHT_FAILED` | composition root metadata or asset references disagree with the project | run `novahiz_studio_preflight`, fix the committed tree, retry |
| `JOB_LOST` | the previous server process died mid-job; the job was closed as failed | start a new render |
| `RENDER_FAILED` | hyperframes exited non-zero; see `novahiz_studio_render_log` | read the log tail |
| `MIME_MISMATCH` / `UNSUPPORTED_ASSET_TYPE` | asset rejected before storage | fix file or extension |
| `RIGHTS_NOT_CONFIRMED` | reference URL requested without confirming analysis rights | set `rightsConfirmed:true` only when the user confirms rights |
| `MISSING_TOOL` | ffmpeg, ffprobe or yt-dlp absent | install the missing tool and retry |
| `INVALID_STYLE_NAME` | styleName is not a valid kebab-case slug | give a lowercase alphanumeric slug |

## Assets

`novahiz_studio_asset_import` takes `path` under `assets/` plus exactly one of `sourcePath` (a local file) or `contentBase64`. Extensions accepted: png, jpg, jpeg, webp, gif, svg, mp4, m4a, mov, webm, mp3, wav, ogg, ttf, otf, woff, woff2, json. Magic bytes are checked against the extension, 32 MB max. An import commits a version like any other edit.

## Reference guides

`novahiz_studio_template_list` / `novahiz_studio_template_get` read the imported motion-guide catalogue. A guide is written reference (and its `motion.md` embeds demo blocks for the original source); it is **not** a runnable project in this store, so never claim you "used the template" to render — say you used it as reference. For the how and the licence line, load `novahiz-studio-templates`.

## What this does NOT do

- No server-side preview: use the pinned HyperFrames CLI preview when the user wants to view it in the browser (`npx --yes hyperframes@0.10.52 preview --background`).
- No text-diff tool: `novahiz_studio_diff` compares paths and hashes; read the old file with `novahiz_studio_file_read {versionId}` when you need the old text.
- No `--docker`, no cloud/Lambda renders: local HyperFrames only.
- A finished job means "file written", not "output is good": verification and visual review are separate (`novahiz-studio-verify`).
