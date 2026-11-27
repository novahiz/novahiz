# Import workflows

Concrete outlines for the two sanctioned Shopify paths, a field mapping table, and the rights checklist. Confirm every field name and limit against the API version in use before running a job. Keep credentials in the credential store; reference environment variable names only, never values.

## Path A — Shopify product CSV

Limits verified in Shopify help: UTF-8 encoding, product CSV maximum 15 MB per file, no fixed product-count limit. Keep every variant row and image row of a handle in the same file. Shopify offers an "Overwrite products with matching handles" option; enable it only when replacing existing values is intended.

Minimal draft header:

```
Handle,Title,Body (HTML),Vendor,Product Category,Type,Tags,Published,Variant SKU,Variant Price,Variant Barcode,Variant Inventory Qty,Image Src,Image Position,Image Alt Text
```

Example draft rows (illustrative values):

```
desk-lamp-01,Desk Lamp,Original product copy written from the facts,Acme,Home > Lighting,Lamps,lighting,FALSE,ACME-LAMP-01,49.00,,40,https://cdn.example.com/lamp-01.jpg,1,Desk lamp front view
desk-lamp-01,,,,,,,,ACME-LAMP-02,59.00,,12,https://cdn.example.com/lamp-02.jpg,2,Desk lamp large
```

Local checks before upload:

```
file -bi shopify-products.csv          # expect charset=utf-8
wc -c shopify-products.csv             # expect < 15728640 bytes
```

Splitting a large file: group rows by `Handle`, never split one handle across files, copy the header into each part, and save each part under 15 MB. Import parts one at a time, letting each finish before starting the next.

Admin steps: Products → Import → Add file → deselect "Publish new products to all sales channels" → Upload and continue → review the summary → Import products. Verify afterward that products are drafts.

## Path B — Shopify GraphQL Admin API bulk import

Verified limits (Shopify bulk-import docs and 2025-12 changelog): JSONL input maximum 100 MB, up from 20 MB before API version 2026-01; from 2026-01 an app can run five bulk operations per shop at once, and a bulk mutation must finish within 24 hours or it is marked failed. The mutation passed to `bulkOperationRunMutation` cannot be `bulkOperationRunMutation` or `bulkOperationRunQuery` itself.

Sequence:

1. `stagedUploadsCreate` with input for a bulk-mutation-variables resource, filename, MIME type `application/jsonl`, and HTTP method `PUT`. Capture `url`, `params`, and `stagedUploadPath` from the response.
2. HTTP `PUT` the JSONL file to `url`, sending the returned `params` as form fields and the file as the last field.
3. Call `bulkOperationRunMutation(mutation: "...", stagedUploadPath: "...")`. Use one product mutation per line; `productSet` is a common choice, but confirm it exists in your API version. Supply `clientIdentifier` between 10 and 255 characters for traceability.
4. Poll the `BulkOperation` node by id until `status` is `COMPLETED` or `FAILED`. Read `objectCount`, `errorCode`, and `url` from the node.
5. Stream the result JSONL from `url` one line at a time. Log each line's `userErrors` and any id failure. Do not load the whole file into memory.
6. Write run id, API version, counts, and errors to the import log.

Access token: read the store admin token from the credential store into the environment (for example an environment variable name such as `SHOPIFY_ADMIN_ACCESS_TOKEN`) and send it in the request header. Never write the token to a file.

Illustrative JSONL variables line (shape depends on the chosen mutation):

```
{"input":{"handle":"desk-lamp-01","title":"Desk Lamp","descriptionHtml":"<p>Original copy from the facts.</p>","status":"DRAFT","variants":[{"sku":"ACME-LAMP-01","price":"49.00","inventoryQuantities":[]}]}}
```

Set `status` to `DRAFT` in every line. If the chosen mutation has no status field, follow it with a separate publish step that is applied only after review.

## Path C — AutoDS and supplier APIs

- AutoDS: add products by source URL or item id, or import an id CSV. Use "Add as draft" and finish in the Drafts page. Confirm the supplier and warehouse region are on AutoDS's published supported list before importing; Temu, 1688, wholesale/manufacturer sites, and links copied from your own store are not supported for product uploads. AutoDS monitors price and stock for supported suppliers.
- CJ Dropshipping API V2: documented flow is authentication (`getAccessToken`, then the `CJ-Access-Token` header), optional categories, product list, product detail, variants, and real-time stock. Useful fields include `productSku`, `variantSku`, `variantSellPrice` (USD), `storageNum`, `nameEn`, and `bigImage`. CJ also documents an MCP server; confirm tool names in current docs before relying on it, and do not hardcode an endpoint URL.
- Route structured fields into Path A or Path B. Use the supplier's documented channels only; do not substitute a scraper when an API is available.

## Field mapping

| Source field | Shopify target | Transform |
| --- | --- | --- |
| `productSku` / `variantSku` | Variant SKU | Keep unique; prefix if it collides with the existing catalog; never fabricate |
| `nameEn` / product name | Title | Rewrite from the facts in store voice |
| `description` | Body (HTML) | Rewrite; paste verbatim only when licensed and recorded |
| `variantSellPrice` (USD) | Variant Price | Convert to store currency, add shipping, duties, fees, margin; record rate and date |
| `storageNum` | Variant Inventory Qty | Re-read just before import; treat old values as stale |
| `bigImage` / image list | Image Src | Use only owned or licensed URLs; upload to owned storage when permitted |
| GTIN / barcode | Variant Barcode | Copy only when supplied and format-valid; leave empty otherwise |
| weight, dimensions, material | Variant metafields or weight fields | Convert units explicitly; keep unit label |

## Rights checklist

One line per product batch, signed off before publishing:

- [ ] Source identified and recorded (supplier, store, or file origin).
- [ ] Authorization type recorded: ownership, supplier API terms, resale agreement, written license, or AutoDS-supported supplier.
- [ ] Scope covers the products, markets, and assets being imported.
- [ ] Terms URL or document name and the date checked are recorded.
- [ ] Description text is original or licensed; no verbatim supplier or competitor copy.
- [ ] Every image URL is owned or licensed; hotlinking is permitted where used.
- [ ] Logos and brand marks are covered.
- [ ] Factual fields (price, stock, SKU, GTIN, dimensions) reused; no protected creative content reused without a right.
- [ ] Reviewer name and review date recorded.

## Refusal triggers

Stop the import when: the source has no recorded authorization; the user asks to bypass a login, CAPTCHA, paywall, anti-bot control, or rate limit; the user asks to copy another store's descriptions or images without a license; a channel publishes automatically and cannot be switched to drafts; or the required credentials are not available through the credential store. Explain which condition fired and offer a lawful alternative.
