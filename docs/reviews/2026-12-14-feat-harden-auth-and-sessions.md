# Review, feat/harden-auth-and-sessions, 2026-12-14

**Reviewed by**: sonnet (author on opus)
**Scope**: 24 files, branch vs main (merge base bf80b81)
**Verdict**: Approve with nits

## Summary

This change builds slice 1 of spec 0002. The register, forgot password, reset password and link account forms are now limited in the server actions, the three duplicate API routes are deleted, the login form gets a second budget per account, and security events are logged as JSON lines. I traced the paths and found no blocker and no major problem. The remaining points are a few edge cases, one half finished acceptance criterion and some stale comments.

## Blockers

None.

## Major

None.

## Minor

### 🟡 The verify email route is still limited per caller, not per address, `src/app/api/auth/verify-email/route.ts:13`

**Problem**: AC-2 says verify email is limited per IP address even when signed in. This route still uses `consumeRateLimitForCaller`, which keys on `user:<id>` for a signed in visitor.
**Why it matters**: A signed in caller gets a separate budget from their address. Low risk, since the tokens are long random values. It is probably intended to move with the verify email slice (AC-8), but the scope file ticks AC-2 as done for slice 1.
**Suggested fix**: Either switch it to the per address helper now, or note in the scope file that the verify email part of AC-2 lands with slice 4.

### 🟡 Anyone can exhaust the recovery paths for a chosen victim, `src/app/actions/auth.ts:115` and `src/lib/rate-limit.ts:152`

**Problem**: `forgotPasswordAction` and `requestLoginLinkAction` both spend the same `email-send` bucket, keyed on the recipient (20 per hour). Twenty requests naming the victim's address use it up. Combined with 20 failed passwords on the same address (AC-3), the victim cannot use a password, a reset email or a magic link for the rest of the window, while the lockout message tells them to "sign in with an email link".
**Why it matters**: This is a targeted denial of service on one account. The spec accepts a per account password lockout, but it did not weigh that the suggested fallback shares a limit that an attacker can drain just as cheaply. The attacker's own address is not blocked, because the first limit hit is the recipient one.
**Suggested fix**: Decide and record whether this is accepted. If not, give the magic link its own recipient bucket or raise it, or cap how fast one source can drain a recipient bucket. At minimum add it to the accepted risks in the spec.

### 🟡 The link account form reveals whether an email has a pending GitHub link, `src/lib/auth/service.ts:376`

**Problem**: With no pending link the answer is "expired" and returns fast. With a pending link the answer is "Incorrect password" and takes a bcrypt round. So the message and the timing both tell a caller which emails have a live pending link. The account budget is also spent only in that case.
**Why it matters**: This is what AC-1 asks for, and the leak is small (only a window of minutes after someone starts a GitHub sign in, and only for emails that are already verified accounts). It does confirm that an account exists for that email in that window. Unconfirmed: whether timing differences are measurable over the network.
**Suggested fix**: Accept and record it, or run the decoy hash on the "no pending link" branch so timing matches and keep the message difference as the known cost.

### 🟡 The IP key trusts the first `x-forwarded-for` entry, `src/lib/rate-limit.ts:92`

**Problem**: `callerIp` uses the leftmost value. On Vercel the platform sets it, so it cannot be chosen by the client (I could not confirm the deployment setup from the repo, only the comment). Anywhere the app sits behind a proxy that appends instead of replaces, a caller can rotate the header and get a new budget for every request. If neither header exists, every caller shares the key `ip:unknown`, so one busy visitor can use up the signup or auth budget for everyone.
**Why it matters**: This diff makes the IP the only key for signup, reset, link account and magic link confirm, so its weaknesses now matter more. The per account bucket still protects password guessing in either case.
**Suggested fix**: Document the Vercel only assumption in `src/lib/auth/AGENTS.md`. Consider preferring `x-real-ip` or the last trusted hop, and treat a missing header as a distinct, logged case rather than a shared bucket.

### 🟡 Refunds can hand back budget in the wrong window, `src/lib/rate-limit.ts:134`

**Problem**: `refundRateLimit` computes the window from the time of the refund. If the window rolled over between the charge and the refund, the refund lowers the new window's count instead (the `count: {$gt: 0}` guard stops it going negative).
**Why it matters**: Worst case is one extra attempt around a window edge. The same trick lets a caller with a working account interleave successful logins to keep the per address budget topped up, so the IP limit is weaker than 100 per 15 minutes for such a caller. The per account limit on the target is not affected.
**Suggested fix**: Accept it and say so in the comment, or return the window id from the charge and refund that one.

## Nits

- ⚪ `src/app/actions/auth.ts:93`, the comment says the limit is "keyed on the address, like every limit in this file that is not on a recipient", but `requestLoginLinkAction` and others still use other keys. Reword.
- ⚪ `src/lib/rate-limit.ts:187`, the comment "A rate-limited response for Route Handlers" now sits above `refundRateLimitForCaller` instead of `rateLimitResponse`. Move it.
- ⚪ `src/app/actions/auth.ts:47`, the new `TOO_MANY_REQUESTS` text is English only while `tooManyPasswordAttempts` is translated. Consistent with the other action errors in this file, and the spec says "existing", so fine, but it conflicts with the AGENTS.md rule on translated strings.
- ⚪ `src/lib/auth/service.ts:372`, the error code strings (`no_pending_link`, `wrong_password`) are returned but the action only reads `rate_limited`. Fine for now, drop them if nothing uses them.

## Strengths

- The limiter uses one atomic upsert with the window in the `_id`, a TTL index to clean up, and reserve then refund instead of check then charge. A database failure throws, so the limiter fails closed, not open.
- The account key is trimmed and lowercased, and the User model lowercases and trims too, so changing case does not open a second budget. Wrong password, unknown email and unverified account all cost the same bcrypt work.
- I confirmed in the installed `@auth/core` and `next-auth` that a `CredentialsSignin` subclass thrown in `authorize` reaches `loginAction` as an `AuthError` with its `code` (server side `signIn` runs raw and rethrows), so the `rate_limited` mapping works.
- Security log fields are a closed set: event, provider, bucket, reason and user id. No email, name, token, password or IP appears. The user id is logged only for existing accounts.
- The three deleted routes have no remaining callers in `src`, `e2e`, `next.config.ts`, messages or public files. The only mentions are in specs and old reviews.
- The e2e changes only add a seeded lockout user and change a cooldown timestamp in the e2e database. I found no change to production env handling. The noop mail guard in `src/lib/env.ts` (refuses noop unless the app URL is localhost) is untouched, only its comment changed.

## Test coverage

I ran `pnpm vitest run` on `src/lib/rate-limit.test.ts`, `src/lib/auth`, `src/auth.test.ts` and `src/app/actions/auth.test.ts`: 8 files, 164 tests, all passed. New logic is covered: limiter window and refund, the account bucket, the rate_limited mapping, the pending link gating, and the log fields. I did not run e2e (not allowed), so the new lockout spec in `e2e/rate-limit.spec.ts` is unverified. One unconfirmed risk there: all e2e specs share one IP key, and the signup (50 per hour) and auth attempt (100 per 15 minutes) budgets are now per address for every register and reset form, so a full run could hit them. No test covers the shared `ip:unknown` fallback.
