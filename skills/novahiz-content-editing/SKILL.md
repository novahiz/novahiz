---
name: novahiz-content-editing
description: |
  Edits existing content without rewriting it from scratch: tightens prose,
  removes AI tells and filler, checks facts and links, fixes structure, and
  produces a before/after diff with a reason per change. Use when a draft needs
  a review, when text sounds machine-written, or when the user asks to improve
  or proofread a piece.
  Triggers on: edit this, proofread, tighten, humanize, remove AI tells, review
  my draft, copy edit, fact check.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-content-editing: cut, verify, keep the voice

Editing is a decision per line: keep, cut, or change, with a reason. This skill runs seven passes, from the biggest to the smallest, and never rewrites a piece it was asked to edit.

## When to use

- A draft exists and needs to be better.
- A text smells machine-written.
- Before publishing a piece written by anyone, including you.

For writing a piece from a brief, use `novahiz-content-production`.

## The seven passes, in order

1. **Promise**: does the piece deliver what the title says? If not, fix the title or the body, not one sentence.
2. **Structure**: are the H2 in the reader's order? Anything out of place, duplicated, or missing?
3. **Argument**: is every claim supported? Where is the proof missing, add it or cut the claim.
4. **Fact and link check**: numbers, dates, names, commands, and every link (open it, or say you could not).
5. **Prose**: cut filler, passive voice with no reason, adverb crutches, sentences doing two jobs.
6. **AI tells**: remove the patterns below.
7. **Line edit**: grammar, punctuation, consistency of terms, style guide.

## The AI tells list

- "It's not X, it's Y" used as a rhythm instead of an argument.
- Forced triads (three items everywhere).
- Em-dash chains and semicolon soup.
- Inflated significance: "marks a pivotal moment", "in today's landscape".
- Empty summaries that restate the intro.
- Vocabulary inflation: leverage, robust, seamless, delve, realm, harness as a verb.
- Rhetorical questions as headings.
- Hedging that hides a missing fact ("it can be argued that").

## Rules

- Keep the author's voice; if the voice is unclear, say so and propose two options.
- Change one thing per reason, and log it.
- Never invent a fact to fill a gap: mark it `[à vérifier]`.
- Preserve meaning: an edit that changes the claim needs the author's decision.
- Quote the original when you propose a rewrite of a whole block.

## Output format

```markdown
# Edit: <file or title>

## Verdict
<what the piece is, what it promises, whether it delivers>

## Changes
| # | Pass | Before | After | Why |
|---|---|---|---|---|

## Open questions
<claims to verify, author decisions needed>

## Edited text
<the full edited piece>
```

## Quality bar

- Every change has a reason a reader could disagree with.
- The edited piece is shorter unless length was the point.
- The facts were checked, and the ones that were not are named.

## Pitfalls

- Rewriting everything, losing the author.
- Correcting style while leaving a false claim.
- Deleting a section because it is imperfect instead of fixing it.
- Passing a link check by assuming links work.
