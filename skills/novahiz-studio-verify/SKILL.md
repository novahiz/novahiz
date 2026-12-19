---
name: novahiz-studio-verify
description: |
  Verification of a novahiz-studio rendered video through novahiz_studio_verify_render:
  ffprobe facts, full ffmpeg decode, dimensions/fps/duration against the composition,
  freeze and black interval observations, and frame extraction for visual review.
  Use after a render job completes, before telling the user a video is ready, or when
  a render looks wrong (wrong size, wrong duration, black frames, frozen picture).
  Triggers on: verify render, check rendered video, ffprobe output, "le rendu est-il bon",
  black frames, frozen video, render verification, livrable video.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-studio-verify

`novahiz_studio_verify_render` is the only proof that a studio render is usable. A job in state `completed` only means the CLI exited 0 and wrote a non-empty file. This tool checks the file itself.

## Call shape

```
novahiz_studio_verify_render {projectId, jobId?, extractFrames?: true}
```

`jobId` defaults to the most recent completed render job. `extractFrames: true` writes three PNG stills (10 %, 50 %, 90 % of the duration) under `.novahiz/studio/<projectId>/renders/<jobId>/` and returns their paths.

## What the report proves

| field | pass condition |
| --- | --- |
| `probe` | ffprobe found a video stream: `width`, `height`, `fps`, `codec`, `duration`, `frames`, `hasAudio` |
| `checks.nonEmpty` | the mp4 is larger than 0 bytes |
| `checks.decode` | `ffmpeg -v error -i file -f null -` exits 0 with an empty error log (whole file decoded, not just the header) |
| `checks.width` / `checks.height` | ffprobe dimensions equal `data-width` / `data-height` on the composition root in `index.html` |
| `checks.fps` | within 0.5 fps of `data-fps` |
| `checks.duration` | within max(0.1 s, 1 frame) of `data-duration` |
| `pass` | no check is `false` |

`checks.*` is `null` when the composition root does not declare the attribute: that is "not compared", not "passed". Fix the composition or the expectation — do not report `null` as success.

## What the report observes but never judges

`intervals.black` and `intervals.freeze` come from ffmpeg `blackdetect` (d ≥ 0.5 s, pix_th = 0.10) and `freezedetect` (d ≥ 1 s, n = −50 dB). A dark title card, a static end frame, or a deliberate hold trigger them. Decide from the brief and the extracted frames whether the interval is intended; inspect a frame before calling a black or frozen interval a defect.

## Procedure after a completed render

1. `novahiz_studio_verify_render {projectId, jobId, extractFrames: true}`
2. Read `pass` and `failedChecks`. If `pass` is false, fix the cause and re-render: wrong size/fps/duration points at the composition root attributes or the project metadata (`ratio`, `fps`, `duration`); `decode=false` points at the codec/bitrate or a truncated file.
3. Look at the extracted frames (`read` the PNG paths). The check cannot judge composition, text legibility or brand content — you must look.
4. For a `delivery` render, also confirm the frames show the latest version: compare the job's `versionId` with `novahiz_studio_project_get` head.
5. In the final report, quote the `probe` numbers and the check results verbatim.

## Limits

- No audio check: `hasAudio` is reported, loudness is not measured. Use `ffmpeg` loudness filters when sound matters.
- No subtitle or caption inspection.
- No creative judgement: no check here says the video looks good. The "verify" skill in the broader Novahiz sense (`novahiz-converge`, `ffmpeg-skill` QC) still applies when the deliverable is larger than one project.
- A cancelled or failed job has no file to verify; check the job state first.
