---
name: novahiz-growth-ops
description: |
  Sets up the measurement and experiment system behind growth work: north-star
  metric, funnel definition, event tracking plan, attribution choice, and a
  weekly experiment cadence. Use when metrics disagree, when a funnel needs
  instrumenting, when deciding what to test next, or when the user asks how to
  measure a channel, prove a campaign worked, or read a dashboard honestly.
  Triggers on: analytics, tracking plan, funnel, attribution, A/B test,
  experiment, north star, KPI, dashboard, UTM, conversion tracking.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-growth-ops: measure, then decide

Growth work fails in two ways: nobody measured it, or everyone measured something different. This skill produces one metric tree, one tracking plan, and one decision cadence.

## When to use

- A funnel, campaign or channel needs measurement.
- Two dashboards disagree, or a number cannot be explained.
- The team wants to run experiments but does not know what to test or when to trust a result.

For writing the experiment copy, use `novahiz-content-production`; for ad platform specifics, `novahiz-paid-media`.

## Step 1: the metric tree

Pick one **north star** that reflects delivered value (not vanity), then the inputs that move it:

```
north star: <value delivered, e.g. weekly active teams>
├─ acquisition: <new qualified accounts / week>
├─ activation:  <first value moment within X days>
├─ retention:   <week-4 retained accounts>
└─ monetization: <paid conversion, expansion>
```

Each node needs: definition, formula, source, owner, and today's value. A metric without a formula is a mood.

## Step 2: the event tracking plan

One row per event, named in one convention (`object_action`, past tense, snake_case):

| Event | Trigger | Properties | Destination | Purpose |
|---|---|---|---|---|
| `signup_completed` | account created | plan, source | GA4, warehouse | acquisition |
| `report_exported` | file downloaded | format, lines | warehouse | activation |

Rules:

- Track the action, not the click. A button that opens a modal is not an activation.
- Every event has an owner and a reason tied to the metric tree.
- UTMs are lowercase, hyphenated, and stable: `utm_source=newsletter&utm_medium=email&utm_campaign=launch-q1`.
- Server-side events for anything that matters for money; client-side alone loses 5 to 20 percent to blockers.
- One test event per destination before release, checked in the platform's debug view.

## Step 3: attribution, chosen honestly

No model is true; each is a lens.

| Model | What it credits | Use when |
|---|---|---|
| Last click | the final touch | short cycles, direct response |
| First click | the discovery | brand and content bets |
| Linear | every touch equally | long B2B cycles |
| Position-based | first and last | mixed motions |
| Incrementality test | the lift caused | the only model that proves a channel works |

Report at least two views (platform and first-party), say which one you trust and why, and never add numbers from different models.

## Step 4: experiments that can conclude

For each test, before running it:

- **Hypothesis**: "If we <change>, then <metric> moves by <amount>, because <mechanism>."
- **Unit and sample**: the randomization unit (user? team?), the minimum detectable effect, the required sample and duration computed from the baseline rate.
- **Decision rule**: what result makes us ship, kill, or iterate.
- **Guardrails**: the metrics that must not degrade.
- **One change**: if two things change, the result explains neither.

Read results only when the planned sample is reached. Peeking at the data and stopping when it looks good inflates false positives.

## Step 5: the cadence

```markdown
## Weekly review (30 min)
1. Metric tree: each node vs last week, one line of explanation for any move > 10%.
2. Experiment ledger: running, concluded, decision taken.
3. One question to answer next week.
```

Keep an experiment ledger:

| ID | Hypothesis | Start | End | Result | Decision | Learning |
|---|---|---|---|---|---|---|
| | | | | | ship / kill / iterate | |

## Output format

```markdown
# Growth measurement plan: <product>

## North star and tree
<diagram with definitions and current values>

## Tracking plan
<event table>

## Attribution
<chosen models, what each is trusted for, known gaps>

## Experiment program
<next three experiments with hypothesis, sample, decision rule>

## Cadence
<who meets, when, what they decide>
```

## Quality bar

- Every number has a formula, a source, and a date.
- An experiment is declared before it runs, not after.
- The plan says what will not be measured, and why that is acceptable.

## Pitfalls

- Vanity metrics (page views, followers) as the north star.
- Mixing attribution models in one total.
- Stopping a test early because the graph looked good.
- Tracking everything, deciding nothing.
- Reporting a channel's platform-reported conversions as incremental revenue.
