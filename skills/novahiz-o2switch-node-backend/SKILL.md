---
name: novahiz-o2switch-node-backend
description: Design and deploy a Next.js/Node backend on O2switch shared hosting through Phusion Passenger: environment variables, webpack build, restart, cron constraints, absence of Docker and arbitrary ports, and diagnosis of false deployment successes. Use when deploying to O2switch, Passenger, webpack builds, cPanel cron, leaving Supabase or removing Docker assumptions.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-o2switch-node-backend

## Verified constraints

- Node 24 is available through Passenger; there is **no docker/podman**, no root and no arbitrary port.
- Server build: `npm run build -- --webpack`; copy `.next/static` and `public/` into `.next/standalone`, then restart the application in cPanel.
- Native compilation is blocked by default: avoid native dependencies or request an unlock.
- Scheduled work must use cPanel cron or a protected endpoint, not a resident daemon.

## Rules

1. Never assume a successful build means a deployed build: verify the file on the server and restart.
2. Never overwrite an existing configuration blindly: check date and size before and after.
3. If archive extraction fails silently, use `python3 -m zipfile -e`, then verify the contents.
4. Keep secrets out of the repository; ignore `.env.local` and `project-memory`.
5. Verify the application with a real HTTP request after restart.
6. Keep a rollback path: previous archive plus database backup.

## DONE WHEN

- `curl https://<domain>/api/health` → 200.
- Server build shows the route table.
- Modified files are present on the server (date and size checked).
- Cron execution is tested with evidence.
