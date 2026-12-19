---
name: novahiz-secure-auth
description: Implements secure authentication without an external identity provider: database-backed sessions, hashed passwords, email OTP, password reset, roles and cookies. Use when building custom authentication, session cookies, OTP, password reset or role-based access control.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-secure-auth

## Objective

Provide an authentication system that replaces Supabase Auth with explicit, testable security properties on a host without an identity service.

## Sources

OWASP Password Storage, Session Management, Forgot Password and Authentication cheat sheets. Node.js `crypto.scrypt` (no native dependency). Resend REST for email delivery.

## Security rules

1. Password: `scrypt` with a per-user random salt, documented cost parameters and constant-time comparison.
2. Session: opaque 32-byte token, **hashed at rest**, expiry, revocation and rotation on login.
3. Cookie: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`; no sensitive data inside.
4. OTP: 6 digits, hashed in the database, 10-minute TTL, at most 5 attempts, single use. Reset tokens are single use with a short TTL.
5. Rate limit by email and by IP for login, OTP and reset endpoints.
6. Store roles in the `profiles` table and verify them on the server for every action.
7. Never accept a role change from the client; only an authenticated admin action can change it.
8. Log security events without storing passwords or OTP codes in clear text.

## Pitfalls observed in this session

- OTP with `create_user:false` fails for a deleted account: return a neutral response that does not reveal account existence.
- Fire-and-forget email calls hide failures: log the failure and return an explicit status.
- Notification templates must use the official logo and support light and dark themes.

## DONE WHEN

- Tests: weak password rejected, two users produce different hashes, expired OTP rejected, reused OTP rejected.
- Revoked session is invalid after logout.
- Admin route denies a client-role session.
- No secret stored in clear text in the database or logs.
