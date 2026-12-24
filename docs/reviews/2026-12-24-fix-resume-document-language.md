# Review, fix/resume-document-language, 2026-12-24

**Reviewed by**: Sonnet 5.5 (author on Opus)
**Scope**: 77 files, branch vs main (one commit, 9ea598e)
**Verdict**: Approve with nits

## Summary

Slice 2 of spec 0013 adds `documentLanguage` to each resume. It covers the model default and the loader normalisation, creation through `createResumeRow`, the language select and `saveDocumentLanguageAction` through `saveParsed`, document text in the preview, print pages, share page, OG image, dashboard cards and DOCX, and AI prompts that name the language. No blockers or majors. The service never reads cookies, the share gate stays outside the cache, the action input is Zod validated, and model output for the language is an enum that falls back to null. The remaining items are small gaps in tests and in unexercised paths.

## Minor

### 🟡 Import language line and share page metadata have no test, `src/app/actions/resume-import.ts:53`

**Problem**: The new "Set documentLanguage ..." rule in the import prompt, the `openGraph.images` override in `src/app/r/[shareId]/page.tsx:39` and the OG fallback name in `opengraph-image.tsx:20` have no unit test. The runtime verify did not exercise them either.
**Why it matters**: The OG override replaces the file convention tags. If the url or `metadataBase` handling is wrong, share previews lose their image silently.
**Suggested fix**: Add a test that the extraction prompt contains the language rule, and a `generateMetadata` test for the image url, size and alt. Check once by hand that the rendered page has one `og:image` tag with the right alt.

### 🟡 Importing `size` from a route file into the page, `src/app/r/[shareId]/page.tsx:13`

**Problem**: The page imports a constant from `opengraph-image.tsx`, which also imports `next/og`.
**Why it matters**: Route files are meant to be entry points. It works today but can pull `ImageResponse` into the page bundle or break if Next changes how it handles that file.
**Suggested fix**: Move `size` to a small shared module that both files import.

### 🟡 Keyword gap output is forced into the UI language, `src/app/actions/ai.ts:255`

**Problem**: `analyzeJobDescriptionAction` now says "Write the output in <UI language>". Matched and missing keywords are terms from the job ad and the resume. A model told to write French may translate "Kubernetes" style terms or phrases.
**Why it matters**: The user may copy those keywords into a resume in another language. Spec AC-8 does ask for this, so it is a design risk, not a deviation.
**Suggested fix**: Keep the instruction but add "keep keywords exactly as written in the sources", or leave the keyword lists out of the language rule.

### 🟡 Exported PDF and DOCX do not carry the document language, `src/app/print/resume/page.tsx:46`, `src/lib/docx/render-docx.ts`

**Problem**: Already seen at runtime. The PDF metadata language follows the UI locale because `<html lang>` is the UI locale. Only the inner wrapper has `lang=ro`. The DOCX has no language attribute.
**Why it matters**: Screen readers, spell check and hyphenation in the opened file use the wrong language for a resume written in another language than the UI.
**Suggested fix**: In the DOCX, set the document language on the default run style. For the PDF, set the document title and language through the print page `<html lang>` or Puppeteer metadata if feasible, else note it as a known gap in the spec.

## Nits

- ⚪ `src/lib/resume/service.ts:1040`, a duplicate spreads `...clean` after the computed fields in `createResumeRow`, so a raw stored `documentLanguage` would win over the normalised one. Delete `documentLanguage` from `clean`, or pass it last.
- ⚪ `src/lib/resume/service.ts:124`, `upsertAnonDraft` loads the translations on every anon save, although only an insert needs them. Build `onInsert` only when `isNew`.
- ⚪ `src/lib/resume/builder-labels.ts:12`, `ResumeDocument` is sent to the client twice on the builder page (through `uiText` and through `documentMessages`).
- ⚪ `src/app/r/[shareId]/page.tsx:31`, the title fallback `"Resume"` and the description fallback are still English. Fits AC-9 (slice for page titles), noting it here.
- ⚪ `src/app/actions/resume.ts:462`, the action takes `(input, resumeId, expectedUpdatedAt)` while the spec writes `(lang, expectedUpdatedAt, resumeId?)`. The code matches the sibling actions, so update the spec text.
- ⚪ `src/lib/resume/service.ts:1076`, an imported CV with no name gets the default name in the detected language while the anon draft name uses the UI locale even after the user picks another language. Fine per spec, worth a line in rationale.

## Strengths

- The loader normalisation sits in one place (`cleanOnRead`) and the cached share read normalises again, so rows from before the field never reach a component as `undefined`.
- Model output for the language is an enum with `.catch(null)`, so a bad answer never fails an import, and no client text reaches the prompt line.
- The service takes the locale as an argument and never reads cookies; the explicit locale override in `src/i18n/request.ts` keeps print pages and cached reads cookie free.
- `rangeText` and `dateRange` now live in one place (`format.ts`), removing the DOCX copy and the two form copies.

## Test coverage

Good: service creation paths for all five callers and the anon upsert (including the `$set` versus `$setOnInsert` clash), loader normalisation, the action and its input guard entry, prompt language for each AI action, schema catch, preview, DOCX and format helpers, export route, share viewer. Missing: the import prompt rule, `generateMetadata` and the OG image changes, and the print pages passing the row language (covered only by the manual runtime verify).
