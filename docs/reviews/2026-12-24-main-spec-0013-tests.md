# Review, main (uncommitted), 2026-12-24

**Reviewed by**: Sonnet 5.5 (author on opus)
**Scope**: 7 files, uncommitted (tests only, plus the scope tick)
**Verdict**: Approve with nits

## Summary

Tests only. They pin the spec 0013 behaviors they claim: the language line for the AI prompt, the share read's language normalisation, the model enum and default, the locale passed to the GitHub email, and the share page metadata and Open Graph text. The mocks sit at sensible boundaries and the assertions would fail if the code broke. The findings are small gaps and one duplicated assertion.

## Minor

### 🟡 Create guard does not cover the anon upsert path, `src/lib/resume/service.create-row.guard.test.ts:11`

**Problem**: The guard proves `ResumeModel.create(` appears once, inside `createResumeRow`. A row is also created by `findOneAndUpdate(..., { upsert: true })` in `upsertAnonDraft` (service.ts:132). That path gets its language through `newRowFields`, but nothing pins it. Another upsert added later would pass the guard.
**Why it matters**: AC-5 says no row is made without `documentLanguage` and a localized name. A new upsert is the likeliest way to break that.
**Suggested fix**: Add a case that counts `upsert: true` in service.ts and requires each one to be next to `newRowFields`. Or drop "every" from the claim and cover the upsert with a behavior test.

### 🟡 Share page body is untested, `src/app/r/[shareId]/page.test.tsx:15`

**Problem**: `SharedResumeViewer` is stubbed and only `generateMetadata` and the image are exercised. `SharedResumeContent` passes `documentLanguage` and `documentMessages` to the viewer, and that is the main AC-7 behavior. No test checks that wiring, including the `?? DEFAULT_LOCALE` fallback for a cached entry with no language.
**Why it matters**: A regression there leaves the metadata correct and the visible share page in English.
**Suggested fix**: Render the page's content component with the viewer mocked to capture its props, and assert `documentLanguage: "fr"` and the French messages. Add a case with no language.

### 🟡 Open Graph image has no case for a missing share, `src/app/r/[shareId]/page.test.tsx:92`

**Problem**: `loadSharedResume` returning null makes the image fall back to English `defaultName` through `resume?.`. That branch is not tested.
**Why it matters**: It is an untested branch in code the change claims to cover.
**Suggested fix**: Add one case with a null resolve that expects the English default name.

## Nits

- ⚪ `src/lib/auth/github.test.ts:331`, the "fr" assertion repeats the one at line 250. This adds the same check on a second path. It is cheap, but the first would catch the break too.
- ⚪ `src/lib/resume/service.create-row.guard.test.ts:27`, `toBeGreaterThanOrEqual(5)` is a count of call sites. It will fail for a harmless refactor, such as merging two create paths, and stay quiet if one path stops using the helper while another is added. Name the five callers instead, or drop the case, since the first test already carries the guard.
- ⚪ `src/lib/resume/service.create-row.guard.test.ts:18`, `slice(start, indexOf("\n}\n"))` assumes top-level formatting. Prettier enforces it, so this is fine, but a short comment would explain it.
- ⚪ `src/lib/ai/prompt.test.ts:13`, the `it.each` copies the language names from the implementation, so it is a change detector. That is acceptable here because the names are the contract. The second test, which loops `SUPPORTED_LOCALES`, is what guards a new locale. Its `not.toContain("undefined")` check is the useful part.
- ⚪ `src/models/Resume.test.ts:68`, the hard-coded `["en","es","fr","ro"]` could use `SUPPORTED_LOCALES`, as prompt.test.ts does. It would then follow a new locale instead of silently skipping it.

## Strengths

- `service.test.ts` covers all three read cases for `documentLanguage` (kept, missing, unknown) through the real normaliser, with the mock at the Mongoose boundary.
- `page.test.tsx` reads the real French catalog through `enTranslations` and `documentText`, so it checks real copy. It also asserts that user-typed name and headline are not translated. It renders the Open Graph element to text without Satori.
- `github.test.ts` uses `toHaveBeenCalledExactlyOnceWith`, so the locale argument cannot go missing unnoticed.

## Test coverage

AC-4, AC-7 (service read and metadata), AC-8 (prompt line, not the call sites) and AC-10 (GitHub link) are pinned. AC-5 is pinned for `create` only. The page body wiring for AC-7 and the Open Graph missing-share branch are untested. The scope.md tick is accurate, but the "Review it" box still reads open, which is correct. No verify gap is raised here. The AC-8 test does not check that each AI call site actually adds `languageInstruction` to its prompt; I did not look at those tests.
