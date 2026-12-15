# Review, feat/resume-data-access (second pass), 2026-12-15

**Reviewed by**: fresh review model (author on Claude Opus 5.5)
**Scope**: 45 files, branch vs main (focus: commits 8a8919c and 79f5d10)
**Verdict**: Approve with nits

## Summary

Commit 8a8919c puts a claimed tombstone back when the restore push matches nothing, and 79f5d10 turns on `sanitizeFilter` globally and wraps the operator filters in `mongoose.trusted()`. Both are correct for the cases they target. I found no operator filter left unwrapped, no query that can run before `db.ts` loads, and no legitimate filter that sanitizing breaks. The remaining issues are two edge cases in the restore path and a missing guard against future unwrapped operators.

## Minor

### 🟡 A throwing push after the claim still loses the entry, `src/lib/resume/service.ts:571-603`

**Problem**: The tombstone is deleted at line 571, and only a push that matches nothing (`matchedCount` 0) puts it back. If `ResumeModel.updateOne` throws (network blip, timeout, `serverSelectionTimeoutMS` of 5s), the tombstone is already gone and nothing restores it. The comment says "the entry is never lost", which is not true for this path.
**Why it matters**: Rare, but it is the same data loss the commit set out to remove, and it happens exactly when the DB is flaky.
**Suggested fix**: Wrap the push in try/catch, call `putTombstoneBack` and rethrow. Or soften the comment to say only a no-match is covered. Add a test for the throwing case.

### 🟡 Missing `customSectionId` reports success but drops the entry, `src/lib/resume/service.ts:588-590`

**Problem**: For a legacy custom item with no `customSectionId`, the tombstone is claimed (deleted) and the function returns it. The action then reports success, but nothing was written. The new matchedCount-0 branches do the opposite (put back, report "can no longer be restored"), so the two "no section" cases now behave differently.
**Why it matters**: The spec lists this as an accepted risk, but it is a silent loss with a success result. This check is cheap to do before the claim.
**Suggested fix**: Check `customSectionId` on the claimed document and call `putTombstoneBack` there too. Or read the tombstone first and claim only when a destination exists. If the accepted risk stands, say in the comment that the result is a false success.

### 🟡 No guard against a future unwrapped operator, `src/lib/db.ts:14`

**Problem**: A missed `mongoose.trusted()` fails silently: the filter matches nothing. Today all 14 sites in src/ are wrapped (checked by grep for every `$` operator, including `$or` inner values, `updateOne`, `findOneAndUpdate`, `exists`, `deleteOne`, `find`). Only the per-site service tests catch a regression. A new filter in a new place gets no test.
**Why it matters**: A silent no-match in a token claim or share expiry check is hard to see.
**Suggested fix**: Add a small repo test, like the existing sanitize-html guard, that fails when a non-test file in src/ has `\$(ne|gt|gte|lt|lte|in|nin|exists|regex)` outside a `mongoose.trusted(` call.

## Nits

- ⚪ `src/lib/db.sanitize.test.ts:21`, relies on the private `Query._castConditions`; a Mongoose upgrade can break the test without any behavior change. Comment already notes it; consider also asserting through an actual `find` against a mocked collection.
- ⚪ `src/lib/auth/github.ts:1`, `src/lib/auth/service.ts:1`, `src/lib/rate-limit.ts:1`, `mongoose` is imported only for `trusted`; fine, but a tiny `trusted` re-export from `@/lib/db` would give one place to grep.
- ⚪ `e2e/global-setup.ts:354`, uses `$nin` on its own unsanitized Mongoose connection (it never imports `db.ts`); correct today, but it will break silently if that file ever starts importing `db.ts`.

## Answers to the key questions

- **Unwrapped operators**: none. Grep over src/, scripts/ and e2e/ for every `$` query operator (non-test) found only the 14 wrapped sites plus the e2e `$nin` noted above. `src/auth.ts` (lines 91, 114, 249) uses plain equality filters; there is no Auth.js adapter (JWT sessions). No `populate` match, `aggregate`, `countDocuments` or `deleteMany` in src/.
- **Query before `db.ts` loads**: no. Every file that uses a model (`auth.ts`, `auth/service.ts`, `auth/github.ts`, `resume/service.ts`, `rate-limit.ts`) imports `connectToDatabase` from `db.ts`, and `mongoose.set` runs at module load, before any connect.
- **Object values**: `sanitizeFilter` only rewrites plain objects with `$` keys. Dates, ObjectIds, strings, `null`, and dotted paths such as `"customSections.id"` are untouched.
- **Put back race**: safe for a concurrent second restore: it finds no tombstone and returns null, and the original `_id` and `deletedAt` are kept so the 24h TTL is not extended. Gaps are the two minors above.

## Strengths

- Put back reuses the original `_id` and `deletedAt`, so the entry keeps its place and expiry; a failed put back is logged without leaking details.
- Tests run the real Mongoose to show an untrusted operator is neutralized, and service tests assert `mongoose.trusted(...)` so a dropped wrap fails a test.

## Test coverage

Good. The put back has tests for matchedCount 0 on both paths and for a failed put back. Not covered: the throwing push (first minor) and the missing `customSectionId` outcome beyond the existing no-op test. `db.test.ts` checks `sanitizeFilter` is set at load without connecting.
