---
name: novahiz-site-rebuild
description: "Reconstruct a website the user owns or is explicitly authorized to work on, from a live site or an existing copy. Use when asked to rebuild, clone, recreate, port, or migrate a site, replicate its layout, or move it to a new stack. Confirms ownership or written sign-off before acting, captures only the layer the authority covers, rebuilds behavior and journeys with original copy and licensed assets, and verifies the result. Refuses third-party cloning, impersonation, asset or copy theft, login or paywall bypass, and guardrail bypass. Not for copying a competitor's branding or content, or taking data or credentials the user does not own."
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  version: "1.0.0"
---

# novahiz-site-rebuild

Rebuild a site you are allowed to rebuild. A site is a bundle of layers: rendered markup and styles, routes, form behavior, backend logic, data, accounts, integrations, and media. Capturing a URL reproduces the visible frontend only. Everything else needs a separate, documented path and the right authority.

This skill produces a new implementation under your control, with original copy and licensed assets, and an authorization record in the project. It does not produce a lookalike of someone else's site and it does not take their data.

Read `references/workflows.md` for capture commands, the layer-by-layer table, and the authorization and license checklist. Use it as the working checklist for every rebuild.

## Step 1: Confirm authority

Ask for the document that proves the user may work on this site. Accept a deed of ownership, a purchase or assignment agreement, a contract naming the site, a written sign-off from the rights holder, or repository access tied to an owned account.

Record what you were given: issuer, date, scope, and the site or domains it covers. Store it in the project under `docs/authorization/`.

If the user has no document, stop. Explain the lawful alternative: they can commission an original design inspired by workflows and layout patterns described in words, rebuild from their own repo and exported content, or obtain written sign-off from the rights holder. Do not start capture or rebuild on an undocumented claim of ownership. An agency that built the site may hold the copyright until it is assigned, so a client relationship alone is not proof.

## Step 2: Inventory the layers

List what the site is made of before copying anything. Walk these layers and mark each as in scope or out of scope:

- Frontend structure: pages, templates, components, layout, styles.
- Routing: URLs, redirects, navigation, deep links.
- Forms and interactions: fields, validation, submissions, client-side flows.
- Backend: server endpoints, jobs, business logic, admin tools.
- Data: content, media library, user-generated records, database.
- Auth and accounts: identities, credentials, sessions, roles.
- Integrations: third-party APIs, analytics, payment, email, embeds.
- Assets: images, fonts, icons, video, audio, and their licenses.

State the capture boundary plainly to the user: cloning or design-to-code capture gives the rendered frontend (HTML, CSS, visible text, static assets) as seen by a browser. It does not give source code, backend logic, database contents, user accounts, credentials, or API secrets. Anything behind a login or paywall is out of scope unless authority and a legitimate export path both exist.

## Step 3: Capture the visible layer

Use the user's own repository first when one exists. Clone it, read its build config, and reuse its source and exported content under the confirmed authority.

When there is no repo, capture only what a browser renders. Use HTTrack or wget for a static mirror, browser DevTools for specific pages, elements, and network resources, or a design-to-code tool to turn rendered screens into a starting scaffold. Keep the capture in a scratch area, not in the shipped project.

Respect `robots.txt` and rate limits even on your own property. Throttle requests, avoid authenticated pages unless instructed, and do not hammer endpoints. Capture to understand structure and behavior, not to republish bytes verbatim.

## Step 4: Rebuild in the user's stack

Implement the site with the user's chosen framework and tooling. Write new source, with original copy and components, using the capture as a reference for layout and journeys.

Preserve behavior and user journeys: what each page does, where each form leads, how navigation works, what states exist. Do not preserve protected expression: do not carry over the original's wording, branding, logos, or distinctive visual identity. Replace third-party assets with licensed equivalents (properly licensed stock, commissioned media, or the user's own files) and record each source and license in `docs/asset-licenses.csv`.

## Step 5: Migrate data where authority covers it

Move content and records only when the confirmed authority includes them. Use documented export and import paths: a CMS export, an API the user controls, a database dump the user provides, or a content file.

Do not copy user accounts, password hashes, sessions, payment records, or API keys from the source. Do not scrape data the user cannot lawfully export. If a dataset is out of scope, leave it out and say so in the project handoff.

## Step 6: Verify

Check the result before calling it done:

- Behavior parity: walk each journey from the inventory and confirm it works in the rebuild.
- Responsive behavior: check the layout at the breakpoints you targeted.
- Accessibility: run a WCAG check and fix what fails; load `novahiz-wcag-audit` for the audit.
- Asset licenses: confirm every asset in the build has a license entry and that no unlicensed third-party file remains.
- Authorization record: confirm the signed document is archived with the project and its scope matches what you rebuilt.

## Refuse

- Cloning a third party's site into a live product that impersonates them or competes using their identity.
- Reusing their logo, name, copy, or distinctive design as your own.
- Bypassing logins, paywalls, or access controls to reach content behind a boundary.
- Disabling guardrails, rate limits, or safety controls to finish a capture.
- Taking data, accounts, or credentials that the authority does not cover.

When you refuse, name the reason and offer a lawful route: obtain written sign-off, use licensed assets, build an original design from a written brief, or rebuild from the user's own materials.

## Done when

- `docs/authorization/` contains a document naming the requester, issuer, date, and scope, and its scope covers the site rebuilt.
- The layer inventory exists in the project with each layer marked in or out of scope.
- The rebuilt source is original, in the user's stack, and builds without errors in a clean environment.
- `docs/asset-licenses.csv` lists every shipped third-party asset with source and license, and a search finds no unlicensed asset in the build output.
- A behavior-parity checklist marks every journey from the inventory as passing.
- Responsive and accessibility checks are recorded with their results and any failures resolved.
- A data-migration note records what was moved, the export and import mechanism, and what was deliberately left out.

All of these hold at once, or the rebuild is not done.
