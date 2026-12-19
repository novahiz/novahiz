---
name: novahiz-marketing-strategy
description: |
  Turns business facts into a defensible marketing strategy: positioning,
  messaging hierarchy, audience segments and channel priorities, each backed by
  evidence you collected. Use when planning a launch, repositioning a product,
  writing a marketing plan, choosing channels, or when the user asks "who is
  this for", "why would they choose us", or "where do we start".
  Triggers on: positioning, ICP, go-to-market, GTM, marketing plan, segment,
  value proposition, channel strategy, brand strategy.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-marketing-strategy: positioning before tactics

A strategy that starts with tactics ("we should do TikTok") is a wish. This skill produces a strategy that starts with facts, makes one clear bet, and says how the bet will be measured.

## When to use

- A product, service or launch needs positioning, a target segment, or a channel plan.
- The user asks for a marketing plan, an ICP, a value proposition, or a go-to-market.
- An existing strategy must be challenged: it is vague, copied from a competitor, or unsupported by evidence.

Do not use it to write copy (see `novahiz-brand-voice` and `novahiz-content-production`) or to run ads (`novahiz-paid-media`).

## Step 1: collect facts, not opinions

Fill this table before proposing anything. Every row needs a source: a user, a number, a document, or an observation. Write `unknown` when nobody knows, and treat it as the first research task.

| Fact | Where it comes from | Value |
|---|---|---|
| What the product literally does | product, demo | |
| Who buys today, and who uses it | sales, support | |
| What they used before (alternatives) | interviews, reviews | |
| Why they switched, in their words | interviews, reviews | |
| What it costs to serve and acquire | finance, ads | |
| Constraints: budget, team, time | the user | |

Alternatives include "a spreadsheet", "an intern", "doing nothing". A competitor list that only names companies misses the real choice.

## Step 2: positioning

Answer five questions in order. Each answer must be traceable to Step 1.

1. **Alternatives**: what would the customer do without us?
2. **Unique attributes**: what can we do that the alternatives cannot?
3. **Value**: what does each attribute make possible for the customer? (attribute to benefit, never a feature list)
4. **Best-fit customer**: who cares most about that value? Describe them by situation and job, not by age or job title alone.
5. **Market category**: which frame makes our value obvious? Name the category we compete in, or the new one we define.

Then write one positioning sentence:

> For <best-fit customer> who <situation>, <product> is the <category> that <value>, unlike <alternative>, because <unique attribute>.

A positioning statement that survives when you swap in a competitor's name is not positioning.

## Step 3: messaging hierarchy

- **Promise** (one line): the value in the customer's words.
- **Three pillars**: each a proof-backed theme, with the proof (a number, a case, a mechanism).
- **Objection handling**: the three reasons people say no, and the honest answer to each.
- **Lexicon**: words we own, words we avoid.

## Step 4: channel fit

Score each candidate channel from 1 to 5 on: where the audience already is, what the channel costs, how fast it can produce signal, and whether it compounds. Pick at most two for the first cycle. A solo founder with a 90-day horizon does not start with five channels.

## Step 5: the plan

```markdown
# Marketing plan: <product> - <period>

## The bet
<one sentence: the audience, the promise, the channel, the result expected>

## Evidence
<table from step 1, with sources>

## Positioning
<the sentence, plus the category choice and what it implies>

## Message
<promise, pillars with proofs, objections>

## Channels
<the two chosen, why, what each one must prove, cost per month>

## Milestones
| Date | Milestone | Proof |
|------|-----------|-------|
| | | |

## Risks
<what could make the bet wrong, and the earliest signal that would show it>

## Measurement
<three metrics max, with their baseline and target>
```

## Quality bar

- Every claim has a source or is marked as a hypothesis.
- One bet, not a list of everything possible.
- The plan names what it will stop doing if the bet fails.
- Numbers carry a unit and a date.

## Pitfalls

- Copying a competitor's positioning and changing the logo.
- Segmenting by demographics when the purchase is driven by a situation.
- Choosing channels by hype rather than by where the audience already is.
- A plan with no stop condition.
- Treating "everyone" as an audience.
