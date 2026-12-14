# Review, feat/single-use-tokens (third pass, commit e60e532), 2026-12-14

**Reviewed by**: Sonnet 5.5 (author on opus)
**Scope**: 5 files in e60e532 (3 of code and test: `src/auth.ts`, `src/auth.test.ts`, `src/types/next-auth.d.ts`, plus the spec and the second review), branch vs main, head e60e532
**Verdict**: Approve with nits

## Summary

The commit dates a password sign in from `provedAt`, taken before the account is read, and refuses the sign in when the stored `passwordHash` changed during the bcrypt compare. I traced it against `resetPassword` and the Auth.js source. It closes the window the second review described for the common case (a reset saved while the old password is being compared). One narrow window is left, because the reset's `now` is still taken before its write. I found no blocker or major. `npx tsc --noEmit` is clean and `src/auth.test.ts` passes (55 tests). I did not run Playwright (unconfirmed).

## Minor

### 🟡 A reset whose write is slower than a sign in can still lose, `src/lib/auth/service.ts:151`

**Problem**: `sessionsValidFrom` is `now`, read at line 151, but the write lands at line 153 or later. The sign in survives when `provedAt >= now` and the exists check (`src/auth.ts:114`) runs before the write lands.

Exact interleaving (R is the reset, S the sign in):

1. R: token claim, then `hashPassword`, then `now = t0`.
2. S: `provedAt = t0 + 1` ms, `findOne` reads the old hash, bcrypt compare (about 250 ms at cost 12), `exists` still sees the old hash because R has not written yet.
3. R: the `updateOne` commits (hash and `sessionsValidFrom = t0`) after S's `exists`.
4. S: the jwt callback rereads the user, `authAt (t0 + 1) >= validFrom (t0)`, so the session is kept with the old password.

This needs the gap between `now` and the commit to be longer than S's compare, so a stalled primary, a failover or a retry. Clock difference between instances also helps it: if the sign in instance runs ahead by about 250 ms or more, a normal round trip is enough. Without a stall or such a skew a round trip is a few ms and bcrypt is hundreds, so S cannot fit in it. If S starts before `now`, the date check revokes it. If S's `exists` runs after the commit, the recheck refuses it. I did not reproduce it (unconfirmed).

**Why it matters**: A very narrow gap in AC-13, now smaller than the one the second review found. It needs an attacker with the old password who also times a sign in against a slow reset write.

**Suggested fix**: Take the reset's time from the database, for example an update pipeline with `$$NOW` for `sessionsValidFrom`, so the date and the new hash are the same moment. Or accept it and say so in the comment above `now`. Passing the compared hash to the jwt callback and comparing it to the reread `passwordHash` would close the sign in half too, and covers a stall longer than the compare.

### 🟡 The log says `wrong_password` when the password was right, `src/auth.ts:119`

**Problem**: When `exists` finds the hash changed, the code logs `reason: "wrong_password"`. The `reason` union in `src/lib/auth/security-log.ts` has no value for "password changed during the check".
**Why it matters**: A support or abuse search for a reset that raced a sign in finds an event that says the password was wrong. The charge is also kept on both budgets (IP and account), as for a wrong password. That is right for a sign in the attacker side would send, and the legitimate user who loses this race (they typed the old password during their own reset) only costs one attempt.
**Suggested fix**: Add a reason such as `password_changed`, or accept the shared reason and mention it in the comment.

## Nits

- ⚪ `src/auth.test.ts`, no test shows `provedAt` stays out of the token (`expect(token).not.toHaveProperty("provedAt")`), and none shows the other providers fall back to `Date.now()` for `authAt`. The code is right (the jwt callback only copies `authAt`), but a regression that spreads `user` into the token would pass.
- ⚪ `src/auth.test.ts:179`, no test for `UserModel.exists` throwing. I traced it: the throw leaves `authorize`, Auth.js wraps it in `CallbackRouteError` (an `AuthError`), `loginAction` shows the generic invalid message, no `sign_in_failed` line is logged and both budgets stay charged, as with a `findOne` that throws. Reasonable, but untested and unlogged.
- ⚪ `src/auth.ts:112`, the `valid` constant is now a boolean or a document. Fine at run time, but `Boolean(...)` or two named steps would read more clearly.

