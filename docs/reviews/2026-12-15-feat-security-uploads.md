# Review, feat/security-uploads, 2026-12-15

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 74 files, branch vs main (merge base 940cdab, includes 3 uncommitted test files and one scope tick)
**Verdict**: Changes requested

## Summary

The change follows spec 0005 closely. It adds one 4 MB upload cap, byte checks for PDF and DOCX, a bounded zip reader, an import clamp, one link rule on import, read and scan, a reference checked photo delete, translated messages, and a safe orphan sweep. The code is clean and well tested. One real regression stands out: if mammoth throws on a DOCX that passes the zip check, the error now escapes the server action instead of being turned into a friendly message.

## Major

### 🟠 Mammoth errors now escape the action, `src/lib/import/check-file.ts:42`

**Problem**: `extractDocxText` calls `mammoth.extractRawText` with no try/catch, and `checkImportFile` is called outside the `try` in both actions (`src/app/actions/resume-import.ts:111` and `:179`). Before this change the mammoth call sat inside the action's `try`, so a corrupt but zip valid DOCX (for example a `word/document.xml` that is not valid XML) returned `importFailed`. Now it throws out of the server action.
**Why it matters**: The dialogs catch the throw and show "Couldn't upload that file. Try again.", which is the wrong message (retrying the same file never works) and the failure is not logged in a controlled way. On the homepage the account is not claimed yet, so no data harm, but it is a behavior regression on a realistic input (a damaged file). No test covers it.
**Suggested fix**: Catch mammoth errors inside `extractDocxText` and return a refusal that maps to `wrongFileType` (or a new reason that logs `upload_rejected` with `zip_structure`). Add action tests where `mammoth.extractRawText` rejects, for both actions, and assert no model call and no claim.

## Minor

### 🟡 Hard coded English next to translated hints, `src/components/marketing/upload-cv-dialog.tsx:106`

**Problem**: The hint reads `DOCX or PDF. {uploadLabels.sizeHint}`. The first part is an English literal, so in es, fr and ro the sentence is half English. AC-13 says size hints come from the `Uploads` namespace. The import dialog's "Cancel", "Import" and "Importing…" labels are also English literals (`src/components/dashboard/import-resume-dialog.tsx`), though that is likely older than this branch.
**Why it matters**: Mixed language UI in the exact place this spec set out to translate.
**Suggested fix**: Put the full hint sentence in the catalogs (or add a `fileTypesHint` key). Leave the older dialog strings to a separate change and say so.

### 🟡 No real world DOCX in the tests, `src/lib/import/docx-check.test.ts`

**Problem**: `inspectDocx` is tested against zips the test builds itself. No file written by Word, Google Docs or LibreOffice is run through it. The reader is strict (no trailing data, central directory must end exactly at the record, exact size match).
**Why it matters**: A false refusal of a common producer would block real users and only show up in production. The spec calls the happy path a manual preview check.
**Suggested fix**: Add one or two small real DOCX fixtures (Word and Google Docs export) to the unit test, asserting `ok: true`.

### 🟡 Sweep can wipe every photo if the reference read comes back empty, `scripts/blob/orphans.ts:99`

**Problem**: The guard refuses `--apply` only when `resumes` has no documents. If rows exist but none hold `personalDetails.photo.pathname` (wrong database with other data, or a renamed field), every photo older than 24 hours is an orphan and is deleted.
**Why it matters**: Deletion of public photos is not reversible. The spec accepts that the dry run is the real check, but a cheap extra guard is available.
**Suggested fix**: Refuse `--apply` when there are listed matching blobs but zero referenced pathnames, or when orphans are more than a set share (for example half) of matching blobs, unless a flag overrides it. Also note `distinct` returns one document capped at 16 MB, which is far off now but is a ceiling.

### 🟡 Blob store is shared with non production writers, `scripts/blob/orphans.ts`, `.github/workflows/blob-orphans.yml`

**Problem**: Photos uploaded by e2e runs, preview deployments and local dev go to the production Blob store but are referenced only in other databases (`jovra_e2e` and others). The sweep reads only `jovra_preprod`, so after 24 hours it deletes all of them.
**Why it matters**: Harmless for e2e, but a preview with its own database loses photos a day after upload and the log only shows a larger orphan count. It can also hide a real problem in the counts.
**Suggested fix**: Say this in the workflow comment and the runbook, or give e2e and previews their own Blob store.

### 🟡 Legacy links log an event on every read, `src/lib/sanitize-html.ts:149`

**Problem**: Until `pnpm db:stored-html --apply` runs, each read of a resume with a scheme-less stored link logs `stored_html_changed`.
**Why it matters**: Log noise that can hide real hits from the read side wall. Only until the owner run is done.
**Suggested fix**: Do the owner run soon after merge, and note it in the migration steps.

## Nits

- ⚪ `src/lib/auth/security-log.ts:49`, `docx` also carries `reason: "signature"`, which AC-14 does not list for docx. It matches AC-2, so update the spec text rather than the code.
- ⚪ `src/lib/validations/resume.ts:189`, the comment cites "the engineer's call on 2026-12-15"; fine for now, but tidy once /architect updates AC-6.
- ⚪ `src/lib/import/docx-check.ts:208`, the `Math.max(remaining, 1)` branch is only reached when the budget is exactly used; a one line comment on why a zero length entry still inflates would help.

## Strengths

- `inspectDocx` is careful: every read is bounds checked, the inflate budget is measured rather than trusted, and the refusal reasons map cleanly to messages and log events.
- The mammoth step and all file checks run before the email claim, so a bad file creates no account (AC-5), and logs hold reasons and paths only, never content.
- The link rule is one function used on import, read and scan, with a whole array write for `--apply` so dropped links cannot shift indexes.
- The sweep has real safety rails: database name check, empty collection check, list before references, 24 hour grace, pathname pattern, fail closed on any read error, counts only logs.
- The photo delete checks references by `pathname` with no owner filter, so duplicates keep working, and a sparse index backs it.

## Test coverage

Strong. Unit tests cover `inspectDocx` against generated zips (all refusal cases in AC-15), the PDF signature, the `safeLinkUrl` table, the clamp, the read side link change, the scan's whole array change, the reference checked photo delete, the orphan planner, and the translated messages. Action tests cover ordering (no claim before checks, no model call on refusal). e2e covers the oversize files in both dialogs, a text file named .pdf creating no user, and a `javascript:` link on the share page. Gaps: mammoth throwing (see Major), no real world DOCX fixture, and the sweep script itself (connect, database guard, batch failure paths) is only covered through the pure planner.
