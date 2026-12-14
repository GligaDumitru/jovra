# Review, feat/single-use-tokens (second pass), 2026-12-14

**Reviewed by**: Sonnet 5.5 (author on opus)
**Scope**: 31 files, branch vs main (head a0db36c)
**Verdict**: Approve with nits

## Summary

Slice 4 of spec 0002: single step token claims, `/verify-email` with a confirm button, a full recovery reset with a security email, the 72 byte rule, `after()` for forgot password, `useUrlToken`, and `no-referrer` on three pages. I traced the service code against the spec's Cleared fields table and found no blocker or major. The one real gap is that `resetPassword` decides two of the table rows from a snapshot taken before its second update, so a concurrent GitHub link can leave a picture behind. `npx tsc --noEmit` is clean and 421 unit and component tests pass (24 files in auth, actions, components, validations, email). I did not run Playwright, knip or the build (unconfirmed).

## Minor

### 🟡 Reset decides `image` and the clock from state read before the write, `src/lib/auth/service.ts:144`

**Problem**: The second update in `resetPassword` is built from the document returned by the claim. Two things go stale in the gap, which includes a bcrypt hash.

- `user.githubId` picks whether `image` is set to `null` (line 175). If a magic link completes a pending GitHub link after the claim, `completePendingGithubLink` sets `githubId` and `image`. The reset then runs `$unset: { githubId }` but leaves the GitHub picture in `image`. The table says `image` is `null` when GitHub was linked. The same snapshot decides `emailVerifiedAt` (line 177), which only causes a harmless overwrite and a duplicate `email_verified` log line.
- `sessionsValidFrom` is `now`, taken before the write is sent. The `jwt` callback keeps a session when `authAt >= sessionsValidFrom` (`src/auth.ts:279`). A sign in whose password check passed with the old password, and whose `jwt` callback runs after `now` but before the update lands, gets a session that survives the reset. The window is one database round trip plus the time between the password check and the user load. I did not reproduce it, so its reach is unconfirmed.

**Why it matters**: The first is a leftover picture and a broken table row, with no access impact. The second is a very narrow gap in AC-13 ("ends all earlier sessions") that only an attacker timing a sign in against a reset could use.

**Suggested fix**: Make the `image` choice in the update itself (an aggregation pipeline update with a condition on `$githubId`), or read the result of the second update and null the image in a follow up filtered on no `githubId`. For the clock, either accept and note the window in the comment, or take `now` as late as possible. The spec's own "claim first" tradeoff covers the rest.

## Nits

- ⚪ `src/lib/auth/service.ts:140`, a failure after the claim (hash or update throws) leaves the user without a link and writes no log line with the user id. The action throws, the form shows the new `failed` copy, and Next logs the error, so the user is not stuck. A one line `console.error` with the id would help support. This is what is left of the earlier review's second minor.
- ⚪ `src/components/auth/reset-password-form.test.tsx:18`, `unstable_rethrow` is mocked as a no op, so the test proves the catch calls it, not that a redirect error escapes the handler. I read `unstable-rethrow.browser.js` and `server-action-reducer.js` in `node_modules/next`: an internal redirect rejects the action promise with a redirect error, and `isNextRouterError` makes `unstable_rethrow` rethrow it. The real code is right. The e2e "a reset changes the password" covers the real redirect, but I did not run it (unconfirmed).
- ⚪ `src/components/auth/use-url-token.ts:11`, `useState(tokenFromUrl)` keeps the first token for the life of the instance. I believe a page with different search params has its own segment key in the App Router, so a new token remounts the form, but I did not confirm it in the docs. I also did not confirm how a hidden kept alive `/reset-password` behaves on Back (it may show the form with a spent token instead of the missing token text). Both are harmless: the token is single use and a wrong one only gives the invalid link error.
- ⚪ `src/app/actions/auth.ts:51`, the rate limit refusal for reset and verify still returns the English `TOO_MANY_REQUESTS`. This matches the spec (shared text stays English), noted only so nobody flags it later.

## Checked and fine

- `verifyLoginLinkToken` against concurrency: the second update is filtered on `emailVerifiedAt: null`, so a verification link, a reset or a GitHub takeover that lands in the gap is not overwritten, and `email_verified` is logged only when `modifiedCount > 0`. The pending link step filters on the stored `pendingGithubId` and `emailVerifiedAt`, so a reset or takeover that cleared it makes it a no op. A concurrent `requestPasswordReset` that saved before the reset has its new token cleared by the reset (matches the table). One that saves after leaves a live token, but it only goes to the account owner's inbox.
- `$unset` of `githubId` is used, never `null`. Reset keeps `emailVerifiedAt` when set and sets it when empty.
- `auth.ts` actions: limit before the token work, refund only on success, `after()` registered only after the email limits pass, and the catch logs the error name only. The tests exercise the callback, not just that `after` was called.
- `unstable_rethrow` around the reset action is correct per the Next source above. Other errors show the translated `failed` message.
- Translations: es, fr and ro for `VerifyEmailPage` and `ResetPasswordForm.failed` are accurate and follow each catalog's existing wording (`e-mail` in fr and ro, `correo` in es). The en text for `missingToken` matches the string the e2e spec looks for.
- Removed `invalid_token` branch on the login page has no remaining producer (`rg` finds `invalid_token` only as a log reason in `src/auth.ts`).

## Strengths

- Every token path claims in the same query that checks expiry, with tests that assert the filter and the update together.
- The verify page makes the claim a user action, and the e2e test proves that opening the old route changes nothing before the press.
- `useUrlToken` is shared by three forms and keeps the token in state so a failed submit can be retried.
- The reset email and log lines carry no address or token, and a failed email never undoes the reset.

## Test coverage

Good. Unit tests cover the filters, the cleared fields, the unverified race branch, the email failure, the `after()` callback and its error log, the verify action's limit order and refund, both new forms, the byte count and the new email. E2E specs cover open without press, single use, reset ending another device, and the 74 byte accented password. Not covered: the stale snapshot cases in the Minor above. Slice 5 (full suites, baseline compare) is deliberately outstanding.

## Earlier review (`docs/reviews/2026-12-14-feat-single-use-tokens.md`)

Read after forming the findings above.

- **Minor 1, silent failure inside `after()`**: resolved. `src/app/actions/auth.ts:126` now catches and logs the error name only, and two tests cover the callback running after the response and the logged failure.
- **Minor 2, reset claims before work that can fail**: mostly resolved. The form now shows a `failed` message that offers a new link (all four catalogs, tested). No server log line with the user id was added, which I kept as a nit.
- I agree with its nits and strengths. I disagree on one point: it calls `verifyLoginLinkToken`'s stale snapshot a comment only issue. It is safe there, but the same pattern in `resetPassword` is not, which is my Minor above.