## Answers to the questions

- **Remaining ordering**: Yes, one narrow one, in the first Minor. Every other ordering is covered: S1 before `now` is revoked by the date, S2 after the commit reads the new hash, S4 after the commit is refused, and a commit between S4 and the jwt reread is revoked unless S1 is at or after `now`.
- **Does `provedAt` reach jwt, can it leak or be supplied**: It reaches the jwt callback. `@auth/core` `callback/index.js` (lines 231 to 259) passes the object `authorize` returned as `user`, unchanged. The `defaultToken` is built from name, email, picture and sub only, and the callback copies only `authAt` into the token, so it does not reach the cookie, the session or `/api/auth/session`. A caller cannot supply it: the credentials body is only read through `loginSchema`, and the returned object is built by hand. GitHub's `user` has no such field.
- **Wrongly refused**: Not in practice. After a reset the next sign in starts seconds later, far past `now`. Skew between instances would have to exceed that gap. The margin is about 250 ms smaller than before, since `authAt` used to be taken after the compare. `linkGithubAccountAction` is fine: `completePendingGithubLink` writes neither `passwordHash` nor `sessionsValidFrom`, so the recheck matches. The only writers of `passwordHash` are reset, the unverified login link branch and the GitHub takeover, and each of them should refuse the old password.
- **Recheck fails or throws**: A failed recheck returns null with no refund (both budgets stay charged) and logs `wrong_password`. A throw becomes a generic invalid message, charged and unlogged. See the Minor and the second nit.
- **Magic link, onboarding, GitHub**: Magic link and onboarding have a similar window: the token is claimed, then a reset lands, then `authAt = Date.now()` is later than the reset's date and the session survives. It is a few round trips wide, not a bcrypt wide, and needs a live link in hand. The author's reason is correct for the unverified magic link branch, which writes `sessionsValidFrom` itself, and for onboarding. It does not hold for a verified account, where nothing is written, so an early date would be safe there. GitHub is covered by itself: the jwt callback finds the user by `githubId`, and the reset unsets it, so a sign in that races a reset ends with `user_missing`.
- **Timing**: No new signal for a caller without the password. The extra query runs only after bcrypt returned true, so wrong passwords and unknown accounts cost what they did. The right password path already did two rate limit writes.
- **Tests**: The two new tests are real. One makes `exists` return null and expects null. The other advances fake timers 250 ms inside `verifyPassword` and expects the jwt callback to return null. With the old code (`authAt` after the compare) the second would get a session, so it fails when the behavior breaks. Gaps are in the nits.
- **Spec edit**: Step 6 and the table row match the code.

## Earlier reviews

- First review: both minors were handled in the second pass, and I found nothing open from it.
- Second review, Minor 1: the `image` and `emailVerifiedAt` snapshot part is unchanged and not in this commit. The `sessionsValidFrom` clock part is mostly resolved by this commit, with the residual window above. Its nits are untouched here, and I do not repeat them.

## Strengths

- The fix follows the real cause: the old code dated the session after the slow step. The comment at `src/auth.ts:87` and `:110` explains why in plain words.
- Short circuit `&&` keeps the extra query off the wrong password path, so it adds no timing difference and no load for guessers.
- The author kept the other providers on `Date.now()` and gave the reason, which is correct for the unverified magic link branch.
- The `User.provedAt` type in `src/types/next-auth.d.ts` says it is never stored or sent, and I confirmed that.

## Test coverage

Good for the changed behavior. The refusal and the date only case are covered with real assertions. Not covered: `exists` throwing, and `provedAt` staying out of the token. Slice 5 (full suites, baseline compare) is deliberately outstanding.
