---
name: novahiz-seo-onpage
description: |
  Optimizes individual pages for search: matching the intent of the query,
  title and heading structure, answer-first content, internal links, and the
  refresh of pages that decay. Use when writing or improving a page SEO, when a
  page ranks but converts nothing, or when the user asks how to optimize a
  page or why it dropped.
  Triggers on: on-page SEO, title tag, meta description, heading structure, internal linking, content refresh, page optimization, featured snippet.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-seo-onpage: the page answers the query

On-page work is not keyword stuffing; it is making the page the most complete, readable answer to one intent. This skill treats each page as a contract with a query.

## When to use

- Writing a new page from a keyword and intent map (`novahiz-keyword-intent`).
- Refreshing a page that lost positions or never converted.
- Reviewing a page before publishing.

## Step 1: read the query and the SERP

Write in one sentence: the query, the intent, and what the top results offer. Note the SERP features (AI overview, People Also Ask, video, shopping). The page must beat what exists on completeness and clarity, not on length.

## Step 2: the page contract

```markdown
- primary query: <the one>
- secondary queries: <3 to 5>
- reader: <who, what they know, what they need now>
- promise: <what the page delivers in one line>
- success: <what the reader does or knows after>
- proof: <data, examples, screenshots, commands>
```

## Step 3: structure

- **Title** (50 to 60 characters): the query or its clear variant, plus the specific angle. One title per page, no duplicate across the site.
- **Meta description** (140 to 160): what the page gives, in active voice. It is an ad, not a summary.
- **H1**: matches the promise, not necessarily the exact query.
- **H2/H3**: one per question the reader asks, in their order. A heading that would not be searched or asked is decoration.
- **Answer first**: the direct answer in the first 2 sentences under the H1, then the detail. This is what wins snippets and AI citations.
- **Scannability**: short paragraphs, lists where a list is true, tables for comparisons, one idea per block.

## Step 4: content quality

- Cover the query fully: every sub-question in the SERP's "People Also Ask" and the top results gets an answer.
- Show real experience: a number, a screenshot, a command that works, a mistake you made.
- Cite sources with links when you state a fact you did not measure.
- Say what you do not know. A page that admits a limit is trusted more than one that pretends.

## Step 5: internal links

For each new page: 2 to 5 links from relevant existing pages with descriptive anchors, and 2 to 5 links out to related pages. No "click here". Update the pillar page of the cluster.

## Step 6: refresh discipline

A page decays. Review it when: traffic drops 20 percent over a month, the date shown is old, a fact changed, or the SERP now shows a better format. Refresh by updating facts, adding what is missing, and only then updating the date. Never change the date without changing the content.

## Output format

```markdown
# On-page: <URL or brief>

## Query and SERP
## Contract
## Rewritten title / description / H1
## Outline with the answer-first block
## Internal links to add
## What changed and why
```

## Quality bar

- The page answers the query in the first screen.
- Every heading corresponds to a real reader question.
- No keyword repetition that a reader would notice.

## Pitfalls

- Writing for the keyword, not for the reader.
- Padding to reach a word count.
- Changing the title without changing the promise.
- Adding internal links with the anchor "here".
- Updating the date without updating the facts.
