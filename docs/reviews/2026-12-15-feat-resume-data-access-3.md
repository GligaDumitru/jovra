# Review, feat/resume-data-access (third pass, security focus), 2026-12-15

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 78 files, branch vs main (merge base 60f2347)
**Verdict**: Changes requested

## Summary

The branch closes the nine gaps in spec 0003: hidden fields are stripped on the share page, signed in writes must name a live owned resume, every action parses its arguments, `sanitizeFilter` is on with all operator filters wrapped, and anon drafts are limited and expire. I traced the write paths and found no way to reach another user's resume. Both earlier reviews' minors were fixed: the restore now catches a throwing push and puts the tombstone back, and a missing `customSectionId` is put back too. Two majors remain: the restore path can push past the new section caps, and `autoIndex` is off in every environment, which differs from the spec and leaves a false comment.

## Major

### 🟠 Restore and tombstone recording bypass the section caps, `src/lib/resume/service.ts:645-663` and `:546-577`

**Problem**: `restoreDeletedEntry` does a `$push` into a live array with no length check, so AC-10 caps do not apply to it. `recordDeletedEntryAction` accepts any valid entry for an owned resume and does not check that it was ever in the resume, and nothing limits how many tombstones one user can create inside the 24 hour window. A signed in caller can record 1000 employment entries and restore each one, ending far above the 50 entry cap. The tombstone records also have no count limit, and prose fields are uncapped.
**Why it matters**: The caps exist so one resume cannot grow without bound (every save rewrites the list). This route skips them, and the tombstone collection can be filled by a single account.
**Suggested fix**: In the restore push, add a filter that the array has room (for example `"<section>.<cap-1>": { $exists: false }`, wrapped in `mongoose.trusted()`), and treat no match as a refusal that puts the tombstone back. Add a per resume tombstone count cap (or a rate limit) in `recordDeletedEntry`. Add tests for both.

### 🟠 `autoIndex` is off everywhere, not only in production, and a comment is false, `src/lib/db.ts:39-50`

**Problem**: The spec (AC-9, data model table) says `autoIndex` is off in production and stays on for development, test and e2e. The code sets `autoIndex: false` for all environments. The comment says "the e2e database gets its indexes from e2e/global-setup.ts", but that file has no index code (I searched for index, syncIndexes and autoIndex). The unique `shareId` index and the two TTL indexes are therefore never built on dev or e2e databases.
**Why it matters**: Share id uniqueness and the retention rules (AC-8) cannot be verified by the e2e suite, so a regression in the model's index definitions would go unseen. The comment tells the next reader something that is not true.
**Suggested fix**: Either follow the spec (off only when `NODE_ENV` is production) or keep it off everywhere, build the indexes in global-setup for the e2e database, and update the spec and comment. If the dev database really is shared with production, record that decision in the spec.

## Minor

### 🟡 Redirect check accepts a tab or newline after the slash, `src/lib/validations/auth.ts:277-281`

**Problem**: `^\/(?![/\\])` allows `"/\t/evil.example"`. Browsers drop tabs and newlines in URLs, so that can read as `//evil.example`.
**Why it matters**: Auth.js joins the value to the base URL, so the real risk is low, but the schema is meant to be the protection.
**Suggested fix**: Also reject control characters (`[\x00-\x1f]`) and whitespace.

### 🟡 The anon draft limit still trusts the leftmost `x-forwarded-for`, `src/lib/rate-limit.ts` (`callerIp`)

**Problem**: A client can send any forwarded address and get a fresh bucket for each new anon draft.
**Why it matters**: AC-7 is easy to bypass until H-8 is fixed. Already listed as a follow up in the spec, so noted only.
**Suggested fix**: Fix H-8 in section 8.

### 🟡 Two first saves from one anon cookie can still create two drafts, `src/lib/resume/service.ts:69-95`

**Problem**: No unique index on `anonId`; the upsert on a missing document can race. The refund logic covers the rate unit, not the duplicate document.
**Why it matters**: Two drafts, one of which is orphaned until the 90 day TTL. Listed as an open follow up in the spec.
**Suggested fix**: Plan the unique partial index once the script shows no duplicates.

### 🟡 `createResumeFromImport` still writes AI output without caps, `src/lib/resume/service.ts:781`

**Problem**: Known and listed as a follow up for section 5.
**Why it matters**: A large import can exceed the caps and then fail every later save of that section.
**Suggested fix**: Apply `SECTION_CAPS` (truncate) in the import path.

## Nits

- ⚪ `src/lib/resume/service.ts:272-275`, the doc comment line about the draft limit runs long and breaks the wrapping of the paragraph.
- ⚪ `src/app/actions/auth.ts:298`, the `token === undefined || token === null` check is redundant with the schema that follows; one parse would do.
- ⚪ `src/lib/auth/github.ts:1`, `src/lib/auth/service.ts:1`, `src/lib/rate-limit.ts:1`, `mongoose` is imported only for `trusted`. Carried over from review 2.

## Earlier findings, status

- Review 1: empty `resumeId`, restore ordering and over cap message surfacing were handled (the cap message now goes through `invalidInputError`).
- Review 2: throwing push after claim fixed (try/catch then put back); missing `customSectionId` fixed (put back, refused); guard against a future unwrapped operator is still absent (no repo wide test beyond `db.sanitize.test.ts`, which tests Mongoose behavior). Still a minor, not repeated above.

## Checked and found sound

- Every signed in write filter includes `userId` and `archivedAt: null` and requires an id; anon filters are `{ anonId }` only. No IDOR path found.
- Share page strips date of birth, marital status and photo after the legacy `showPhoto` backfill.
- All 14 operator filters use `mongoose.trusted()`; `sanitizeFilter` is set at module load of `db.ts`.
- Photo upload checks identity and ownership before storing a blob and deletes the blob on a late refusal.
- Export routes stamp the resolved `_id`; malformed ids are a 404.
- Anon claim is one atomic write; the anon TTL index excludes claimed drafts through its partial filter.
- The index script is a dry run unless `--apply` is passed and sets `autoIndex` and `autoCreate` off itself.

## Strengths

- One shared filter (`resumeFilter`) for every write, with the invariants written next to it.
- A guard test over every exported action, and service tests that assert the `trusted()` wrapping.
- The restore is now claim then push then put back, keeping the original `_id` and `deletedAt`.
- The rate limit unit is refunded on a lost race and on a thrown write.

## Test coverage

Strong: service, action, route, model, validation and index plan tests are all present, including the hostile input table. Missing: a test for restoring past a cap (the major above), and a repo wide guard for unwrapped operators. No e2e check can see the indexes (second major).
