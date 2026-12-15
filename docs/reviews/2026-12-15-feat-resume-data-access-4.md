# Review, feat/resume-data-access (fourth pass, fixes for review 3), 2026-12-15

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 10 files in the two new commits (268da3a to HEAD), branch vs main
**Verdict**: Approve with nits

## Summary

Both majors from review 3 are fixed. Restore now refuses to push into a full section and puts the tombstone back, and each resume keeps at most 100 tombstones. `autoIndex` stays off everywhere by owner decision, the e2e database now builds its indexes in global setup, and the spec, rationale and comment all say so. I found no blockers or majors in the new code, only small follow ups.

## Major and blockers

None.

## Review 3 majors, confirmed fixed

- **Restore past the caps** (`src/lib/resume/service.ts:666-692`). The plain sections use the filter key `<section>.<cap-1>` with `mongoose.trusted({ $exists: false })`. The key is a field path, not an operator, so `sanitizeFilter` leaves it alone, and only the value needs the wrapper. The match is true when the array is missing or shorter than the cap, which is the right "has room" test. The custom section uses `$elemMatch` inside `mongoose.trusted()` with `id` and `items.<cap-1>` exists false, so the positional `$` in the push is bound to the same element that was checked. That works because the `$` takes the first element the query matched, and the `$elemMatch` pins it to the section with the right id. A refusal returns `matchedCount` 0, and the existing put back path restores the tombstone. The owner's runtime check (match at 49, no match at 50, no match for a custom section at 50) agrees with this reading. `SECTION_CAPS` has a key for every non custom `DeletedEntrySection`, so the computed key is never undefined.
- **Tombstone count** (`src/lib/resume/service.ts:566-574`). `countDocuments({ resumeId: owned._id })` is correct: the model path is an ObjectId, and `create` stores `String(owned._id)`, which Mongoose casts, so both sides compare as ObjectIds. A plain equality filter needs no `trusted()`. The limit is soft under races, as decided.
- **autoIndex and e2e indexes** (`e2e/global-setup.ts:65-74`, `src/lib/db.ts:49-50`). The comment is now true. `syncIndexes` runs on `ResumeModel` and `DeletedResumeEntryModel`. It can drop indexes, but `playwright.config.ts:15` calls `assertE2eMongoUri` on the same URI before global setup runs, so it cannot touch `jovra_preprod`. Spec AC-8, AC-9, AC-10, the data model table, the rationale amendment and the verify steps all match the code.

## Minor

### 🟡 The tombstone cap is per resume, not per account, `src/lib/resume/service.ts:572`

**Problem**: The limit counts by `resumeId`. A signed in user can create many resumes (I found no resume count cap) and hold 100 tombstones in each.
**Why it matters**: The collection is still bounded by the 24 hour TTL and by whatever limits resume creation, so this is a weaker bound than the comment suggests, not an open hole.
**Suggested fix**: Either note in the comment that the bound is per resume, or count by `userId` or `anonId` as well. Check whether resume creation is capped elsewhere.

### 🟡 The count query depends on a `resumeId` index that the script does not build, `src/models/DeletedResumeEntry.ts:18`, `scripts/db/resume-indexes.ts`

**Problem**: The model declares `index: true` on `resumeId`, but `autoIndex` is off and the index script does not mention `DeletedResumeEntry`. If production never built that index, `countDocuments` scans the collection on every deletion.
**Why it matters**: The collection is small because of the 24 hour TTL, so the cost is low today, but the check is now on the delete path.
**Suggested fix**: Confirm the index exists in production (it probably does from before `autoIndex` was turned off). If not, add it to the script's plan.

### 🟡 A refused restore has no e2e check, `e2e/`

**Problem**: The restore cap is covered by mocked unit tests that assert the filter shape, plus a one time manual run on the real database. No e2e test exercises it.
**Why it matters**: The filter shape and the Mongoose behavior behind it are exactly what a future Mongoose upgrade could change, and the unit tests cannot see that.
**Suggested fix**: Add one e2e or integration test that restores into a full section, or a small real database test of the two filters. Carried over from review 3, where the repo wide unwrapped operator guard is also still absent.

## Nits

- ⚪ `src/lib/resume/service.ts:625-627`, the edited doc comment now has one very long line; rewrap the paragraph.
- ⚪ `src/lib/resume/service.ts:564-574`, `recordDeletedEntry` adds a second query before every record; a short note that it is a count, not a lock, is already there, so no action beyond the minors above.

## Earlier findings still open (not repeated)

The redirect control character check, the leftmost `x-forwarded-for` (H-8), the anon double first save, uncapped `createResumeFromImport`, and the `mongoose` import used only for `trusted` all remain as noted in review 3.

## Checked and found sound

- No new IDOR path: the restore filter still carries `userId` or `anonId`, `archivedAt: null` and the resume id through `resumeUpdateFilter`.
- Tombstone claim, push, put back ordering is unchanged, and the full section case reuses the same refusal path.
- Existing tests that asserted the old filter were loosened to `expect.anything()` only where the filter is not the point, and the dedicated tests assert the exact filter.

## Strengths

- The cap check lives inside the update filter, so it is atomic with the push, with no read then write gap.
- Spec, rationale, verify steps, comment and code were updated together and agree.
- Both fixes come with tests at the boundary (99 and 100 tombstones, a full section), and a real database check backs the filter shapes.

## Test coverage

Good. New tests cover the 99 and 100 tombstone boundary, the exact restore filter for plain and custom sections, and the refusal that keeps the tombstone. The gaps are the missing real database or e2e test of the filters (a minor above) and the repo wide unwrapped operator guard from review 2.
