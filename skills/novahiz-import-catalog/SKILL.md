---
name: novahiz-import-catalog
description: "Lawful product-catalog import into Shopify from a supplier API, an AutoDS-supported supplier, a supplier CSV, your own store, or a documented importer. Establishes resale and image rights first, uses sanctioned channels (CJ Dropshipping API, AutoDS, Shopify product CSV, GraphQL bulkOperationRunMutation), imports as drafts, reviews, then publishes. Use when asked to import, sync, or bulk-load products into Shopify, or to copy a catalog from a supplier or another store. Refuses scraping, login bypass, and copying protected text or images."
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  version: "1.0.0"
---

# novahiz-import-catalog

Move a product catalog into Shopify through a channel the user is authorized to use. Establish rights before touching data, import as drafts, review, then publish. This skill moves data; it does not grant rights, and no importer it recommends grants rights either.

Read `references/workflows.md` for command and API outlines, the field mapping table, and the full rights checklist before running an import.

## Facts versus creative content

Factual data can normally be reused: price, stock quantity, SKU, GTIN/barcode, weight, dimensions, material, and category. Check the supplier terms for database or sui generis claims before bulk reuse.

Creative content needs a right: product descriptions, marketing copy, images, videos, and logos. Rewrite descriptions from the facts in your own words, and use only images you own or have licensed. An AI importer, a scraper, or this skill does not transfer copyright or permission.

## Step 1 — Establish rights

Ask the user to state the source and the basis for using it. Record the answer in a file named `import-rights.md` using this table:

| Source | Authorization | Scope | Date | Evidence |
| --- | --- | --- | --- | --- |
| <supplier or store URL> | ownership \| supplier-api-terms \| resale-agreement \| written-license \| autods-supported-supplier | <products, markets, assets> | YYYY-MM-DD | <terms URL or document name> |

Rules for this step:

- One row per source in the batch. A blank Authorization or Evidence cell means the row is incomplete.
- `supplier-api-terms` means the user holds credentials to that supplier's documented API and accepts its terms. `autods-supported-supplier` means the source appears in AutoDS's published supported-supplier list. Both require the user to confirm the source, not the assistant to guess.
- If the user cannot name a basis, stop. Offer the lawful alternative: source the same product from a supported supplier, license the assets from the rights holder, use the user's own products and photos, or create original copy and images.
- Do not scrape protected content. Do not bypass logins, paywalls, CAPTCHAs, anti-bot controls, `robots.txt` disallow rules, or rate limits. Do not use credentials the user has not supplied through the credential store.

## Step 2 — Choose the sanctioned channel

| Source type | Channel | Notes |
| --- | --- | --- |
| Supplier with a documented API, e.g. CJ Dropshipping API V2 | Supplier API for structured fields, then Shopify product CSV or GraphQL bulk | CJ V2 returns `productSku`, `variantSku`, `variantSellPrice` (USD), `storageNum`, `nameEn`, `bigImage`; auth via `getAccessToken` and the `CJ-Access-Token` header |
| AutoDS-supported supplier, e.g. CJ Dropshipping, Alibaba, AliExpress, Amazon, Walmart, Etsy, eBay, Target, Shopify supplier | AutoDS importer, "Add as draft" | Confirm supplier and warehouse region are supported; AutoDS handles price and stock monitoring. Temu, 1688, wholesale/manufacturer sites, and links copied from your own store are not supported |
| Supplier CSV or spreadsheet | Shopify product CSV | UTF-8, maximum 15 MB per file, keep all variant and image rows with their handle |
| Own store export, or a large or programmatic catalog | Shopify GraphQL Admin API `bulkOperationRunMutation` | JSONL input maximum 100 MB; from API version 2026-01, five concurrent bulk operations per shop and a 24-hour completion window |
| Site the user is permitted to copy from | The documented importer or API offered by that platform | Confirm the permission covers text and images, not only factual fields |
| Anything else | None | Return to Step 1 and offer the lawful alternative |

State the chosen channel, the reason, and the API version used in `import-rights.md`. If the source is not on any sanctioned list, do not invent a channel.

## Step 3 — Prepare data

Build one row per variant with these rules:

