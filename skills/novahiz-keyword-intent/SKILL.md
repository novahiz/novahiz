---
name: novahiz-keyword-intent
description: |
  Builds a keyword and intent map before writing anything: clusters by search
  intent, estimates demand and difficulty from evidence, matches each cluster
  to a page and a funnel stage, and finds content gaps. Use when planning
  content, choosing what to write next, or when the user asks which keywords
  to target, what people search for, or why a page does not rank.
  Triggers on: keyword research, search intent, SERP, topic cluster, content gap, long tail, search volume, ranking.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-keyword-intent: map demand before writing

A keyword list without intent produces pages that rank for nothing and convert less. This skill turns demand into an ordered map of pages.

## When to use

- Planning a content calendar (`novahiz-content-strategy`).
- Deciding which page to create or refresh.
- Diagnosing a page that gets impressions but no clicks, or clicks but no conversions.

## Step 1: seed from evidence

Sources, in order of reliability: your own search console queries, sales and support questions, competitor pages that exist, community threads, and only then keyword tools. Record each seed with its source.

## Step 2: classify intent

For every query, read the actual SERP before deciding:

| Intent | Signal in the SERP | The page must be |
|---|---|---|
| Informational | guides, Wikipedia, "how to" | a guide that answers fully |
| Commercial | comparisons, reviews, "best" | a comparison with an honest verdict |
| Transactional | product pages, pricing | a page that sells and lets you buy |
| Navigational | a brand name | irrelevant, unless it is your brand |
| Local | maps pack | a page with location and contact |

A query whose SERP is full of product pages is transactional even if it looks like a question.

## Step 3: cluster

Group queries that share one intent and one answer page. A cluster is:

- one **pillar** page for the broad topic,
- several **supporting** pages for the specific questions,
- internal links from every supporting page to the pillar, and from the pillar to each supporting page.

Name each cluster by the job it does (`export-invoices`, not `keyword-group-3`).

## Step 4: estimate demand and difficulty honestly

- Demand: search volume from one tool is an estimate; cross-check two sources and your own impressions. Prefer a range to a false precision.
- Difficulty: look at who ranks (brands vs small sites), whether the top results are fresh, and whether the SERP has features that push organic down (AI overview, ads, maps, video).
- Opportunity = intent match x demand x winnability. Score 1 to 5 each and rank.

## Step 5: assign pages

| Cluster | Intent | Stage | Existing page | Action | Priority |
|---|---|---|---|---|---|
| | | discovery / evaluation / decision | URL or none | create / refresh / merge / delete | 1-5 |

Rules: one page per intent cluster; merge thin pages that compete with each other; delete pages that serve nothing.

## Step 6: the gap list

Compare your map with what you publish: missing clusters (nothing exists), weak clusters (a page exists but does not answer), cannibalised clusters (two pages compete). Output the ordered list.

## Output format

```markdown
# Keyword and intent map: <project>

## Sources
<tools and dates>

## Clusters
<one table per cluster: queries, intent, SERP evidence, page assigned, priority>

## Gaps
<ordered list: create / refresh / merge / delete>

## Next three pages
<with the reason each one wins now>
```

## Quality bar

- Every intent claim cites what the SERP actually shows.
- Volume is a dated estimate, not a fact.
- The map ends with an ordered decision, not a list of 400 keywords.

## Pitfalls

- Trusting volume from one tool.
- Targeting a keyword whose SERP is all big brands with no angle.
- One page per keyword, producing hundreds of thin pages.
- Ignoring the queries you already rank for but do not satisfy.
