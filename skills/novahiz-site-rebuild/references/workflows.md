# Rebuild workflows

Working notes for `novahiz-site-rebuild`. Keep this beside the project while a rebuild runs. Paths are relative to the project root.

## Capture outline: owned repo

1. Confirm authority (Step 1) and record it under `docs/authorization/`.
2. Clone the repo into a scratch directory outside the shipped project.
3. Read the manifest and build config; identify the framework, scripts, and asset pipeline.
4. Note routes, templates, components, and exported content.
5. Copy source into the new stack as a reference, then rewrite copy and assets.

## Capture outline: rendered frontend only

1. Confirm authority. Without it, stop.
2. Read `robots.txt` and any published rate limits for the property.
3. Static mirror: `wget --mirror --convert-links --adjust-extension --page-requisites --wait=2 <site-url>`, or HTTrack with a shallow depth and a download delay. Keep output in a scratch area.
4. Targeted capture: use browser DevTools to save specific pages and elements, and to note which network resources load.
5. Design-to-code: feed screenshots or rendered pages into a design-to-code tool to get a scaffold. Treat the output as a starting sketch, not shippable source.
6. Record what the capture contains (pages, visible text, styles, static assets) and what it cannot contain (server code, database, accounts, secrets).

## Rebuild outline

1. Scaffold the user's stack.
2. Recreate routes and navigation from the inventory.
3. Build components for each page; match layout and interaction states from the capture.
4. Write original copy, replacing the source wording throughout.
5. Swap every third-party asset for a licensed equivalent and log it in `docs/asset-licenses.csv`.
6. Reconnect forms and integrations to endpoints the user controls.
7. Migrate only the data the authority covers, via documented export and import.

## Layer-by-layer table

| Layer | What to capture | Rebuild action | Needs authority beyond confirmed site ownership? |
|---|---|---|---|
| Frontend structure | Pages, components, styles from repo or rendered capture | Rebuild in user's stack with original source | No |
| Routing | URL list, redirects, nav from capture | Recreate routes and links | No |
| Forms and interactions | Fields, validation, states | Rebuild behavior against new endpoints | No |
| Backend | Endpoint list and behavior notes | Reimplement in user's stack; never copy proprietary source | Yes, if source is a third party's |
| Data | Exported content files | Import via documented path | Yes, only with export rights |
| Auth and accounts | Roles and flow description | Rebuild fresh; do not copy credentials | Yes, and never copy passwords or hashes |
| Integrations | Provider names and config owned by user | Reconnect using the user's own keys | Yes; keys stay with the user |
| Assets | Images, fonts, media, and their licenses | Replace with licensed equivalents | License must permit the use |

## Authorization and license checklist

- [ ] Document proving authority is stored under `docs/authorization/`, with issuer, date, and scope.
- [ ] Scope covers the domains and assets being rebuilt.
- [ ] If an agency built the site, assignment of copyright is confirmed in writing.
- [ ] Every shipped third-party asset has a source URL and license entry in `docs/asset-licenses.csv`.
- [ ] Licenses permit the intended use (commercial use, modification, redistribution).
- [ ] Attributions required by licenses are included in the project.
- [ ] No source-site logo, name, or copy remains in the rebuild.
- [ ] No credentials, password hashes, sessions, or payment records were copied.
- [ ] Data moved only via a documented export and import the user is entitled to use.