- `Handle`: unique, lowercase, kebab-case, derived from a stable source id or SKU. One handle groups all variants and images of a product.
- `Variant SKU`: unique per variant within the batch and against the existing catalog. Keep the supplier SKU in a metafield if traceability is needed. Never invent a SKU to fill a blank.
- `Variant Barcode` (GTIN): factual; copy it only when supplied and format-valid. Leave empty when unknown.
- `Image Src`: only URLs recorded as owned or licensed in Step 1. Upload licensed images to Shopify Files or your own CDN; do not hotlink from a source that forbids it.
- `Body (HTML)`: original copy written from the facts. Do not paste the supplier description or another store's text unless the rights record says it is licensed.
- Price math: convert source currency to store currency with a fixed rate and a recorded date, then add shipping, duties, payment fees, and margin. Record the formula. Treat price and stock as snapshots; re-read them at review time.
- CSV header for a small batch: `Handle,Title,Body (HTML),Vendor,Product Category,Type,Tags,Published,Variant SKU,Variant Price,Variant Barcode,Variant Inventory Qty,Image Src,Image Position,Image Alt Text`. Set `Published` to `FALSE`.

Write the prepared batch to a relative file such as `shopify-products.csv` for CSV imports or `shopify-bulk.jsonl` for GraphQL imports.

## Step 4 — Import as drafts

- CSV: Shopify admin → Products → Import → Add file → deselect "Publish new products to all sales channels" (and keep `Published = FALSE`) → Upload and continue → review the import summary → Import products. Split files over 15 MB by handle, keeping every variant and image row of a handle in the same file, and repeat the header in each file.
- GraphQL: `stagedUploadsCreate` → HTTP PUT the JSONL to the returned upload URL → `bulkOperationRunMutation` with the staged upload path and one product mutation per line (for example `productSet`, after confirming it exists in your API version) → poll the `BulkOperation` node until `COMPLETED` or `FAILED` → download and parse the result JSONL line by line → log every `userErrors` entry.
- AutoDS: add products by URL or id, or upload the ID CSV, then use "Add as draft" and finish in the Drafts page before importing.

Every product must have status DRAFT / `Published = FALSE` at the end of this step. If a channel publishes automatically, turn that off before importing.

## Step 5 — Review

Check the batch and save the result to `import-review.md` with counts and a blocker list:

- [ ] Every handle is unique; every variant SKU is unique in the batch and against the existing catalog.
- [ ] Every product has status DRAFT / `Published = FALSE`.
- [ ] Prices use the recorded currency rate and fee formula; no zero or negative prices; compare-at prices are sensible.
- [ ] Stock quantities come from a fresh source read, not a stale snapshot.
- [ ] Every image URL appears in the rights record with Right `owned` or `licensed`; no unlicensed hotlinks.
- [ ] Every description is original or explicitly licensed; no verbatim supplier copy and no other store's text.
- [ ] Logos and brand marks are covered by the rights record.
- [ ] Options and option values are complete; no duplicate option combinations in a product.
- [ ] Barcodes are supplied or empty, never invented.
- [ ] The rights record has a complete row for every source in the batch.
- [ ] Zero open blockers. List each blocker with handle and field, and fix it before Step 6.

## Step 6 — Publish and monitor

- Publish only products with zero blockers, one by one or in a controlled batch; set status ACTIVE / `Published = TRUE` and record the timestamp.
- Configure price and stock monitoring through the sanctioned tool already in use: AutoDS monitoring, the supplier's stock API or webhooks on a schedule, or scheduled Shopify bulk queries. Do not run repeated scrapes to keep data fresh.
- Append a run record to `import-rights.md`: channel, API version, run or bulk-operation id, timestamp, imported count, published count, blocker count, and monitoring schedule.

## Refuse

- Do not scrape or bulk-download from a source the user has no right to copy from.
- Do not bypass logins, paywalls, CAPTCHAs, anti-bot controls, `robots.txt` disallow rules, or rate limits, and do not use credentials the user has not provided.
- Do not copy descriptions, images, logos, or videos verbatim without a license or the user's own authorship. State plainly that an importer does not transfer rights.
- Do not invent SKUs or barcodes, and do not present stale price or stock reads as current.
- Do not publish during review, and do not set `Published = TRUE` to skip the checklist.
- Do not write secrets, API keys, or tokens into any file produced by this skill; read them from the credential store and reference environment variable names only.
- Do not claim the import is legally cleared. Recommend legal review when the scope of a license or resale right is unclear.

## Done when

- `import-rights.md` exists with one row per source, and every row has non-empty Authorization and Evidence cells.
- An asset record exists and every image URL in the import appears in it with Right `owned` or `licensed`.
- An import manifest exists with a status column showing DRAFT / `Published = FALSE` for every row.
- Handle and SKU columns have zero duplicates within the batch, checked by a sort-and-compare or JSON uniqueness check.
- `import-review.md` exists with zero open blockers and a review timestamp.
- A publish log lists only reviewed products with channel, API version, run id, and timestamp.
- A monitoring entry records the sanctioned tool and its schedule.
- No secret, API key, or absolute machine path appears in any file written during the import.

## References

- `references/workflows.md` — CSV and GraphQL bulk command outlines, field mapping table, rights checklist.
