# Review, feat/session-checks, 2026-12-14

**Reviewed by**: sonnet (author on opus)
**Scope**: 8 files, branch vs main (one commit 5873975 plus an uncommitted AGENTS.md change)
**Verdict**: Approve with nits

## Summary

This change finishes slice 3 of spec 0002. The session check in `src/auth.ts` now ends a session when its user is gone, ends it 90 days after the real sign in, treats a database outage as signed out while keeping the cookie, and `src/lib/db.ts` forgets a failed first connection. I traced each claim against the installed `@auth/core` 0.41.3 and `next-auth` 5.0.0-beta.32 source and they hold. The findings below are small: a type that hides a truthy session with no user, a few extra checks during an outage, and tests that lean on mocks.

## What I checked in the library source

- A `jwt` callback that returns `null` makes `session()` in `@auth/core/lib/actions/session.js` push `sessionStore.clean()`, so the cookie is cleared and the body is null.
- A `jwt` callback that throws lands in the `catch` of the same function. It logs, and also cleans the cookie. So a throw signs the person out and clears the cookie. That is why catching the outage is needed, and why other errors still throw ("as today"). Confirmed.
- An outage token is returned, the `session` callback runs, and the token is re-signed and written back with a fresh expiry. The `unavailable` marker therefore sits in the cookie until the next check removes it in step 1 of the callback. Confirmed, harmless.
- `next-auth/lib/index.js` wraps the session callback as `{ user: args[0].user ?? args[0].token, ...session }`. Because the author's callback returns a session with an own `user: undefined` key, the spread overwrites the raw token. So `auth()` has no `user`. Confirmed. If the key were missing, the raw token would leak in as `user`, as the spec says.
- The same callbacks run in every place the session is read: `auth()` in server components, server actions and route handlers (through `getSession` in `src/lib/auth/dal.ts`), the `/api/auth/session` endpoint (core runs the same `session()` function), and `src/proxy.ts` (`handleAuth` calls the same `getSession`). The proxy matcher skips `/api`, so route handlers and the session endpoint do not get a refreshed or cleared cookie from the proxy. A server component cannot set cookies, so only the proxy and the auth endpoints clear a dead cookie. Cookie clearing therefore happens on the next page visit that goes through the proxy. That is acceptable and matches how it worked before.
- Every caller I found uses `session?.user` or `session?.user?.id` (`dal.ts`, `proxy.ts`, `home-cta.tsx`, `header-auth-section.tsx`, `builder/new/page.tsx`, `rate-limit.ts`, `resume/service.ts`). None reads the session as a bare truthy value.
- Sessions issued before this change: a token with `authAt` carries on until 90 days after that time. A token with no `authAt` is ended on its next request, and a token whose `authAt` is older than 90 days is ended at once. The spec's Consequences section says this, so it is a known one time sign out, not a bug.
- `db.ts`: `cache.promise` is cleared only if it is still the attempt that failed, so a newer attempt is not wiped. Concurrent callers share one attempt and all see its failure. The mongoose source confirms `MongooseServerSelectionError` is the error thrown by a failed first `connect()`.

## Minor

### 🟡 `auth()` returns a truthy object with no user during an outage, `src/auth.ts:236`

**Problem**: In an outage `auth()` and `/api/auth/session` return `{ expires: ... }`, not `null`. The type in `src/types/next-auth.d.ts` still says `user` is always present.
**Why it matters**: Every current caller checks `session?.user`, so nothing fails open today. A future `if (!session)` or `if (session)` check would treat an outage as signed in, and the type will not warn about it.
**Suggested fix**: Have `getSession` in `src/lib/auth/dal.ts` return `null` when `session.user` is missing, or make `user` optional in the `Session` type so the compiler forces the check.

### 🟡 Tests lean on mocks for the library behaviour that matters, `src/auth.test.ts:723`

**Problem**: `next-auth` is mocked, so the test only shows that the `session` callback returns `{ user: undefined, expires }`. The claim that `auth()` then has no `user` (spec test plan line 274) depends on the library's spread, which I confirmed only by reading the source. `isDatabaseUnreachable` is also mocked in `auth.test.ts`, and `db.test.ts` mocks `mongoose.connect`, so no test joins a real mongoose error to the outage path, or shows a real reconnect.
**Why it matters**: A library upgrade that changes the spread or the null handling would break the outage behaviour silently.
**Suggested fix**: Add one small test that runs the real `next-auth` session wrapper with the real callbacks, or a test of `getSession` that covers the no user case. I could not run an outage against a real database, per the limits of this review.

### 🟡 `isDatabaseUnreachable` may miss some outage errors, `src/lib/db.ts:57`

**Problem**: It matches server selection errors, network errors and DNS lookup errors. It does not match `MongoTopologyClosedError` or mongoose's "buffering timed out" `MongooseError`. I could not confirm that either can reach a session check. In the mongoose 9.13 source, command buffering only starts once a collection has been closed, and `connectToDatabase()` is awaited first, so I think it is rare.
**Why it matters**: If one of them does occur, the callback throws, and per the source above the user is signed out and the cookie is cleared, which is the thing this change is meant to prevent.
**Suggested fix**: Decide whether those two should count as an outage. If unsure, leave as is and watch the `session_ended` and error logs after release.

### 🟡 An outage costs more than one 5 second wait per page, `src/proxy.ts:11`

**Problem**: The proxy runs the session check, then the page runs it again, so a protected page can wait about 5 seconds twice before any of its own queries. Both log `session_check_unavailable`, and a stale cookie also logs `session_ended` twice in one request.
**Why it matters**: AC-12 says a request waits at most 5 seconds for a connection. That is true per check but not per request. The duplicate log lines make counting outages and expired sessions from logs less exact.
**Suggested fix**: Accept it and say so in the spec, or have the proxy skip its own check during a known outage. No code change is needed to merge.

## Nits

- ⚪ `AGENTS.md`, the uncommitted change (heading level and the upgrade reminders block) is generated by the Next.js CLI. Commit it with the work or restore it, so the tree stays clean.
- ⚪ `src/auth.ts:122`, the comment above the callback is long and mixes the old reason for the callback with the new session rules. Splitting it would help the next reader.

## Strengths

- Step order follows the spec exactly, and the age check runs before the database, so an expired session costs no query.
- Sign in never issues a session when the database fails or the user is missing, since every error throws when `user` is present.
- The `session` callback sets `user` to `undefined` explicitly, with a comment saying why. That detail is easy to get wrong and I confirmed it matters.
- `db.ts` clears only its own failed attempt, which keeps the retry correct under concurrent callers.
- New log events carry the error name only, never the message, and no email, token or IP.

## Test coverage

Commands run: `pnpm exec vitest run src/auth.test.ts src/lib/db.test.ts src/lib/auth/security-log.test.ts` gave 3 files and 60 tests passing. `pnpm exec tsc --noEmit` finished with no errors. I did not run the full suite, lint, e2e or the app.

Covered well: 89 and 91 day ages, a missing `authAt`, a bad or missing `sub`, a missing user on a normal check and on a sign in, an outage then recovery with the same token, a query failing on an open connection, a non outage error that still throws, a sign in during an outage that fails, and the `session` callback shape. In `db.test.ts`, the failed connection retry (including two concurrent callers) and the error classifier with real error classes are covered. Not covered: the real `next-auth` wrapper, a real reconnect, and the double check per request noted above.
