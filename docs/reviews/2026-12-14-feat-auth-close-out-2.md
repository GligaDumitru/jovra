# Review, feat/auth-close-out (GitHub sign in race fix), 2026-12-14

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 3 files, uncommitted
**Verdict**: Approve with nits

## Summary

Two GitHub sign ins at once with the same identity could end with one visitor sent to /link-account while the account already had their GitHub id. The change adds `githubId: { $ne: githubId }` to the write that stores a pending link, and returns `true` when that write matches nothing. The fix is correct and safe for the race it targets. One other way to match nothing (account deleted) is handled in a harmless but not ideal way. The tests cover the new branch with mocks only.

## Minor

### 🟡 A deleted account also counts as "matched nothing", `src/lib/auth/github.ts:231`

**Problem**: `matchedCount === 0` has two causes: (1) the account now has this GitHub id (the race being fixed), or (2) the account was deleted between the read at line 200 and the write. The code treats both as a successful sign in. In case (2) the `jwt` callback in `src/auth.ts` looks up by `githubId`, finds nobody, and returns `null`, so the visitor is signed out with no explanation (the same "signed out" symptom the change fixes, in a much rarer case).
**Why it matters**: Not a security hole. The `jwt` callback is the real gate and it signs nobody in unless an account holds that exact GitHub id, so `true` here never grants a session by itself. It is only a poor experience in a very narrow window.
**Suggested fix**: Optional. Either accept it and say so in the comment, or on zero matches re-read by `githubId` and only return `true` if the account is there, otherwise send the visitor to the sign in again. Mention it in the spec's accepted risks if left.

### 🟡 The tests do not exercise the real query, `src/lib/auth/github.test.ts:199`

**Problem**: Everything is mocked. The two `it.each` cases ("created", "took over") produce identical mock calls, since `updateOne` is stubbed to return `matchedCount: 0` in both. They differ only in `emailVerifiedAt` on the stubbed account. Nothing proves that `$ne` really matches an account with the field absent, or does not match one holding this id. Nothing covers the deleted account case either.
**Why it matters**: A regression to the filter itself (for example dropping it) is caught only by the exact-arguments assertion in "never links a verified account silently". A regression that drops the `matchedCount` check is caught by the new test. Both are covered, but only at the mock level.
**Suggested fix**: Optional. One integration test against the e2e or in memory database with two concurrent sign ins would settle it. A test for the deleted account case would document the chosen behavior.

## Nits

- ⚪ `src/lib/auth/github.test.ts:199`, the "created" and "took over" cases check the same code path; a short comment saying they are labels for the story, not different paths, would help.

## Checks of the behavior (traced by hand)

- Ways `updateOne` can match nothing: account now holds this `githubId` (created or taken over by the other request, or linked through the password or magic link flow), or the account was deleted. Nothing else: an absent or `null` `githubId` and a different `githubId` both match `$ne`, so the pending link is still written for them, as before.
- Caller: `signIn` callback in `src/auth.ts` passes the result straight through; `true` lets Auth.js continue to the `jwt` callback, which for GitHub looks up by `githubId` only. In the race case the account has that id, so the session is issued. Safe: the person is the GitHub identity that owns the account, the same result as step 1 of the flow on a later attempt.
- Takeover race: the other request's takeover already cleared the pending fields. Skipping the write means no stale pending link is left on a linked account. Before this change the write could put one there.
- The pending write cannot throw a duplicate key error (those fields are not unique), so the retry in `resolveGithubSignIn` is unaffected.
- Mongoose 9 `updateOne` returns an object with `matchedCount`; the destructuring is fine. Existing tests that reach this line were updated to mock a result, so none would throw on `undefined`.

## Strengths

- Small, targeted fix at the exact write that races, with a comment that says why.
- Using `matchedCount` (not `modifiedCount`) is right: re-storing an identical pending link still counts as a match.
- Existing exact-arguments test was updated to pin the new filter.

## Test coverage

Configured (vitest). I ran `pnpm exec vitest run src/lib/auth/github.test.ts`: 28 passed. The new branch is covered by mocks (both a regression removing the `matchedCount` check and one removing the filter would fail a test). Not covered: the real database behavior of the filter, the deleted account case, and the `jwt` callback follow up (no test links the two).
