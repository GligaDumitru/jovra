# Auth

## Overview

Sign in and account security, built on Auth.js (`next-auth` v5 beta) with JWT sessions. Providers: GitHub, email plus password (Credentials), and a passwordless magic link (a second Credentials provider). Config lives in `src/auth.ts`.

## Key files

| File                 | Owns                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `src/auth.ts`        | Auth.js config: providers, JWT session, callbacks                                             |
| `src/auth.config.ts` | `proxyAuthConfig`: the light config `src/proxy.ts` runs, with no database call                |
| `dal.ts`             | `getSession` (request cached) and `requireUser`, the authoritative check                      |
| `service.ts`         | Register, verify email, reset password, login link flows                                      |
| `github.ts`          | GitHub sign in: verified email lookup, linking, takeover of unverified accounts               |
| `security-log.ts`    | One JSON line per security event, user id only                                                |
| `password.ts`        | bcrypt hashing and comparison                                                                 |
| `tokens.ts`          | Random tokens; only the SHA-256 hash is stored                                                |
| `src/proxy.ts`       | Optimistic redirect for `/dashboard` and `/account`; sets the anon draft cookie on `/builder` |
| `src/app/api/auth/*` | Route handlers for each flow                                                                  |

## Conventions

- Every Route Handler and Server Action calls `requireUser()` (or resolves the anon draft) itself. `src/proxy.ts` is a UX redirect only, never the security check.
- `src/proxy.ts` never imports `src/auth.ts` or anything that reaches the database (spec 0009, AC-3); `src/proxy.test.ts` checks it.
- Run the authorization check before any expensive work (rendering, AI calls, uploads).
- Store only token hashes; the raw token goes only into the emailed link.
- Claim a token in the same query that matches it (`findOneAndUpdate`), never read then clear. In `service.ts` every claim goes through `claimTokenField`, which returns the account as it was before the claim.
- Look GitHub accounts up by `githubId`, never by email. Trust only an email GitHub marks verified.
- Log security events through `logSecurityEvent`; never an email, name, token, password or IP address. A failure log takes the error's name only (`error instanceof Error ? error.name : "unknown"`), never the error object, which can quote an address.
- Auth flows are rate limited (`src/lib/rate-limit.ts`, backed by the `RateLimit` model).

## Gotchas

- The `jwt` callback in `src/auth.ts` is the only place a session can end early (deleted user, 90 days after sign in, `sessionsValidFrom`). When MongoDB cannot be reached it keeps the cookie and returns a session with no `user`, so check `session?.user`, not `session`.
- Two requests can race on one account. Put the condition in the write itself; an account read a moment earlier may be out of date (see the pending link write in `github.ts`).
- Remove `githubId` with `$unset`, never set it to `null`: its unique index allows only one `null`.
- Signed out visitors can build a resume: they are identified by the anon draft cookie (`src/lib/resume/anon-cookie.ts`), not a session. Resume access checks must handle both.
- `next start` on a non default host needs `AUTH_TRUST_HOST=true` (the e2e server sets it).

Rules and accepted risks: [spec 0002](../../../docs/specs/0002-harden-auth-and-sessions.md).

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
