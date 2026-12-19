# Session auto-compaction

Novahiz decides **when** a session should compact from real token usage, and
leaves a traceable handover **every time** a compaction happens.

## Why a threshold, and which one

Research (2026-12-15) converges on triggering by token budget, not by turns or
message count, and well before the window is full:

- 60-70% of the context window is the defensible default: a summary written
  after the model is already degraded is itself degraded
  ([Agent Native](https://www.agentnative.dev/patterns/context-compaction-pattern-for-long-running-agents),
  [Geodocs](https://geodocs.dev/ai-agents/agent-conversation-summarization-spec)).
- Anthropic's threshold compaction defaults to 150k input tokens and describes
  the same trade-off ([Claude docs](https://platform.claude.com/docs/en/build-with-claude/compaction-threshold)).
- Keep the goal and constraints, use a fixed schema rather than prose, merge
  instead of rewriting, keep the recent turns verbatim, and write durable facts
  to files rather than carrying them in the window
  ([Anchored Structured Context Compaction](https://www.agentic-patterns.com/patterns/anchored-structured-context-compaction),
  [Microsoft Agent Framework](https://learn.microsoft.com/en-us/agent-framework/concepts/agents/conversations/compaction)).
- Log every compaction so a later failure can be traced to what the summary
  dropped, instead of being a mystery.

Defaults: compact at **65%** of the context window, re-arm under **40%**, never
below **8 000 tokens** of context (a short session gains nothing), and never
wait past a hard ceiling at **80%**.

Timing is boundary-aware. From 65% to 80% the trigger waits for the end of a
turn (`session.step.ended` with `finish` other than `"tool-calls"`): compacting
while a tool call is in flight would drop the call's own result. At or above
80% the ceiling wins whatever the turn state, so a long tool loop cannot walk
past the window. An event without `finish` (older harness) counts as a
boundary.

## Single trigger owner

Compaction has exactly one automatic trigger: the Novahiz plugin. The
installer writes the OpenCode config block that silences the native one:

```jsonc
"compaction": {
  "auto": false,        // the plugin decides (src/compaction.ts)
  "background": false,  // no speculative summaries from ~50% of the window
  "keep": { "tokens": 15000 }
}
```

- `auto: true` would compact the same window a second time, on the harness's
  own ratio, racing the plugin.
- `background: true` (the harness default) writes summaries starting around
  50% of the window and spends tokens on summaries the compaction never uses.
- `keep.tokens` keeps a verbatim floor of the recent context when a compaction
  runs.
- `reconcileCompactionConfig` (`install/lib.mjs`) adds this block to an
  existing install that lacks it, and replaces the legacy shape written by
  earlier installers (`auto: true`, `prune: true`, `reserved: 10000` — the last
  two are deprecated keys). A block already in V2 form is left untouched; a
  commented JSONC file is reported, never rewritten.

The plugin still works if the native trigger is left on, but the two then
decide independently on the same window.

## How it works

`src/compaction.ts` is the pure core:

| Function | Role |
|---|---|
| `contextTokens` | what occupies the window: `input + cache.read + cache.write` (output and reasoning do not fill the next request) |
| `compactionDecision` | `compact` / `rearm` / `wait` / `unknown`, with a reason |
| `compactionId` | `cmp-<yyyymmdd-hhmmss>-<hash6>`, stable and readable |
| `buildHandover` | fixed schema + summary table + markdown body |
| `renderResumeBlock` | the short block injected after compaction |
| `writeHandover` / `latestHandover` / `readHandoverIndex` | the ledger on disk |

The OpenCode adapter (`adapters/opencode/novahiz-plugin.ts`):

1. on every `session.step.ended` event, records the step's usage and its
   `finish`, then asks the decision; it calls `ctx.session.compact({ sessionID })`
   once per crossing (disarmed until usage drops under the re-arm point). The
   decision is boundary-aware: between `at` and `mustAt` it only compacts when
   the step is not a `"tool-calls"` pause; at `mustAt` the ceiling compacts
   unconditionally. `session.usage.updated`
   is deliberately ignored: it carries the session's cumulative consumption
   (cache included), not the size of the current context, so it would trigger on
   total spend and never re-arm. The cached context limit is dropped on
   `session.model.selected`, so switching model re-sizes the threshold instead of
   keeping the first model's window;
2. in the `compaction` hook, flattens the request messages, builds the handover
   with the **real trigger reason** recorded when the plugin asked for the
   compaction (`65.5% ≥ seuil 65% (131000/200000 tokens)`, `82.5% ≥ plafond 80%`
   …; a manual or external compaction falls back to
   `compaction manuelle ou externe (aucun seuil du plugin franchi)`),
   writes `.novahiz/compactions/<id>.md`, appends its row to `INDEX.md`, and
   queues the resume block in the enforcement block that the next `context`
   hook injects. The block is meant for one model request: a new compaction
   replaces the previous block before appending, and the end of the next step
   drops it from the enforcement block, so a long session never stacks copy
   after copy.

## The handover

```markdown
# Compaction cmp-20261215-045500-3f9a2c

| Champ | Valeur |
|---|---|
| Session | ses_… |
| Raison | 65.5% ≥ seuil 65% (131000/200000 tokens) |
| Messages résumés | 214 |
| Outils | edit 12, bash 8, read 30 |
| Fichiers | 9 |
| Décisions | 4 |
| Restes ouverts | 2 |
| Prochain pas | publier 0.24.2 |

## Décisions
## Fichiers touchés
## Restes ouverts
## Prochain pas
## Ce que ce résumé ne porte pas
```

The last section is the anti-hallucination rule: anything absent from the
summary is gone from the context, so it must be re-read from the cited source
(file, command, previous handover) or asked, never guessed.

## Configuration

| Variable | Default | Effect |
|---|---|---|
| `NOVAHIZ_COMPACTION` | on | `off`/`0`/`false` disables the trigger and the handover |
| `NOVAHIZ_COMPACTION_AT` | `0.65` | trigger ratio (clamped to 5-95%) |
| `NOVAHIZ_COMPACTION_MUST_AT` | `0.8` | hard ceiling: compacts regardless of the turn state, clamped to `[at, 0.95]` |
| `NOVAHIZ_COMPACTION_REARM` | `0.4` | usage must fall under it before another compaction |
| `NOVAHIZ_COMPACTION_MIN_TOKENS` | `8000` | never compact a context smaller than this |

## Honest limits

- The context limit comes from the selected model's `limit.context`; when the
  model is unknown (no model on the session, or a provider that hides it) the
  decision is `unknown` and nothing is triggered.
- Usage is what the provider reported for the last request. A model that does
  not report cache tokens makes the occupancy an underestimate, and the
  threshold errs on the late side.
- The summary itself is the harness's (OpenCode); Novahiz shapes what survives
  around it (handover, ledger, resume block), not the summary text.
- The handover is per session and lives under the project; it is not a
  substitute for the raw transcript, which stays in the harness database.

## Automatic resume after compaction

A compaction triggered by the threshold must not end the turn: the work in
progress continues. When the automatic trigger requests a compaction, the
adapter marks the session; the `compaction` hook consumes that marker after
writing the handover, then sends a resume prompt (`ctx.session.prompt`,
`delivery: "steer"`): `steer` injects the message into the running turn at its
next step, while `queue` would hold it until the turn is over (observed: the
resume sat pending until the end of the task).

- it continues the task in progress (`Task in progress: …`, the last real
  prompt),
- it points at the handover on disk and at the next known step,
- it forbids restarting the task, re-asking what is decided, and guessing what
  the summary does not carry.

```
threshold ─▶ session.compact() ─▶ compaction hook ─▶ handover written
                                                        │
                                    resume marker set by the trigger
                                                        ▼
                             ctx.session.prompt({ delivery: "steer",
                               text: "[Novahiz resume] …" })
                                                        │
                                                        ▼
                             the session continues the same task
```

Guards:

- only an **automatic** compaction resumes; a manual `/compact` sends nothing;
- the resume prompt carries `[Novahiz resume]`: the `prompt` hook recognizes it
  and **keeps the previous classification** instead of re-classifying a
  synthetic sentence (which would relax the gate mid-task);
- a per-task budget (`NOVAHIZ_COMPACTION_RESUME_MAX`, default 2), reset by the
  next real user prompt, so a compaction → resume → compaction loop cannot spin;
- the prompt is sent 250 ms after the hook returns, so admission never runs
  while the compaction holds the session.

| Variable | Default | Effect |
|---|---|---|
| `NOVAHIZ_COMPACTION_RESUME` | on | `off`/`0`/`false` disables the automatic resume |
| `NOVAHIZ_COMPACTION_RESUME_MAX` | `2` | resumes per task before handing control back |

The pure logic (`RESUME_MARKER`, `buildResumePrompt`) lives in
`src/compaction.ts` and is tested in `tests/compaction.test.ts`; the adapter only
keeps per-session state and calls the harness. What the harness does with the
queued prompt is its own contract: the local proof stops at the core tests.
