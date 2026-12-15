# Review, feat/resume-data-access, 2026-12-15

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 33 files, branch vs main (merge base 60f2347, one commit 72152b0)
**Verdict**: Approve with nits

## Summary

Implements spec 0003 slices 1 to 4: share page strips hidden DOB, marital status and photo; signed in writes must name a live, owned, non archived resume; every action argument is Zod parsed before any dependency is touched; section caps; export routes stamp the resolved `_id`; atomic anon claim; a guard test covering every exported action. The logic traced correct on the paths I followed. Only minor edge cases and nits found, nothing blocking. Slices 5 to 7 are intentionally absent.

## Minor

### 🟡 Empty `resumeId` now means "not found", not the fallback, `src/lib/resume/service.ts:81`

**Problem**: `getActiveResume` rejects any defined id that fails `objectIdSchema`, including `""`. The export routes pass `searchParams.get("resumeId") ?? undefined`, so `?resumeId=` (empty) used to fall back to the newest resume and now returns 404.
**Why it matters**: Small behavior change versus the spec ("reads keep today's fallback"). Unlikely from the UI (it only appends the param when an id exists), but a hand built link breaks.
**Suggested fix**: Treat an empty string like undefined in `getActiveResume` (or in the routes), or note the change as intended.

### 🟡 Restore deletes the tombstone before the write can fail, `src/lib/resume/service.ts:566`

**Problem**: The target resume is checked, then the tombstone is claimed with `findOneAndDelete`, then `$push` runs. If the resume is archived or deleted between the check and the push (or the push matches nothing), the entry is gone and the data is lost. Only the removed custom section case is documented as accepted.
**Why it matters**: A narrow race that silently drops user data, which AC-6 set out to avoid.
**Suggested fix**: Check the `updateOne` result and, if nothing matched, re-insert the tombstone; or push first and delete only after a matched write.

### 🟡 Over cap message is computed but not surfaced to the user, `src/app/actions/resume.ts:90`

**Problem**: `invalidInputError` returns the localized cap text, but the autosave toast does not display action error text (known, pre existing). So AC-10's "returns a message naming the limit" is met at the action level only.
**Why it matters**: A user hitting a cap sees a generic failure. Accepted by the author for now.
**Suggested fix**: Track as a follow up on the autosave toast.

## Nits

- ⚪ `src/lib/validations/auth.ts:98`, `redirectPathSchema` rejects a leading `//` or `/\` but not `/` followed by a tab or newline (`/\t/evil`). Auth.js prefixes the base URL for relative paths, so likely harmless; consider also refusing control characters.
- ⚪ `src/app/actions/photo.ts:45`, a non FormData argument returns "There's no resume to attach that photo to.", which is misleading; an upload specific message fits better.
- ⚪ `src/app/actions/resume.ts:384`, `saveSkillsShowLevelAction` returns `NOT_FOUND` for a non boolean; a "Check the form" style message would be clearer.
- ⚪ `src/lib/resume/service.ts:495`, `recordDeletedEntry` now does an extra `findOne` per delete; fine, but it is a fire and forget path so the cost is unobserved.

## Strengths

- `resumeFilter` returns null instead of `{ userId }`, so a missing id can no longer reach a random resume; every write caller handles null.
- `toSharedPersonalDetails` is a small pure function applied after the legacy photo backfill, with a unit test and an e2e test on the raw response body.
- `input-guard.test.ts` fails when a new exported action has no hostile input row, and asserts no dependency is called on bad input.
- Parsing was moved ahead of rate limit and DB calls consistently (ai, auth, photo), and the atomic claim removes a read then save race.

## Test coverage

Good. Unit tests for service filters, tombstones, caps (`resume.caps.test.ts`), each action file, the guard test, the docx route, plus e2e for share privacy and malformed ids. Gaps: no test for the restore race above, and no test for the empty `resumeId` behavior in `getActiveResume`.
