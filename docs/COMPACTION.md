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
below **8 000 tokens** of context (a short session gains nothing).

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

1. on every `session.usage.updated` event, records the usage and asks the
   decision; at the threshold it calls `ctx.session.compact({ sessionID })`
   once (disarmed until usage drops under the re-arm point);
2. in the `compaction` hook, flattens the request messages, builds the handover,
   writes `.novahiz/compactions/<id>.md`, appends its row to `INDEX.md`, and
   queues the resume block in the enforcement block that the next `context`
   hook injects.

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
