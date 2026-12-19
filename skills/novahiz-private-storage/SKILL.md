---
name: novahiz-private-storage
description: Replace Supabase Storage with private file storage on O2switch: directory outside the document root, random names, MIME and size validation, signed URLs, server-side authorization, cleanup and backups. Use when implementing private storage, secure uploads, signed URLs, replacing Supabase Storage, payment proofs, product photos or media migration.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-private-storage

## Objective

Store and serve application files without an external bucket, with explicit and verifiable access rules.

## Rules

1. Store files **outside the document root** (`/home/<user>/storage/...`), never under `public`.
2. Generate random file names (`crypto.randomUUID()`); never trust the client-supplied name.
3. Validate extension, real MIME type, maximum size, file count and malware scan when available.
4. Store metadata in the database: path, owner, mime, size, hash, date, status.
5. Serve through a route handler: check session, role and ownership before reading the file.
6. Signed URLs use an HMAC with a server secret, short expiry and single use when sensitive.
7. Set explicit `Cache-Control` and `Content-Type`; prevent execution of uploaded scripts.
8. Log every access to sensitive files such as payment proofs and invoices.

## Migration from Supabase Storage

- Download each object through the Storage API with the service key.
- Verify hash and size, write to the private directory.
- Rewrite database URLs to `/media/<id>` or a signed-route URL.
- Keep a mapping table during dual-run.

## DONE WHEN

- A sensitive file cannot be reached by direct URL.
- An expired signed URL is rejected.
- A user cannot read another user's file.
- No executable file is served from storage.
