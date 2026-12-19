---
name: novahiz-brand-voice
description: |
  Builds and applies a brand voice: tone traits, vocabulary, do and don't
  examples, and a per-channel tone matrix, all derived from real samples of the
  brand's writing. Use when writing or reviewing any customer-facing text, when
  a team's copy sounds inconsistent or generic, or when the user asks to define
  a brand voice, a tone of voice, or style guidelines.
  Triggers on: brand voice, tone of voice, style guide, voice and tone,
  copy consistency, brand personality, editorial guidelines.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-brand-voice: one voice, many tones

A voice is who the brand is; a tone is how it sounds in a given moment. This skill derives both from evidence and turns them into a short, usable guide.

## When to use

- Defining a voice for a new brand or product.
- Auditing inconsistent copy across pages, emails, or social.
- Writing or reviewing any customer-facing text with `novahiz-content-production` or `novahiz-content-editing`.

## Step 1: collect samples

Gather 5 to 15 real pieces the brand already wrote: homepage, a support reply, an email, a post, a legal notice. For each, note the source and the context. If the brand has almost no writing, use the founder's messages and interviews instead, and say so.

## Step 2: analyze what is actually there

For every sample, mark:

| Dimension | Question | Scale |
|---|---|---|
| Formality | Would a friend say it? | casual 1 - 5 formal |
| Warmth | Does it care about the reader? | distant 1 - 5 warm |
| Directness | Does it get to the point? | soft 1 - 5 blunt |
| Humor | Is there a wink? | none 1 - 5 playful |
| Authority | Does it claim expertise? | peer 1 - 5 expert |
| Density | How much per sentence? | airy 1 - 5 dense |

Then list recurring words, sentence lengths, person (we/you/I), and punctuation habits. This is the observed voice, not the desired one; keep both and name the gap.

## Step 2b: choose deliberately

If the user wants a different voice than the observed one, record the decision: what changes, why, and which samples contradict it. A voice guide that ignores how the brand actually writes will not be followed.

## Step 3: name three to five traits

Each trait is a pair, not an adjective alone:

- **Direct, not curt**: short sentences, but always a reason or an offer.
- **Warm, not saccharine**: we say "we're sorry", we do not say "we're SO sorry".
- **Expert, not academic**: we cite the mechanism, not the bibliography.

More than five traits cannot be remembered.

## Step 4: vocabulary

- **Words we use**: the brand's own terms, with a definition when they are jargon.
- **Words we avoid**: hype, filler, and the competitor's vocabulary.
- **Banned patterns**: the AI tells that make copy sound machine-written ("it's not X, it's Y", forced triads, em-dash chains, "in today's fast-paced world").

## Step 5: the tone matrix

The voice stays; the tone adapts. One row per situation:

| Situation | Tone shift | Example line |
|---|---|---|
| Landing page | confident, concrete | |
| Error message | plain, accountable, short | |
| Support reply | warm, specific | |
| Billing email | precise, calm | |
| Launch post | energetic, one idea | |
| Incident notice | sober, factual | |

## Step 6: the guide

```markdown
# Brand voice: <brand>

## In one line
<voice sentence, e.g. "A sharp colleague who explains, never lectures">

## Traits
1. <Trait, not trait>: <what it means in practice>
2. ...

## Vocabulary
Use: ...
Avoid: ...

## Tone by situation
<table from step 5>

## Before / after
| Before (generic) | After (our voice) |
|---|---|
| | |

## Checklist before publishing
- [ ] It sounds like a person, not a press release.
- [ ] Every claim has a reason or a proof.
- [ ] No AI tells from the banned list.
- [ ] The tone matches the situation row.
```

## Quality bar

- Every trait is backed by at least one real sample or an explicit decision.
- The before/after table uses real brand sentences, not invented ones.
- The guide fits on one page; the examples carry the nuance.

## Pitfalls

- A list of adjectives with no examples.
- Defining the desired voice while ignoring the observed one.
- Traits that contradict each other ("bold and cautious").
- A tone matrix copied from another brand.
