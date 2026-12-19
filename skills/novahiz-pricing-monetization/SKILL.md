---
name: novahiz-pricing-monetization
description: |
  Designs and reviews pricing: value metric, packaging, tiers, willingness to
  pay research, and discount policy, with the math checked (margin, LTV, break
  even). Use when setting a first price, changing plans, reacting to churn or
  discount pressure, or when the user asks what to charge, how to package, or
  whether a price is too high.
  Triggers on: pricing, plans, tiers, packaging, willingness to pay, discount,
  freemium, trial, monetization, revenue model, price increase.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-pricing-monetization: charge for the value that grows

Pricing is a product decision, not a spreadsheet cell. This skill picks a value metric, packages around it, checks the math, and plans the change.

## When to use

- First pricing for a new product.
- Plan, packaging or discount changes.
- Churn or revenue questions that turn out to be pricing questions.

For the campaign around a launch, see `novahiz-marketing-strategy`; for the emails, `novahiz-lifecycle-email`.

## Step 1: the value metric

The value metric is what the customer pays per unit of value received: seats, projects, documents, credits, API calls, revenue processed. Good ones share four properties:

1. **Grows with value**: the more the customer uses it, the more they get and pay.
2. **Predictable**: a customer can forecast their bill.
3. **Aligned**: our revenue and their success move together.
4. **Simple to explain**: one sentence, no meter reading.

Test three candidates against current customers: which one best predicts how much they would pay?

## Step 2: willingness to pay

Cheap evidence first, in this order:

1. **Interviews**: "what did you pay for the alternative?", "what would break if you stopped?", "at what price would you hesitate, and at what price would you leave?" Record exact numbers.
2. **Competitor map**: price pages, public plans, and what each price includes. Note the date.
3. **Van Westendorp or max-diff** on a decent sample (30+ responses is a floor, not a ceiling): too cheap, cheap, expensive, too expensive.
4. **Price tests** with real consequences: a new segment, a new plan, a page variant. Never test by randomly charging different prices to identical customers without consent or legal review.

Never use the average of what people say they would pay as the price. Use it to rule out ranges.

## Step 3: packaging and tiers

- One free or trial offer with a clear limit, if it helps activation.
- Three paid tiers is a common shape, not a law: make the middle one the obvious choice for the target segment.
- Each tier differs on 1 to 2 dimensions, not on a feature checklist nobody reads.
- The top tier exists for the customers who need it, and anchors the middle.
- Name tiers by who they are for (`Starter`, `Team`, `Scale`) rather than by arbitrary adjectives.

## Step 4: the math

- **Gross margin per plan** = price - (COGS: hosting, API, support). A plan below 70 percent gross margin is a warning for a SaaS.
- **LTV** = ARPA x gross margin percent / monthly churn rate. Show the churn assumption and its source.
- **CAC payback** = CAC / (ARPA x gross margin percent). Under 12 months is healthy for most SMB motion; under 18 for enterprise.
- **Break even** on a price change: how many customers you can lose before revenue falls.
- **Discount policy**: who can give what, with what approval, for what reason. Every exception recorded.

## Step 5: the change plan

```markdown
# Pricing: <product> - <date>

## Value metric
<chosen, with the three candidates and why it won>

## Evidence
<interviews, competitor map with dates, survey>

## Plans
| Plan | Price | Includes | Target customer | Margin |
|------|-------|----------|-----------------|--------|

## Math
<ARPA, churn, LTV, CAC payback, break even of the change>

## Migration
<existing customers: grandfather, notice period, opt-in, what happens at renewal>

## Communication
<the email, the FAQ, the page copy, the support lines>

## Measurement
<revenue, conversion by plan, churn, support tickets, reviewed after 30 and 90 days>
```

## Quality bar

- Every price is traceable to evidence, not to a competitor's number alone.
- The math is shown with its assumptions.
- Existing customers are treated explicitly: no silent price change.

## Pitfalls

- Pricing by cost plus a margin instead of by value.
- Too many tiers, or a feature list per tier nobody can compare.
- A discount that becomes the real price.
- Changing price and packaging at the same time, then not knowing which moved churn.
- Hiding the price on the website and calling it a strategy.
