# Review, feat/github-identity, 2026-12-14

**Reviewed by**: sonnet (author on opus)
**Scope**: 17 files, branch vs main
**Verdict**: Approve with nits

## Summary

This branch builds slice 2 of spec 0002. GitHub sign in now uses only a verified email, finds linked accounts by GitHub id, takes over unverified accounts, and sends a security email and log line whenever GitHub is added to an account. I traced the new paths end to end against the installed `@auth/core` 0.41.3 source and found no blockers or majors. The focused unit tests (129) and `tsc --noEmit` pass. The findings below are small.

## Minor

### 🟡 A database error while finishing a magic link can fail the sign in, `src/lib/auth/service.ts:316`

**Problem**: The comment says the result of `completePendingGithubLink` is ignored and "the sign-in stands on its own". Only a `false` result is ignored. The helper rethrows any database error that is not a duplicate key, and `recordGithubLinked` can also throw before its own try block (for example from the log call).
**Why it matters**: The login token and the unverified account changes are already saved by then. A transient database error at that point makes `verifyLoginLinkToken` throw, so the visitor sees an error and has to ask for a new link. This is rare, but the comment promises the opposite.
**Suggested fix**: Wrap the call in a try and catch, log the error name only, and carry on. Or change the comment to say what really happens.

### 🟡 A failed link after a right password does not refund the attempt, `src/lib/auth/service.ts:403`

**Problem**: When `completePendingGithubLink` returns false (link expired, replaced, or the GitHub id was taken by another account), `linkGithubAccount` returns `LINK_EXPIRED` before `refundAccountAttempt` runs.
**Why it matters**: The person proved the right password and still pays one failed attempt. The cost is small (one of 20), so I rate it minor.
**Suggested fix**: Refund the attempt before returning the expired error, since the password was correct.

## Nits

- ⚪ `src/lib/auth/github.ts:61`, a 403 or 404 from `/user/emails` (for example the `user:email` scope was revoked) shows "GitHub did not respond". The message could be more exact, but the spec asks for this wording on any lookup failure, so only change it if you want to.
- ⚪ `src/lib/auth/github.ts:30`, the last fallback `verified[0]` could pick a `users.noreply.github.com` address if GitHub ever lists no verified primary. A new account would then get that address. Rare, so consider skipping noreply addresses.
- ⚪ `src/lib/auth/github.ts:107`, the linked email is awaited inside the OAuth callback with no timeout of its own. A slow Resend answer delays the sign in. The spec accepts sending before the action returns, so this is only worth a look when you do the `after()` work in slice 4.

## Strengths

- Identity is the key everywhere it should be. Step 1 looks up by `githubId` alone, and the `jwt` callback no longer looks up by email. I checked that `@auth/core` passes a random `user.id` for GitHub, so using `account.providerAccountId` is right.
- I confirmed that the built in GitHub `profile()` does not fetch emails again, so `email: null` from the custom `userinfo.request` really reaches the `signIn` callback. `profile` is passed through, so `emailLookupFailed` works.
- The takeover is one `findOneAndUpdate` filtered on `emailVerifiedAt: null`. Mongo matches a missing field with `null`, so older documents without the field are handled. If someone verifies in between, it falls back to the pending link path. The `authAt` set in `jwt` is not earlier than `sessionsValidFrom`, so the new session survives its own revocation stamp.
- Concurrency is handled: one retry on a duplicate key for two first sign ins, and `completePendingGithubLink` checks expiry, the pending id and verification in the same query as the change. A taken GitHub id returns the expired error.
- Mixed case emails from GitHub are fine, because the model lowercases in queries and on create (I checked the Mongoose cast).
- Logs carry the user id only, and the error paths log error names, not messages.

## Test coverage

Good for the logic that changed. `github.test.ts` covers email picking, lookup failure, new user, takeover, verified match, the retry and its limit, link completion and a failing email. `auth.test.ts` covers the provider config, the `signIn` hand off and the `jwt` lookup by GitHub id. The e2e test covers the two new login messages in two languages. Not covered: the two minor points above (a thrown error from the link helper inside `verifyLoginLinkToken`, and the refund on a failed link). I did not run e2e or anything against a real database.
