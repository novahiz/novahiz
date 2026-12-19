---
name: novahiz-seo-technical
description: |
  Audits and fixes the technical layer that lets search engines and AI crawlers reach, render, and index a site: robots.txt, sitemaps, canonicals, status codes, redirects, rendering, Core Web Vitals, structured data presence and hreflang. Use when pages are not indexed, ranking dropped after a migration, or the user asks for an SEO audit or a crawl issue.
  Triggers on: technical SEO, robots.txt, sitemap, canonical, redirect, indexing, crawl budget, Core Web Vitals, hreflang, 404, noindex, Google Search Console.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-seo-technical: if it cannot be crawled, nothing else matters

Technical SEO is a binary gate: a page that is blocked, unrendered, or non-canonical does not exist for the engine. This skill audits by severity, in the order the crawler experiences.

## When to use

- A new site before launch, or after a migration or redesign.
- Indexation problems: pages missing from the index, traffic drops, soft 404s.
- A full SEO audit requested by the user (`novahiz-seo-onpage` covers the content side).

## The audit, in crawler order

### 1. Reachability

- `robots.txt`: valid, served 200, does not block CSS/JS assets, does not disallow the whole site by accident (`Disallow: /` is the classic test-environment leftover).
- AI crawlers: check explicitly for `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `CCBot`. Blocking them is a GEO decision, made on purpose (see `novahiz-geo-aeo`).
- XML sitemap exists, is listed in robots.txt, contains only 200-status indexable canonical URLs, and stays under 50k URLs per file.
- Server responds fast enough: TTFB under 800 ms as a working target.

### 2. Status codes and redirects

- Every URL returns an intentional status: 200 for pages, 301 for permanent moves, 404/410 for gone, 5xx never.
- No redirect chains (A to B to C): one hop to the final URL.
- No redirect loops, no 302 where a 301 is meant.
- Trailing slash, http/https, www/non-www: one canonical form, enforced by one redirect rule.

### 3. Indexability

- No `noindex` left on production pages; meta robots and `X-Robots-Tag` header both checked.
- One canonical per page, self-referencing on the canonical version, never pointing to a redirect or a 404.
- Paginated and faceted URLs have a deliberate policy (canonical, noindex, or robots rules).
- Duplicate content resolved by canonical or by removal, not by hoping.

### 4. Rendering

- The main content is in the server HTML, or rendering is proven to work for the engine (test with the URL inspection tool / render endpoint, not by assumption).
- JS-heavy pages: check that titles, links, and content appear without client-side execution.

### 5. Performance (Core Web Vitals)

- LCP under 2.5 s, INP under 200 ms, CLS under 0.1 on a real mid-range phone.
- The heaviest image, the font loading, and the main-thread blockers are named with their files.

### 6. Structure and metadata

- One H1 per page, descriptive title (50 to 60 chars) and meta description (140 to 160) written for humans.
- Internal links use descriptive anchors; no orphan pages.
- Structured data present and valid where it applies (see `novahiz-schema-markup`).
- `hreflang` reciprocal and correct when the site is multilingual.

### 7. Monitoring

- Search Console (or equivalent) property verified for the right domain property, sitemap submitted, errors reviewed weekly.
- Uptime and status-code monitoring for the money pages.

## Output format

```markdown
# Technical SEO audit: <site> - <date>

## Score
<by category: reach, status, index, render, perf, structure>

## Blockers (fix now)
| Severity | Finding | Evidence | Fix |
|---|---|---|---|
| critical | | url + observed status/header | |

## High / medium
<same table>

## Verified good
<what was checked and passed>

## Migration checklist
<only if a migration is involved: old URL map, redirect map, sitemap swap, monitoring>
```

Every finding cites a URL and the observed evidence (status code, header value, response time), never an assumption.

## Quality bar

- Findings are ordered by impact on indexation, not alphabetically.
- The audit distinguishes "observed" from "to verify".
- A fix is stated as an action (`return 301 to the new URL`), not a wish.

## Pitfalls

- Chasing a Lighthouse score while the site is blocked by robots.txt.
- Canonicals pointing to redirects.
- Blocking CSS/JS and calling it a crawl optimization.
- A sitemap full of 404s and non-canonical URLs.
- Declaring a migration done before the redirect map is verified.
