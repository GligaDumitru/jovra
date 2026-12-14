# Review, feat/single-use-tokens, 2026-12-14

**Reviewed by**: Sonnet 5.5 (author model not stated)
**Scope**: 29 files, branch vs main
**Verdict**: Approve with nits

## Summary

Slice 4 of spec 0002. Magic link, reset and verification tokens are now claimed with one `findOneAndUpdate`. Verification moves to a `/verify-email` page with a confirm button, and the old route only redirects. A reset clears every field in the spec table, unlinks GitHub with `$unset` and sends a security email. The 72 byte rule, the `after()` move for forgot password, the shared `useUrlToken` hook and `no-referrer` on three pages are in place. I found no blockers or majors. `tsc` is clean, eslint on the touched auth files is clean, and 419 unit and component tests pass. I did not run Playwright or knip (unconfirmed).

## Minor

### 🟡 Forgot password work failure is now silent, `src/app/actions/auth.ts:128`

**Problem**: `after(() => requestPasswordReset(...))` has no catch. A failed database connection or `save()` inside it used to surface as an error to the user. Now the user sees the success message and the failure only reaches Next's default logging.
**Why it matters**: A broken reset flow (database down, bad Resend key is already caught inside) would look healthy to the user and carry no context in the logs.
**Suggested fix**: Wrap the callback in a catch that logs the error name only, in the style used elsewhere in this change. Add one test for the throwing case.

### 🟡 Reset claims the token before the work that can fail, `src/lib/auth/service.ts:137`

**Problem**: The token is cleared first, then bcrypt runs and the update is applied. A crash or database error after the claim leaves the user with no working link and no password change.
**Why it matters**: This is the cost the spec accepts ("ask for a new link"), so it is not a defect. But the failure is silent for the user: the action returns a generic error with no hint to request a new link.
**Suggested fix**: Optional. Wrap the second step so a failure after the claim logs an event with the user id, and tell the user to request a new link. At minimum confirm the form copy covers it.

## Nits

- ⚪ `src/lib/auth/service.ts:322`, `verifyLoginLinkToken` hands the pre update document to `completePendingGithubLink` and returns it to `auth.ts`. It works today (the link step filters on the stored `emailVerifiedAt`, and `auth.ts` reads only id, email, name), but a short comment on the stale snapshot would protect future edits.
- ⚪ `src/app/verify-email/page.tsx:11`, the page `title` is hard coded English, the same as the other auth pages. Fine as is, noting for later.
- ⚪ `src/lib/rate-limit.ts:236`, the comment above `rateLimitResponse` is correctly placed now. Nothing to do.

## Strengths

- Every token path claims in one query that also checks expiry, so two concurrent requests cannot both win. Unit tests assert the filter and the clearing.
- `resetPassword` follows the spec table field by field, uses `$unset` for `githubId` (with a comment about the unique index), and keeps a failed email from undoing the reset. The log lines carry the user id only.
- `verifyLoginLinkToken` filters the unverified branch on `emailVerifiedAt: null` and logs only when `modifiedCount > 0`, so a race does not wipe a password a verification link just confirmed or log twice.
- `useUrlToken` keeps the token in state so a failed submit can be retried while the address bar is cleaned. It is shared by all three forms.
- The legacy `/api/auth/verify-email` link keeps working (it forwards to the page), so mail already sent is not broken.
- Messages added to all four catalogs. The e2e specs cover the open without press, one use only, reset ending other sessions and the 73 byte case with accents.

## Test coverage

Good. `service.test.ts` was reworked for the single step claims, with new tests for the reset field clearing, unverified branch race and email failure. Action, form, validation (byte count, accented case) and email tests were added. The `after()` callback is exercised through a mock. Not covered: `requestPasswordReset` throwing inside `after()` (see minor). The e2e specs and header specs were read but not run, so they are unconfirmed. Slice 5 (full suites, baseline compare) is deliberately outstanding.
