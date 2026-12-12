# Browser: one instance, one profile, one tab per session

Novahiz runs a single Playwright browser for every session on the machine.
The first session that needs it starts Edge with the persistent profile
(`~/.opencode/playwright-profile`, `NOVAHIZ_PLAYWRIGHT_PROFILE` to move it);
every later session attaches to that same process over CDP and works in its
own tab. A second browser process, or a second profile, is never started.

## Why

A Chromium profile can be held by only one process: the second launch fails on
the singleton lock, and the session is left without a browser. The previous
answer gave each session a sibling profile (`playwright-profile-1`, `-2`, …).
That avoided the lock but multiplied browser instances and split the login
state: a site logged in from one session was anonymous in the next, which is
exactly what the single-profile rule forbids.

## How

`scripts/playwright-launch.mjs` is the MCP entry point. It:

1. takes a launch lock (`browser.lock/`, atomic `mkdir`);
2. reuses the recorded browser when its pid is alive and its CDP endpoint
   answers, otherwise launches Edge with `--remote-debugging-port` on the single
   profile and waits for CDP;
3. records the browser in `browser.json` and this session in
   `session-<pid>.json` under `~/.opencode/playwright-leases/`
   (`NOVAHIZ_PLAYWRIGHT_LEASES` to move them);
4. starts the Playwright MCP with `--cdp-endpoint=http://127.0.0.1:<port>`.

```
node scripts/playwright-launch.mjs --status        # shared browser + attached sessions
node scripts/playwright-launch.mjs --release <pid> # drop a stale session lease
node scripts/playwright-launch.mjs --stop          # close the shared browser
```

A stale browser entry (dead pid), a stale session lease or a lock left by a
dead launcher is reclaimed on the next call; nothing blocks forever.

## The limit, stated honestly

A CDP connection exposes the whole browser context. Tab isolation is therefore
**cooperative**, not enforced: the agent rule is to open its own tab first
(`browser_tabs` `action: "new"`), never select or close a tab it did not open,
and never close the browser. What is structurally guaranteed: no session ever
kills the shared browser, and a session's exit releases only its own lease.

On platforms without a CDP-capable browser (WebKit on Linux/macOS), the single
profile is kept and sessions are serialised: the second session is refused with
a clear message rather than given a parallel profile.
