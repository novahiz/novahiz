---
name: novahiz-lifecycle-email
description: |
  Designs lifecycle email and messaging flows: welcome, activation, nurture,
  win-back, cancellation saves, and payment recovery, with triggers, timing,
  copy rules and exit conditions per email. Use when building automated
  sequences, when emails are ignored, or when the user asks what to send, when,
  and to whom.
  Triggers on: email sequence, welcome flow, onboarding email, nurture, drip,
  win-back, churn email, dunning, lifecycle, newsletter, SMS.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-lifecycle-email: one email, one job, one exit

Automated email fails when a sequence is a list of nice messages. This skill designs flows as state machines: a trigger, a goal, and an exit for every message.

## When to use

- Building or auditing welcome, activation, nurture, win-back or cancellation flows.
- Transactional and billing messages (receipts, failed payments).
- Newsletter and SMS when they share the same engine.

For the copy itself, pair with `novahiz-brand-voice`; for the sending infrastructure, check SPF, DKIM and DMARC before blaming the copy.

## Step 1: map the lifecycle

```
visitor -> signup -> activated -> engaged -> paying -> expanding
    |          |          |          |         |
    v          v          v          v         v
  lost      no-activation  at-risk   churn intent  churned -> win-back
```

For each transition, write: the event that marks it, the goal of the messages around it, and the exit condition. A flow without an exit emails happy customers about being unhappy.

## Step 2: design each flow

| Flow | Trigger | Goal | Length | Exit |
|---|---|---|---|---|
| Welcome | account created | first value | 3 to 5 emails, 10 days | activation or unsubscribe |
| Activation | signed up, not activated | one action | 3 emails, 7 days | activation |
| Nurture | subscribed, not ready | trust and education | ongoing, segmented | purchase or unsubscribe |
| Win-back | inactive 30/60/90 days | one reason to return | 2 to 3 emails | return or unsubscribe |
| Cancel save | cancel intent | understand, maybe save | 1 email + survey | cancelled or saved |
| Dunning | payment failed | update payment | 3 to 4, 14 days | paid or downgrade |
| Expansion | healthy usage | new value | event-driven | upgrade or pause |

## Step 3: per-email contract

For every email, fill this:

```markdown
- id: welcome-2
- send: 2 days after welcome-1, only if not activated
- subject: <6-9 words, no clickbait>
- preview: <extends the subject, never repeats it>
- job: <the one action or belief this email produces>
- body: <3-6 short paragraphs, one idea>
- cta: <one primary link>
- exit: <event that cancels the rest>
```

Rules that hold everywhere:

- One primary call to action. A second link is a footer, not an ask.
- The subject is honest: no false "Re:" or fake urgency.
- Plain text or a light template for 1:1-feeling flows; a designed template for launch and billing.
- Personalize with facts (what they did, what they used), not with their first name alone.
- Every link has a UTM convention shared with `novahiz-growth-ops`.

## Step 4: deliverability basics

- Authenticate: SPF, DKIM, DMARC on the sending domain.
- Separate transactional and marketing streams (different subdomains).
- Warm up a new domain; never blast 50k on day one.
- Clean lists: hard bounces removed, 180-day inactive segmented.
- One-click unsubscribe, honored immediately, in every marketing email.

## Step 5: measure

Per flow: open rate (directional only), click rate, the goal rate, unsubscribe and complaint rate (complaints above 0.1 percent is a red flag). Compare variants only with enough volume; a 3 percent open difference on 200 sends is noise.

## Output format

```markdown
# Lifecycle: <product>

## Map
<the lifecycle diagram with events>

## Flows
<one table and per-email contracts>

## Copy
<the actual emails, in order, with subjects>

## Infrastructure
<sending domains, authentication status, tooling>

## Measurement
<per-flow metrics and the review date>
```

## Quality bar

- Every message has a trigger and an exit.
- A flow is short enough that a person would not feel spammed.
- The copy follows the brand voice guide.

## Pitfalls

- The same email to everyone regardless of behavior.
- A "nurture" sequence that never asks for the sale.
- Re-engaging people who unsubscribed.
- Measuring opens as success.
- Sending billing email from the marketing stream.
