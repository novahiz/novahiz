---
name: novahiz-content-strategy
description: |
  Plans what to publish and why: audience jobs, pillars and clusters, a
  prioritized calendar tied to search demand and customer questions, and the
  decision to create, refresh, merge or kill each piece. Use when building a
  content plan, choosing the next article, or when the blog brings traffic but
  no customers.
  Triggers on: content strategy, editorial calendar, content pillars, topic
  clusters, blog plan, content roadmap, what to write.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-content-strategy: content as a product

Content that is not tied to a customer job is decoration. This skill decides what to publish, for whom, and what it must produce.

## When to use

- Starting or resetting a blog, newsletter, or docs-as-marketing effort.
- Deciding the next piece with limited time.
- Explaining why traffic does not convert.

Pair with `novahiz-keyword-intent` for search demand and `novahiz-content-production` to write.

## Step 1: the audience and its jobs

Who reads, what they are trying to do, and what they say when they are stuck. Source it in sales calls, support tickets, search queries, community threads. Write 3 to 5 jobs as sentences: "When I <situation>, I want to <motivation>, so I can <outcome>."

## Step 2: pillars

A pillar is a subject the brand can own for years. Three to five. For each:

- why we have permission to speak (experience, data, product),
- the reader's job it serves,
- the business goal it touches (discovery, evaluation, retention).

## Step 3: the cluster map

For each pillar: one pillar page and 5 to 15 supporting pieces, each mapped to a keyword cluster (`novahiz-keyword-intent`) or a customer question. Note the funnel stage: discovery, evaluation, decision, retention.

## Step 4: prioritize

Score each idea 1 to 5 on: search demand, customer proximity (does it answer a buying question?), our ability to be the best answer, cost to produce, and reuse potential. Rank by the sum; override with a reason when needed.

## Step 5: the calendar

- One piece per week is better than four in a burst and a month of silence.
- Mix 60 percent searchable (evergreen, ranking), 30 percent shareable (launch, opinion, data), 10 percent experimental.
- Every piece has an owner, a draft date, a publish date, and a distribution plan.
- Refresh before adding: a decaying page that ranks 8th is often cheaper to lift than a new page to rank.

## Step 6: the decisions

For each existing page: keep, refresh, merge, or delete. Write the decision and the reason.

## Output format

```markdown
# Content strategy: <project> - <period>

## Audience jobs
## Pillars (3-5) with permission and goal
## Cluster map
| Pillar | Piece | Query/Question | Stage | Priority |
## Calendar
| Week | Piece | Owner | Distribution |
## Existing pages: keep / refresh / merge / delete
## Success metrics
<traffic by cluster, assisted conversions, newsletter, not just pageviews>
```

## Quality bar

- Every planned piece maps to a job or a query.
- The plan fits the real capacity of the team.
- Success is measured on business outcomes, not volume.

## Pitfalls

- Publishing volume with no theme.
- A calendar nobody keeps.
- Ignoring the pieces that already rank.
- Writing for competitors instead of customers.
- Measuring only pageviews.
