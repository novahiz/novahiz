---
name: novahiz-schema-markup
description: |
  Chooses, writes and validates structured data (JSON-LD) that search engines and AI systems can read: Organization, WebSite, Article, FAQPage, Product, SoftwareApplication, BreadcrumbList, Person, and their required properties. Use when adding schema to a site, when rich results do not appear, or when the user asks which schema to use.
  Triggers on: schema markup, structured data, JSON-LD, rich results, schema.org, FAQ schema, product schema, organization schema.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-schema-markup: say what the page is, in a language machines read

Structured data does not rank a page by itself; it removes ambiguity for search engines and AI systems that decide what the page is about, who publishes it, and whether to show it as a rich result or cite it.

## When to use

- A new site, or a new page template.
- Rich results missing or invalid in Search Console.
- Before a GEO effort: entities and `sameAs` are foundational (`novahiz-geo-aeo`).
- The user asks which schema applies.

## Step 1: pick only what the page really is

| Page | Types |
|---|---|
| Home | `Organization` (+ `WebSite` with `potentialAction` if it has site search), `logo`, `sameAs` |
| Company / about | `Organization`, `Person` for team members |
| Article / blog post | `Article` or `BlogPosting`, `author` as `Person`, `datePublished`, `dateModified` |
| Product | `Product`, `offers` (`Offer` with `price`, `priceCurrency`, `availability`) |
| Software / app | `SoftwareApplication` with `applicationCategory`, `operatingSystem`, `offers` |
| FAQ block | `FAQPage` with `Question`/`Answer` (only if the questions are visible on the page) |
| How-to | `HowTo` with `step` (only if the page is genuinely a step-by-step) |
| Navigation | `BreadcrumbList` |

Rule: if the content is not visible on the page, do not mark it up. Marking up invisible content is a spam signal and a policy violation.

## Step 2: write valid JSON-LD

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Example",
  "url": "https://example.com",
  "logo": "https://example.com/logo.png",
  "sameAs": [
    "https://github.com/example",
    "https://www.linkedin.com/company/example"
  ]
}
</script>
```

Rules:

- One script per entity graph, connected with `@id` when entities reference each other.
- Absolute URLs everywhere.
- `dateModified` changes when the content really changes.
- No invented ratings, reviews, prices or authors.

## Step 3: validate

- Schema validator: schema.org validator or the Rich Results Test for Google-supported types.
- Search Console "Enhancements" after deployment: errors, not just warnings.
- Check the rendered HTML, not only the template.

## Output format

```markdown
# Schema plan: <site>

| Template | Types | Required properties | Evidence on page |
|---|---|---|---|

## JSON-LD per template
<code blocks>

## Validation
<what was tested and the result>

## What I deliberately did not mark up
<and why>
```

## Quality bar

- Every type matches real visible content.
- Required properties are filled, not approximated.
- The same entity uses the same `@id` and `sameAs` across the site.

## Pitfalls
- FAQPage markup on questions that are not on the page.
- Fake `aggregateRating` to get stars.
- Duplicating Organization on every page with different values.
- Copying a schema from another site without reading it.
- Declaring a `Product` for a service.
