# Review, docs/spec-0004-user-html, 2026-12-15

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 33 files, branch vs main
**Verdict**: Approve with nits

## Summary

The change adds a second sanitizer pass on every server read of a resume, rewrites links like `//evil.com` to `https://evil.com`, caps HTML fields at 20,000 characters on the server only, adds a scan and clean script, and adds a bypass corpus with unit, component and e2e tests. The code matches spec 0004 closely and is clean and well commented. I found no blockers or majors. The notes below are small.

## Minor

### 🟡 Cap is measured before sanitizing, `src/app/actions/resume.ts:217`

**Problem**: `findOverCapHtmlField` checks the parsed text, then `sanitizeHtml` runs. Sanitizing can make text longer (for example `<` and `&` become `&lt;` and `&amp;`), so a stored field can end up above 20,000 characters.
**Why it matters**: The bound is a little softer than the spec and the message say. The scan script measures stored length, so it may later report fields the save accepted. Not dangerous, just not exact.
**Suggested fix**: Either accept it and say so in the spec, or also check the length of the sanitized value before writing.

### 🟡 The `--apply` path of the script has no automated test, `scripts/db/stored-html.ts:72`

**Problem**: The pure plan is unit tested, but the loop that calls `updateOne`, counts `matchedCount === 0` and prints skips is not run by any test. The spec lists a script scenario on the e2e database.
**Why it matters**: The concurrency guard and the "keep `updatedAt`" option are the risky parts of a data rewrite, and only the owner's manual run covers them.
**Suggested fix**: Add a test that runs the apply loop against the e2e database, or against a mocked model, for a dirty row, a row edited in between, and an over cap row.

### 🟡 Non null assertion on read, `src/lib/resume/service.ts:768`

**Problem**: `cleanOnRead(resume, "listUserResumes")!` hides that the function can return null.
**Why it matters**: It is safe today because the input is never null, but the type no longer proves it.
**Suggested fix**: Use a small overload or a non null helper so no `!` is needed.

### 🟡 Dedupe Set is never trimmed, `src/lib/sanitize-html.ts:227`

**Problem**: The global Set of logged resume ids only grows.
**Why it matters**: It only holds ids of dirty rows, so it is tiny in practice. A mass false alarm after a sanitizer upgrade (the spec names this) could add many ids in a long running process.
**Suggested fix**: Optional. Cap the Set size or accept it as is.

## Nits

- ⚪ `src/lib/sanitize-html.ts:49`, the regex `PROTOCOL_RELATIVE` and the prefix regex are subtle; one more test row for `/ /evil.com` (space between slashes, stays a path) would document the boundary.
- ⚪ `src/app/actions/resume.ts:531`, "Check the cover letter for errors." is still hardcoded English (pre existing, noted in the spec follow ups).
- ⚪ `src/lib/resume/use-autosave.ts:75`, toast title "COULDN'T SAVE" is hardcoded English (known and recorded out of scope).

## Strengths

- Two independent walls, and the read wall is proven alone by the e2e test that seeds dirty data straight into the database.
- Logs carry only resume id and field paths, never content, and the dedupe lives on `global` to survive the double bundle load.
- The cap is server only, so the browser form never blocks, and a component test pins that.
- The script is dry run first, matches on `updatedAt`, keeps `updatedAt`, and never trims over cap fields.
- The sanitizer fix covers backslashes, tabs, newlines and control characters, with `allowProtocolRelative: false` as a backstop.

## Test coverage

Good. The corpus runs through the sanitizer (parsed with jsdom, not regex), both previews, the three loaders plus duplicate, the four save actions plus the tombstone action, the plan helpers, autosave and the e2e share page. The gap is the apply loop in the script itself (see Minor).
