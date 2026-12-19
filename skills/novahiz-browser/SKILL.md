---
name: novahiz-browser
description: novahiz-browser is the global Playwright MCP skill for OpenCode. Forces the dev server to start in an external terminal before any browser interaction, and carries the one-shared-browser rule (one profile, one tab per session). Triggers on playwright, browser, localhost, server, dev server, screenshot, web page.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "2.1.0"
---

# novahiz-browser

Global skill for using Playwright MCP in OpenCode. It forces the development server to start in an external terminal before any browser interaction, and carries the connection protocol, common commands, and security rules.

## Hard rules

1. **Never launch `chrome.exe` or `chromium` yourself.** The approved browser is Microsoft Edge through the Playwright MCP server (`--browser=msedge`); Edge *is* Chromium-based, so "never Chromium" was misleading — the rule is about the *executable you launch*, not the engine. All browser automation goes through the MCP tools (`playwright_browser_*`). If Edge is not installed, fall back to Firefox or WebKit via the same MCP server.
2. **One shared browser, one profile.** Profile folder: `~/.opencode/playwright-profile`, owned by `scripts/playwright-launch.mjs`. Never add a second `--user-data-dir`, never launch an ephemeral context for tasks requiring persistence, never purge the folder without explicit user consent.
3. **Dev server first.** Start the application server in an external terminal before navigating to `localhost`. Do not assume it is already running. Confirm it responds before the first navigation.
4. **MCP tools only.** Navigation, clicks, typing, screenshots, and snapshots go through `playwright_browser_*`. No manual browser launch, no direct CDP attach outside the MCP server.

## Workflow

1. Start the dev server in an external terminal (or confirm it is already up).
2. Navigate with `playwright_browser_navigate`.
3. Capture state with `playwright_browser_snapshot` (accessibility tree). Prefer snapshot over screenshot for locating elements.
4. Interact only with element references returned by snapshot/find.
5. Verify with a fresh snapshot or screenshot after each significant action.

## Common commands

| Goal | Tool |
|------|------|
| Open a page | `playwright_browser_navigate` |
| Locate an element | `playwright_browser_find` or `playwright_browser_snapshot` |
| Click / type / fill | `playwright_browser_click`, `playwright_browser_type`, `playwright_browser_fill_form` |
| Screenshot | `playwright_browser_take_screenshot` |
| Console errors | `playwright_browser_console_messages` |
| Network activity | `playwright_browser_network_requests` |
| Wait for text | `playwright_browser_wait_for` |

## Connection protocol

The MCP server owns the browser process. Tools are stateless calls against the current page. If the page context is lost, re-navigate rather than guessing state. Tabs are managed with `playwright_browser_tabs`.

## Security

- Never paste secrets into pages you do not control.
- Never accept unexpected dialogs without checking what they carry.
- The persistent profile holds real sessions. Do not clear cookies or storage without asking.
- If the profile causes startup failures, propose a backup before any reset.
- **Test accounts leave autofill behind.** When a test ends and an account is deleted, the browser keeps its email/password in the autofill profile. After deleting a test account, open the login page, clear the stored credentials for that address (or report that the profile keeps them), and say so explicitly in the handoff. Observed 2026-11-24: a deleted account's email and password were still pre-filled on `/fr/connexion` after the database was clean.

## Tool error playbook

- **Playwright strict mode violation** (`strict mode violation: locator resolved to N elements`): do not guess a new selector. Read the error, then choose one unique selector from the candidates it lists: prefer a role + accessible name (`getByRole("button", { name: "Save" })`), else a stable text, else a `data-testid`. Re-snapshot before retrying, and use `browser_find` with a narrower text when the page offers several matches.
- **`browser_file_upload`**: the native file picker must be open first. Sequence: click the upload control (or the input) so the picker/dialog is triggered, then call `browser_file_upload` with the absolute paths while the dialog is waiting. Calling it before the dialog exists fails, and a path that is not absolute fails too. If the dialog closed, reopen it and retry once.
- After any failed tool call, take a fresh `browser_snapshot` before the next action: the page may have changed, and acting on a stale ref is the usual cause of an ambiguous failure.

## When the page never loads

Check in this order before blaming the app:

1. **Is the server actually up?** `Invoke-WebRequest http://localhost:<port>/ -UseBasicParsing` (PowerShell) — a 200 is proof, a hanging socket is not.
2. **Is the port already taken by another session?** Next refuses a second `next dev` with *"Another next dev server is already running"* and names the PID. Work against that server, or stop it explicitly; do not start a third.
3. **Do fonts fail while the page renders?** `next/font` fetches Google fonts at build/start. On a network with broken IPv6 (`ENETUNREACH`) or a dead local DNS, the server answers 500 with `Module not found: Can't resolve '@vercel/turbopack-next/internal/font/google/font'`. Confirm with `node -e "fetch('https://fonts.gstatic.com').then(r=>console.log(r.status)).catch(e=>console.log(e.cause?.code))"`. If Node fetches but the bundler does not, run the dev server with `--webpack`: `npx next dev -p <port> --webpack`. That bypasses the Turbopack font loader without changing the app.
4. **Did a cache purge break the build?** Never delete `.next` while a dev server is running — Next panics on a missing `*.sst`. Stop the server first, then purge.

Report which check failed; "it does not work" is not a diagnosis.

## When the profile fails

Inform the user, propose a backup of `playwright-profile`, and only reset after explicit consent. A corrupted profile is never an excuse to switch to Chrome or to an ephemeral context.

## Concurrent sessions: one shared browser, one tab each

Novahiz runs one browser with one profile. `scripts/playwright-launch.mjs` starts it once and attaches every session over CDP:

- the first session launches Edge with `playwright-profile`, the one carrying your logins;
- every later session attaches to the same process and works in a tab of its own;
- no session ever starts a second browser or a sibling profile;
- a stale session lease, or a launch lock left by a dead launcher, is reclaimed automatically.

Before any navigation, open your own tab (`playwright_browser_tabs` with `action: "new"`). Never select or close a tab you did not open, and never close the browser: another session may be working in other tabs of the same window.

Inventory and cleanup (from the Novahiz home, or the repo during development):

```bash
node scripts/playwright-launch.mjs --status          # shared browser + attached sessions
node scripts/playwright-launch.mjs --release <pid>   # free a stale session lease
node scripts/playwright-launch.mjs --stop            # close the shared browser (no session working)
```

Rules:

- Never kill other Edge processes. `--stop` is the only way to close the shared browser, and only when no session is working.
- Tab isolation over CDP is cooperative, not enforced: the whole context is visible to every attached session. The discipline above is the isolation.
