---
name: novahiz-paid-media
description: |
  Plans, writes and audits paid campaigns on Google, Meta, LinkedIn and TikTok:
  objective, budget split, structure, audience, creative angles, and the
  measurement that decides keep or kill. Use when launching ads, when CPA rose,
  or when the user asks how much to spend, which platform, or why a campaign
  does not convert.
  Triggers on: paid ads, Google Ads, Meta Ads, LinkedIn Ads, TikTok Ads, PPC,
  campaign, budget, CPA, ROAS, retargeting, ad creative.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-paid-media: spend with a decision rule

Ads are a measurement machine with a bill attached. This skill writes the plan before the campaign, and the decision rule before the spend.

## When to use

- Launching a first campaign or a new channel.
- CPA rose, ROAS fell, or a campaign "does not work" without evidence.
- Deciding a budget split or whether to keep a channel.

Pair with `novahiz-growth-ops` for tracking and attribution, and `novahiz-content-production` for the landing page the ads point to.

## Step 1: the honest readiness test

Before spending, answer:

- Is the offer proven by any organic or direct sales?
- Is the landing page able to convert at all?
- Can we measure a conversion, server-side included?
- What is the maximum we can lose this month without hurting?

If the offer is unproven, ads only accelerate the discovery of that fact, expensively.

## Step 2: objective and budget

- Objective tied to a business event (qualified lead, trial started, purchase), not a vanity metric.
- Monthly budget split by stage: 70 to 80 percent on the proven core, 10 to 20 on tests, 10 on retargeting, adjusted when evidence exists.
- Minimum viable spend per platform: below it, the algorithm never learns (often 10 to 20 times the target CPA per week as a rough floor).
- A stop-loss per campaign, written before launch.

## Step 3: structure

```
account
└─ campaign (objective)
   ├─ ad set / ad group (audience + placement + budget)
   │  └─ ad (creative x copy)
```

- One variable per test: audience or creative, not both.
- Broad targeting first on modern Meta and Google; narrow only with a reason and a small enough budget to learn.
- Exclude customers and recent converters where the platform allows it.
- Naming convention: `platform_objective_audience_angle_yyyymmdd`, lowercase.

## Step 4: creative angles

Write 3 to 5 angles per audience, each grounded in a real customer pain:

| Angle | Hook | Proof | CTA |
|---|---|---|---|
| Pain | the problem in their words | the mechanism | the next step |
| Outcome | the result, with a number | a case or demo | |
| Objection | the reason they hesitate | the honest answer | |
| Comparison | the alternative they use | why we differ | |
| Identity | who this is for | a peer example | |

Per platform: Google responsive search ads need 10+ headlines and 4+ descriptions; Meta needs 3+ primary texts and 3+ creative variants; refresh creative before fatigue (frequency above 3 to 4, or CTR down 20 percent week over week).

## Step 5: the decision rule

```markdown
# Campaign: <name>

## Offer and audience
## Budget
| Platform | Monthly | Stop loss | Target CPA |
## Structure
## Creative
## Decision rule
- After <N> clicks or <amount> spent with 0 conversions: pause the ad.
- If CPA <= target for 2 weeks: scale budget by 20 percent per week.
- If CPA >= 1.5x target for 1 week: fix or kill.
## Measurement
<conversion definition, attribution window, platform vs first-party gap>
```

## Step 6: the post-mortem

After 2 to 4 weeks: spend, clicks, CTR, CPC, conversions, CPA, ROAS (with margin), and one decision per campaign. Compare platform-reported and first-party numbers; explain the gap.

## Quality bar

- A stop-loss and a decision rule exist before launch.
- Every creative angle traces to a customer pain, a review, or an interview.
- The report says what was learned, not only what was spent.

## Pitfalls

- Running ads to a page nobody has tested organically.
- Optimizing for clicks when you need purchases.
- Changing creative, targeting, and budget the same week, then not knowing what worked.
- Retargeting people who already bought.
- Reading ROAS from the platform alone.
