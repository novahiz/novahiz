---
name: novahiz-studio-templates
description: |
  Motion-guide catalogue for novahiz-studio: 287 imported OpenMotion motion.md guides
  searched and read through novahiz_studio_template_list and novahiz_studio_template_get,
  or attached to a new studio project with project_create templateId.
  Use when looking for a visual reference or motion pattern (3D grid, chart reveal, launch
  sequence, vertical promo), when deciding how to structure a composition, or when the user
  asks what templates the studio has.
  Triggers on: motion guide, template catalogue, studio template, motion.md, "quels templates",
  "une reference de motion", look for a video style, catalogue de templates.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-studio-templates

The studio carries 287 motion guides imported from the Apache-2.0 OpenMotion repository (commit `056d885`, `library/templates/catalog`), stored as text under `mcp/novahiz-studio/library/motion-guides/`.

## What is there, exactly

| Present | Absent on purpose |
| --- | --- |
| `motion.md` per template (spec text, demo blocks, parameters) | `source/assets/**` (reference footage, brand logos, screenshots, fonts) |
| `TEMPLATE.md` per template (summary, links, acknowledgements) | `source/demos/**`, `preview.html`, compiled HTML/CSS/JS |
| `catalog.json` (id, title, summary, style, use case, canvas, fps, duration, source URL) | the original visual rendition |

The licence line is reproduced in `catalog.json`:

> Reference footage, brands, screenshots and fonts retain their original rights; the repository license does not relicense them.

So: read the guides for motion ideas and structure. Never claim a template was rendered, instantiated or reproduced from this store. To create a project that carries a guide as reference, call `novahiz_studio_project_create {templateId}`, which writes `references/<templateId>.md` into the project; the project itself starts from the minimal valid composition.

## Finding a guide

```
novahiz_studio_template_list {query: "kinetic typography", limit: 10}
novahiz_studio_template_list {useCase: "Product launch", limit: 10}
novahiz_studio_template_get  {id: "motion-0ad92fd0-b2fb-4885-957c-b71152df15fd"}
```

`query` matches title, summary, style, use case, visual type and tags, case-insensitively. `useCase` matches the promotional use-case field only. The list is sorted by title; `total` is 287 and `matched` is your filter's count.

Each brief entry carries: `id`, `title`, `summary`, `style`, `useCases`, `visual`, `canvas`, `fps`, `durationSeconds`, `sourceUrl`, `category`, `tags`.

## Reading a guide

`novahiz_studio_template_get` returns metadata plus:

- `guide.motion` — the `motion.md` text, capped at 60 000 characters. It contains `motion-demo` JSON blocks: demo ids, parameters (labels, defaults, types such as text/color), presets, and durations. Those refer to demo files that were **not** imported, so treat them as descriptions of the original implementation, not files you can open.
- `guide.template` — the `TEMPLATE.md` text, capped at 20 000 characters.

When you translate a guide into the studio project:

1. Extract the mechanism (what moves, on what timing curve, in which layers), not the branding.
2. Write original HTML/CSS/JS in `compositions/` implementing that mechanism with the user's own content and palette.
3. Keep the project's root `data-width`/`data-height`/`data-fps`/`data-duration` matching what the composition really does.
4. Commit with `novahiz_studio_files_apply`, then render and verify.

## Re-importing or updating the catalogue

The import script is `scripts/import-motion-guides.mjs` in the Novahiz repository:

```
node scripts/import-motion-guides.mjs --from <repo>/library/templates/catalog
```

It copies only `source/motion.md`, `TEMPLATE.md`, `LICENSE-OPENMOTION` and the derived `catalog.json`, and refuses to run without the source `catalog.json`. Re-running it replaces the library directory.

## Common mistakes

| Mistake | Reality |
| --- | --- |
| "I instantiated template X" | No template code is stored; the studio scaffolds its own minimal composition and attaches the guide text. |
| Looking for a preview image | Not stored: images live in the upstream CMS and keep their rights. |
| Assuming English only | Titles/summaries are the English locale; source guides (`motion.md`) are in their original language (often Chinese). |
| Promising the exact look | Guide metadata says "Reference guidance and authored HTML motion examples, not a verified complete Studio project". |
