# Task brief

> Written by the human or lead agent before the task starts. Read by the executing agent at the start of every step. One brief per task. Fill every section; delete nothing.

## TASK

<!-- One sentence. The deliverable in observable terms, not the method. -->

## WHY

<!-- The reason this work exists and what it unblocks. Two or three sentences at most. -->

## CONTEXT YOU WOULD NOT FIND QUICKLY

<!-- Facts that cost real time to rediscover: non-obvious constraints, where state lives, who owns what, known traps. Omit anything a quick search would reveal. -->

## DONE WHEN

<!-- Every criterion is machine-checkable. "Looks right" and "works" are not criteria. Each line names the command that proves it. -->

- [ ] <testable condition> -> prove with: `<command>`
- [ ] <testable condition> -> prove with: `<command>`

Forbidden shortcuts. A task is not done if any of these happened:

- Deleted, disabled, skipped, or weakened tests.
- Hard-coded or fixture output that makes a check pass without exercising the real path.

## AUTONOMY

Four tiers. Classify a decision before acting on it.

- **Act without asking** (local reversible) — changes stay in this workspace and are easy to undo, with no shared state.
- **Act then report** (reversible shared) — touches shared files, branches, or services. Do it, then state it in the report.
- **Ask first** (hard to reverse or external) — deletions, migrations, network writes, credentials, money, third-party state. Wait for an answer.
- **Never** (out of scope, report instead) — do not do it; name it in the report.

Autonomy decisions for this task:

<!-- e.g., "Local test edits: act without asking. Dependency bumps: ask first. Deployment: never." -->

## REPORT FORMAT

Return exactly these four sections.

1. **Changed files** — the path of every file created, edited, or deleted.
2. **Evidence** — for each DONE WHEN item, the command verbatim and its result verbatim. No paraphrase.
3. **Status per item** — one line per DONE WHEN item: `PASS`, `FAIL`, or `NOT VERIFIED`, with a one-line reason.
4. **NOT VERIFIED** — anything you could not check and what blocked it. State it here rather than implying it passed.
