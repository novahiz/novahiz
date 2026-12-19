---
name: novahiz-content-production
description: |
  Writes long-form and short-form content end to end: brief, outline, draft,
  examples, calls to action and the metadata a page needs, in the brand's voice.
  Use when producing an article, guide, landing page, newsletter, or social
  post set, or when the user asks to write content on a topic.
  Triggers on: write an article, blog post, guide, newsletter, landing page
  copy, content brief, draft, long form, thread.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-content-production: from brief to publishable

Writing is the middle of the job. This skill starts from a brief with a promise and ends with a piece that a stranger can use, in a voice that was defined, not imagined.

## When to use

- A piece is planned (by `novahiz-content-strategy`) and must be written.
- Copy for a landing page, an email, or a social set.
- Rewriting a piece that exists but is weak.

Load `novahiz-brand-voice` when a voice guide exists; if it does not, derive the voice from a few samples first, and say so.

## Step 1: the brief

```markdown
- reader: <who, what they know>
- job: <what they need to do>
- promise: <what the piece delivers>
- proof: <data, examples, screenshots, commands>
- format: <article / guide / email / thread>
- length target: <range, justified by the job>
- CTA: <the one action>
- sources: <links and their dates>
```

No brief, no draft. A vague brief produces a vague piece.

## Step 2: outline

One H2 per reader question, in the order they ask them. Under each H2: the answer in one line, then the evidence you will show. Cut any section that exists only for symmetry.

## Step 3: draft

- Open with the situation and the promise. No "in today's fast-paced world".
- Answer first, explain after (`novahiz-seo-onpage`).
- One idea per paragraph. Concrete nouns. Active verbs.
- Every claim: prove it, cite it with a date, or mark it as an opinion.
- Show, do not only tell: a code block, a table, a real example.
- Transitions by content, not by formula ("moreover", "furthermore").
- The CTA appears where it is honest: after the value, not in the middle of the explanation.

## Step 4: the no-AI-tells pass

Remove: "it's not X, it's Y" as a reflex, forced triads, em-dash chains, "delve", "leverage", "robust", "seamless", "in the realm of", rhetorical questions as headings, empty summaries that repeat the intro.

## Step 5: metadata and distribution

- Title (50 to 60 chars), meta description (140 to 160), slug, OG title and image.
- Two to three distribution variants: newsletter, thread, LinkedIn post, each rewritten for its platform, never copy-pasted.
- Internal links: 2 to 5 in, 2 to 5 out.

## Output format

```markdown
# <Title>

<the piece, ready to publish>

---
## Metadata
- slug:
- meta description:
- internal links:
- distribution variants:
```

## Quality bar

- A reader can act on the piece without other resources.
- The voice matches the guide.
- Every fact has a source or a visible proof.
- Length follows the job, not a quota.

## Pitfalls

- Writing before the brief.
- Intro that says why the topic matters instead of getting to it.
- Lists that hide a missing argument.
- Inventing a statistic.
- A CTA that asks for a purchase before delivering anything.
