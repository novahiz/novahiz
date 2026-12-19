---
name: novahiz-content-repurposing
description: |
  Turns one piece of content into the formats each channel needs: newsletter,
  LinkedIn post, X thread, short video script, carousel, and community answer,
  each rewritten for its platform rather than copy-pasted. Use when distributing a published piece, when the user wants more output from one article, or asks what to post where.
  Triggers on: repurpose, distribute content, turn into thread, LinkedIn post,
  newsletter from article, content atomization, cross-posting.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-content-repurposing: one idea, many shapes

A repurposed piece is not the same text in another box. Each platform has its own contract: length, opening, native format, and what the reader does next.

## When to use

- A piece is published and needs distribution.
- The user wants to get more from existing content.
- Building a consistent presence across channels with limited output.

## Step 1: find the atoms

From the source piece, extract:

- **the thesis** (one sentence),
- **3 to 5 claims** with their proof,
- **1 story or example**,
- **1 number that surprises**,
- **1 actionable tip**,
- **the CTA** (read, subscribe, try, buy).

Each atom can become a post on its own.

## Step 2: the platform contracts

| Channel | Length | Opening | Native element | CTA |
|---|---|---|---|---|
| Newsletter | 300-800 words | a situation, not a summary | one idea developed | read / reply |
| LinkedIn | 600-1300 chars | first 2 lines before "see more" | a personal lesson or a data point | comment / share |
| X thread | 5-10 posts | the promise, not "a thread 🧵" | one idea per post, the number | link at the end |
| Short video script | 30-60 s | hook in 3 s | spoken, visual beats | follow / link in bio |
| Carousel | 6-10 slides | slide 1 = the promise | one idea per slide | save |
| Community answer | 100-300 words | answer the question asked | be useful before linking | link only if allowed |

## Step 3: rewrite, never paste

- The opening is platform-specific: what stops the scroll there is not what stops it elsewhere.
- Keep one idea per unit; if it does not fit, it is two posts.
- Adapt the vocabulary to the audience of the channel, not to yourself.
- Same promise, different proof: a video shows, a thread lists, a newsletter develops.

## Step 4: the distribution plan

```markdown
| Day | Channel | Atom | Format | CTA |
|---|---|---|---|---|
| D | newsletter | thesis | full piece | read |
| D+1 | LinkedIn | number | post | comment |
| D+2 | X | thread | 7 posts | link |
```

One piece spread over a week beats five posts the same day.

## Output format

```markdown
# Repurposing: <source piece>

## Atoms
## Newsletter
## LinkedIn
## X thread
## Short video script
## Distribution plan
```

## Quality bar

- Each variant can be read alone, without the source.
- The tone adapts but the voice stays the brand's (`novahiz-brand-voice`).
- No duplicate text across channels.

## Pitfalls

- Copy-pasting the article with a shorter title.
- Threads that are one sentence per post with no progression.
- Linking everywhere without giving value.
- Repurposing a piece that was not good in the first place.
