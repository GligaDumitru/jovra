# 0004. Harden user HTML in place: clean on save and on read

**Date**: 2026-12-15
**Status**: In Progress

## Summary

Resume descriptions and the cover letter body are rich text (HTML) that the app shows raw, so the sanitizer (the code that strips anything dangerous from HTML) is the main wall against script injection. Today it runs only when HTML is saved, and every page trusts the database after that. This spec keeps the save time cleaning and adds a second pass on every server read, rewrites protocol relative links (`//evil.com`) to `https://`, caps HTML fields at 20,000 characters, adds a script that finds and cleans old rows, and tests the sanitizer against known bypass tricks. The CSP's `'unsafe-inline'` stays, recorded as an accepted risk with a reason. Users see no change.

The decision history (context, findings, options considered and rationale) is in [rationale.md](rationale.md).

## Requirements

**User stories**:

- As someone viewing a shared resume, I want the page to run no script that the resume's author (or anyone else) slipped into it, so opening a link is safe.
- As the owner, I want a missed save path, an old row, or a sanitizer gap to be caught by a second wall and reported, not trusted silently.
- As a user, I want rich text to keep working exactly as today.

**Acceptance criteria**:

- **AC-1**: An `a` tag whose `href` starts (after optional leading whitespace or control characters) with two or more slashes or backslashes in any mix, with any tabs, newlines or carriage returns between them (`//evil.com`, `\\evil.com`, `/\evil.com`, `/<tab>/evil.com`, `&#47;&#47;evil.com` once decoded), is stored and rendered as `https://evil.com`, with the link text unchanged. An `a` tag with no `href` passes through the rewrite untouched. `allowProtocolRelative: false` is also set, so any protocol relative form the rewrite misses loses its `href` and keeps its text. `http:`, `https:` and `mailto:` links, and links with no scheme (`/about`, `page`), are unchanged. Running `sanitizeHtml` twice gives the same output as once.
- **AC-2**: Every stored HTML field the server reads for a render passes through `sanitizeHtml` on that read: `employment[].description`, `education[].description`, `customSections[].items[].description` and `coverLetter.body`, in the documents returned by `getActiveResume`, `getSharedResume` and `listUserResumes`. That covers the builder, the cover letter builder, the dashboard, the share page and its OG image, both print pages (so PDF export), DOCX export and the AI actions. `duplicateResume` writes the copy through the same pass. Every other field of the document is returned unchanged.
- **AC-3**: When the read side pass (or `duplicateResume`) changes a stored field, the server logs one `logSecurityEvent` line shaped `{ type: "security", event: "stored_html_changed", resumeId: String(_id), loader: "getActiveResume" | "getSharedResume" | "listUserResumes" | "duplicateResume", paths: string[], pathCount: number }`. `paths` holds at most the first 20 changed paths in the form `employment.2.description`, `customSections.1.items.0.description`, `coverLetter.body`; `pathCount` is the full count. Each resume id is logged at most once per server process (a module level `Set`), so a page that reads the same resume several times logs once. The log never holds any HTML or text from the field. Reading a clean document logs nothing.
- **AC-4**: `employment[].description`, `education[].description`, `customSections[].items[].description` and `coverLetter.body` are capped at 20,000 characters (`HTML_FIELD_MAX`) of the parsed value (after the schema's existing `.trim()`), on the server only. The shared Zod schemas that the client forms use do not get a `.max()` on these fields, so the browser form never blocks or shows an inline error; `coverLetterSchema.body` loses its `.max(20000, "Keep it under 20,000 characters")` for the same reason. Instead, after a successful parse and before the sanitizer runs, each affected save action calls `findOverCapHtmlField(data)` (new, in `src/lib/validations/resume.ts`), which returns the first over cap path or `null`. An over cap save (employment, education, custom section, cover letter, or a "recently deleted" record) writes nothing. The save actions return "This text is too long. Keep it under {max} characters." (new key `Builder.htmlTooLongError`, `{max}` passed as `HTML_FIELD_MAX` and formatted with the caller's locale, so 20,000 in English), in all four languages, shown by the existing save error toast; the builder writes the es, fr and ro text. `recordDeletedEntryAction` returns silently as today. A list over its section cap is checked first and keeps `sectionCapError`. The character counter in the forms stays advisory and unchanged.
- **AC-5**: A script, `pnpm db:stored-html`, reads every resume and reports, by resume id and field path only (never content): each stored HTML field that `sanitizeHtml` would change, and each one over `HTML_FIELD_MAX` with its length. It scans every document in `resumes` (signed in, anon and archived alike) and always exits 0 unless it fails to run. It changes nothing without `--apply`. With `--apply` it rewrites only the fields that would change, in one `ResumeModel.updateOne` per resume carrying a `$set` for every changed path, matched on `_id` plus the `updatedAt` it read (`{ $exists: false }` when the row has none), with `{ timestamps: false }` (so `updatedAt` and the anon draft 90 day clock do not move). A resume is cleaned whole or not at all; one edited between read and write is skipped and listed. It never trims or deletes an over cap field.
- **AC-6**: A unit test runs a named corpus of known bypass payloads (listed under _Bypass corpus_ below) through `sanitizeHtml`, parses each output with jsdom's `DOMParser` (the test file uses `// @vitest-environment jsdom`; no regex checks), and asserts for each output: no `script`, `iframe`, `object`, `embed`, `form`, `input`, `base`, `meta`, `link`, `style`, `svg`, `math`, `template` or `noscript` tag; no attribute whose name starts with `on`; no attributes beyond the allowlist (`a[href]`, `span[style]`, `mark[style, data-color]`); every `href` resolves (with `new URL(href, "https://jovra.test")`) to `http:`, `https:` or `mailto:`; every `style` is a single hex `color` or `background-color`; and sanitizing again gives the same output.
- **AC-7**: A jsdom component test renders `ResumePreview` (employment, education and a custom section) and `CoverLetterPreview` with every corpus payload after `sanitizeHtml`, and asserts inside the rendered description and body containers: no element from the AC-6 tag list, no `on*` attribute, every `a[href]` passes the AC-6 protocol check.
- **AC-8**: One Playwright test (`e2e/stored-html.spec.ts`) writes a known bad description (an `img onerror`, a `javascript:` link and a protocol relative link) straight into a resume of its own test user in the e2e database, bypassing the save path, using the same direct database seeding as `e2e/fixtures` and `sharing.spec.ts`, with `sharingEnabled: true`, a fresh random `shareId` and `shareExpiresAt` a day ahead. It then opens `/r/[shareId]` and asserts that no dialog opens (`page.on("dialog")`), that the payload's marker (`window.__xss`, read with `page.evaluate`) is never set, that the bad link renders as `https://` and that the page otherwise renders. This proves the read side wall works on its own.
- **AC-9**: H-9 is closed in this spec: protocol relative links are fixed by AC-1; `script-src 'unsafe-inline'` is recorded as an accepted risk with its reason and the trigger to revisit it (see _Accepted risks_), and the CSP comment in `next.config.ts` points to this spec. The CSP header value itself does not change.
- **AC-10**: The full unit and e2e suites pass, the sanitizer guard test (`src/lib/sanitize-html.guard.test.ts`) still passes with no new raw HTML sink, and `pnpm baseline:compare` shows no visual change and no regression against the section 1 baseline.

## Decision

**Chosen option**: Option 1: Two walls in the existing sanitizer, plus a scan and an accepted CSP risk.

Keep `sanitize-html` and the save time cleaning, add the same cleaning to the three server loaders and `duplicateResume`, fix protocol relative links inside the sanitizer, cap HTML fields with a server only check in the save actions, clean old rows with a dry run first script, prove it all with a bypass corpus at three levels, and record `'unsafe-inline'` as accepted risk.

## Feature design

**Data model sketch**: no new collection, field or index. One validation change (AC-4) and a one time data cleanup by script (AC-5).

| Field                                                                                         | Change                                                                                                                       |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `employment[].description`, `education[].description`, `customSections[].items[].description` | server only cap `HTML_FIELD_MAX` via `findOverCapHtmlField` in the save actions (was uncapped); shared Zod schemas unchanged |
| `coverLetter.body`                                                                            | `.max(20000)` removed from `coverLetterSchema`; the same server only cap and message key as above                            |
| all four                                                                                      | stored rows cleaned by `pnpm db:stored-html --apply` when the dry run reports any                                            |

**Sanitizer changes** (`src/lib/sanitize-html.ts`):

| Change                                                            | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| protocol relative rewrite (AC-1)                                  | `transformTags.a`: returns `{ tagName, attribs }`; when `attribs.href` is a string matching `/^[\s\u0000-\u001f]*[\\/][\t\n\r]*[\\/]/`, replace the whole leading run of whitespace, control characters, slashes and backslashes (`/^[\s\u0000-\u001f\\/]+/`) with `https://`; otherwise return the tag unchanged. Runs before the scheme check (verified in the installed `sanitize-html`), so the result is then checked as `https:`                                                                                                                                                                                                  |
| backstop (AC-1)                                                   | `allowProtocolRelative: false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `HTML_FIELD_MAX = 20_000` and `findOverCapHtmlField(data)` (AC-4) | in `src/lib/validations/resume.ts` next to `SOFT_TEXT_LIMIT`. `findOverCapHtmlField` takes a parsed section payload or cover letter and returns the first path whose HTML string is longer than the cap, or `null`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `sanitizeStoredResume(doc)` (AC-2, AC-3)                          | new export. Input type is a structural subset (`{ employment?, education?, customSections?, coverLetter? }` plus any other fields), so the lean document and the script's projection both fit; `null` returns `{ doc: null, changed: [] }`. Returns `{ doc, changed }`: a new top level object with new arrays and new entry objects (`{ ...entry, description }`) for the four HTML field kinds, never mutating its input; missing sections count as empty; a field that is not a string is left as is; `changed` is the list of changed paths, `[]` when clean. Pure: no logging inside, so the script and `duplicateResume` reuse it |
| `logStoredHtmlChange(resumeId, loader, changed)` (AC-3)           | new, beside `sanitizeStoredResume`. Does nothing when `changed` is empty or the id is already in its module level `Set`; otherwise adds it and calls `logSecurityEvent` with the AC-3 shape                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Everything else in the allowlist stays as is (tags, `a[href]`, `span[style]`, `mark[style, data-color]`, hex only styles, `http`/`https`/`mailto` schemes). Links get no `rel` or `target`: they never open a new tab, and the share page is already `noindex`.

**Read paths** (`src/lib/resume/service.ts`):

| Function          | Callers it covers                                                                                   | Change                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getActiveResume` | builder, cover letter builder, print resume, print cover letter, PDF, DOCX, cover letter export, AI | all three `return` paths (signed in by id, signed in newest, anon) pass `sanitizeStoredResume`; log on change with `loader: "getActiveResume"`                   |
| `getSharedResume` | share page, share OG image                                                                          | same, `loader: "getSharedResume"`                                                                                                                                |
| `listUserResumes` | dashboard previews                                                                                  | same per document, `loader: "listUserResumes"`                                                                                                                   |
| `duplicateResume` | dashboard duplicate                                                                                 | `rest` (after the existing destructure) passes `sanitizeStoredResume` before `create`; log on change with `loader: "duplicateResume"` and the source resume's id |

Not covered, on purpose: `getRecentlyDeletedEntries` (the panel shows only labels, never HTML; restore already sanitizes), `listArchivedResumes` (names only), and the builder's live preview of unsaved edits (it renders the Tiptap editor's own output to its own author; see _Accepted risks_).

**Server action surface**: no new action and no signature change.

| Action                                                    | Change                                                                                                                                                     | Refusal                                    |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| employment, education, custom section saves (`resume.ts`) | after `safeParse` succeeds (array caps already passed), call `findOverCapHtmlField`; on a hit return `htmlTooLongError` and write nothing                  | `htmlTooLongError` with `{max}`            |
| cover letter save (`resume.ts`)                           | same call on the parsed cover letter; a schema failure keeps "Check the cover letter for errors."                                                          | `htmlTooLongError`                         |
| `recordDeletedEntryAction`                                | same call on the parsed entry                                                                                                                              | silent return (fire and forget, unchanged) |
| `htmlTooLongError()` (new helper in `resume.ts`)          | `getTranslations("Builder")` then `t("htmlTooLongError", { max: HTML_FIELD_MAX })`, with `{max, number}` in the message so next-intl formats it per locale | n/a                                        |

**Script**: `scripts/db/stored-html.ts`, `"db:stored-html"` in `package.json` with the same `node --conditions=react-server ... --import ./scripts/baseline/register.mjs` runner as `db:resume-indexes` (so it can import `sanitize-html.ts` and `env.ts`). Reads `MONGODB_URI` through `src/lib/env.ts`. The pure part (which paths change, which are over the cap, the per resume `updateOne` arguments) lives in `src/lib/resume/stored-html-plan.ts` with its own unit tests, like `index-plan.ts`. Streams every resume with a cursor projecting `_id`, `updatedAt` and the four HTML field kinds, with no filter on `archivedAt` or `anonId`. Output: totals, then one line per changed field (`<resumeId> <path>`) and one per over cap field (`<resumeId> <path> <length>`), then with `--apply` the count written and the ids skipped because they changed meanwhile. The `deletedresumeentries` collection is not scanned (24 hour TTL, and restore sanitizes).

**Bypass corpus** (`src/lib/sanitize-html.corpus.ts`, a plain array of `{ name, html }` shared by the AC-6 and AC-7 tests): `<script>` with and without content; `<img src=x onerror>`; `<svg onload>`; `<svg><script>`; the `<math><mtext><table><mglyph><style><img onerror>` mutation XSS (HTML that changes meaning when the browser parses it again); `<noscript><p title="</noscript><img onerror>">`; `<template><script>`; `<textarea><script>`; split tag `<scr<script>ipt>`; unclosed `<img src=x onerror=alert(1)//`; comment wrapped script; attribute breakout `<p title="</p><script>">`; `javascript:` in mixed case, with an entity (`&#106;`, `&colon;`), with a tab or newline inside, with a leading space and with a leading control character; `vbscript:`; `data:text/html`; `//evil.com`, `\\evil.com`, `/\evil.com`, `  //evil.com`, `/<tab>/evil.com`, `&#47;&#47;evil.com`, `///evil.com`; `span` style with `expression()`, `url(javascript:)`, a named colour and two properties; `mark` with `onclick` next to `data-color`; `iframe`, `object`, `embed`, `form`, `input autofocus onfocus`, `details open ontoggle`, `base href`, `meta http-equiv=refresh`, `link rel=stylesheet`, `<style>@import</style>`; `a target=_blank`; and an `id`/`class` on an allowed tag. Every payload that can run script does so as `window.__xss=1` written into the payload string itself (for example `<img src=x onerror="window.__xss=1">`), so the render test and AC-8 can check one marker.

**Value sourcing**:

| Action                    | Value produced / displayed | Source                                                                                          |
| ------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------- |
| any render of stored HTML | the HTML                   | the DB field, after `sanitizeStoredResume` in the loader that read it                           |
| tripwire log              | resume id                  | `_id` of the document the loader read                                                           |
| tripwire log              | loader name                | a string literal at each of the three call sites                                                |
| tripwire log              | changed field paths        | `changed` from `sanitizeStoredResume` (section key, array index, field)                         |
| over cap refusal          | `{max}` in the message     | `HTML_FIELD_MAX`, formatted by next-intl's `{max, number}` for the caller's locale              |
| over cap refusal          | which field                | `findOverCapHtmlField` on the parsed payload (used for the refusal only, not shown to the user) |
| tripwire log              | logged already             | the module level `Set` of resume ids in `logStoredHtmlChange` (per server process)              |
| over cap refusal          | message text               | new `Builder.htmlTooLongError` in `messages/en.json` and the es, fr and ro catalogs             |
| rewritten link            | target                     | the stored `href` with its slash or backslash prefix replaced by `https://`                     |
| script `--apply`          | concurrency guard          | the `updatedAt` value read in the same pass                                                     |
| script report             | length                     | `field.length` of the stored string                                                             |

**Key invariants**:

- No stored HTML reaches a `dangerouslySetInnerHTML` sink without passing `sanitizeHtml` on the server read that produced it; saves keep sanitizing too.
- `sanitizeHtml(sanitizeHtml(x)) === sanitizeHtml(x)` for every input (both walls and the script rely on this).
- The read side pass never changes a non HTML field and never writes to the database.
- Logs never contain user HTML or text.
- The only raw HTML sinks stay the two in the guard test's `ALLOWED_RAW_HTML_SINKS`.

**Security model**:

- Author (signed in or anon): writes HTML only into their own resume (spec 0003's rules, unchanged); the save path cleans it.
- Viewer of a share link, the dashboard, and headless Chromium during export (which carries the owner's cookies): receive only HTML cleaned on that read.
- Attacker controlled sources treated the same: typed input, pasted HTML, AI import output (already sanitized at create), old rows.
- Compliance: no new personal data. The tripwire log holds a resume id and field paths only.

**Configuration required**: none (no new env vars).

**Critical test scenarios**:

- Corpus: every payload through `sanitizeHtml` meets the AC-6 checks and is stable on a second pass. Verifies **AC-1**, **AC-6**
- Links: `//evil.com`, `\\evil.com` and `/\evil.com` become `https://evil.com`; `https://ok.com`, `mailto:a@b.co` and `/about` are untouched. Verifies **AC-1**
- Read side: `getSharedResume` on a document seeded with a raw `img onerror` returns it cleaned, logs one `stored_html_changed` with the right path and no content; a clean document logs nothing. Same for `getActiveResume` and `listUserResumes`. Verifies **AC-2**, **AC-3**
- Duplicate: duplicating a seeded dirty resume stores a clean copy. Verifies **AC-2**
- Render: both previews rendered with the cleaned corpus contain no forbidden tag, handler or link. Verifies **AC-7**
- Cap: an employment save with a 20,001 character description writes nothing and returns `htmlTooLongError` in the caller's language; 20,000 saves. Verifies **AC-4**
- Script: on the e2e database seeded with one dirty field, one over cap field and one clean resume, the dry run lists the first two and changes nothing; `--apply` rewrites only the dirty field, leaves `updatedAt` as it was, never touches the over cap one, and skips a resume edited between read and write. Verifies **AC-5**
- End to end: the seeded share page runs no payload. Verifies **AC-8**
- Regression: full suites, guard test and `pnpm baseline:compare`. Verifies **AC-10**

## Build plan

Tracer bullet slices: each runs end to end (code, tests, merge) and ships on its own. The scan script lands before the cap, so the owner can confirm no live field is over the cap before it ships.

1. **Sanitizer fix and bypass corpus**: protocol relative rewrite and `allowProtocolRelative: false` in `src/lib/sanitize-html.ts`; `src/lib/sanitize-html.corpus.ts`; corpus unit tests in `src/lib/sanitize-html.test.ts` with the URL protocol and idempotence checks, satisfies **AC-1**, **AC-6**
2. **Read side wall**: `sanitizeStoredResume` in `src/lib/sanitize-html.ts`; call it in `getActiveResume`, `getSharedResume`, `listUserResumes` and `duplicateResume`; `stored_html_changed` added to the `SecurityEvent` type in `src/lib/auth/security-log.ts` and logged from the three loaders; service tests; jsdom render tests for both previews; the share page Playwright test seeding the e2e database directly, satisfies **AC-2**, **AC-3**, **AC-7**, **AC-8**
3. **Scan script**: `src/lib/resume/stored-html-plan.ts` with unit tests, `scripts/db/stored-html.ts` and the `db:stored-html` package script; the owner then runs it without `--apply` on `jovra_preprod` and reports the counts, satisfies **AC-5**
4. **HTML size cap**: `HTML_FIELD_MAX` and `findOverCapHtmlField` in `src/lib/validations/resume.ts`; drop the `.max(20000)` from `coverLetterSchema.body`; call the check in the employment, education, custom section, cover letter and tombstone record actions; the `htmlTooLongError` helper and key in all four catalogs; action tests, plus a component test that the employment form does not block a 20,001 character description. Merge only after slice 3's dry run shows no field over 20,000 (if one exists, the owner decides for that row first), satisfies **AC-4**
5. **Close out**: point the CSP comment in `next.config.ts` to this spec; record the accepted risks as final; the owner runs `pnpm db:stored-html --apply` (after slice 1 and 2 are live, so the rewritten links do not keep tripping the warning); run the full suites, the guard test and `pnpm baseline:compare`, satisfies **AC-5**, **AC-9**, **AC-10**

## Consequences

**Positive**:

- A missed save path, an old row or a future sanitizer change can no longer reach a viewer uncleaned: two independent walls, each tested on its own (AC-8 proves the read wall alone).
- A save path that forgets the sanitizer now shows up in the logs instead of staying silent.
- Protocol relative links can no longer send a share page visitor to another host by surprise.
- HTML fields have a bound, so the sanitizer, the DOCX regex and the document size can't be pushed with a megabyte of markup.
- The sanitizer has a real bypass corpus, so a `sanitize-html` upgrade that weakens it fails CI.

**Negative / tradeoffs**:

- Every resume read now runs the sanitizer over its HTML fields. The dashboard does it for every resume it previews. The cost is small for resume sized text, but it is work on every page load that was free before.
- The tripwire logs each resume once per server process, so a dirty row is reported again after each cold start or deploy, not once ever. If a loader is ever wrapped in `"use cache"`, the log would only fire when the cache fills.
- A `sanitize-html` upgrade or allowlist change that alters output for already stored HTML will fire the tripwire for many rows at once (a false alarm). After such a change, run `pnpm db:stored-html --apply` to bring stored rows in line.
- One more script the owner runs by hand, and one more user facing message in four languages.
- Descriptions are now capped, which softens the earlier "not stricter than Word" stance (at 10 times the soft counter, no real resume should reach it).
- `'unsafe-inline'` stays, so the CSP is not a script wall; it only stops injected markup from loading from or sending to another host.

**Neutral**:

- No new collection, field, index, env var, dependency or service.
- `sanitize-html` stays the library (no DOMPurify, which needs jsdom and crashed the production bundle before).

**Accepted risks** (AC-9):

- **`script-src 'unsafe-inline'` stays.** A nonce CSP needs every page rendered per request, which conflicts with Partial Prerendering under `cacheComponents`; Next's hash based option (`experimental.sri`) covers script files, not the inline bootstrap scripts the App Router emits, and is experimental. The defence is the two sanitizer walls, the bypass corpus and the existing origin allowlist (`default-src 'self'`, `connect-src` and `img-src` limited to this origin and Vercel Blob). Revisit when Next supports nonces or hashes with Partial Prerendering, or if a sanitizer bypass is ever found in production.
- **The builder's live preview of unsaved edits is not sanitized.** It renders the Tiptap editor's output, which its schema limits to known nodes, and only the author sees it. Anything saved is cleaned on save and again on the next read.
- **Links with no scheme (`/about`) stay allowed.** They point back into Jovra and cannot run script.

## Migration plan

**Strategy**: slice by slice deploy, then a one time cleanup by script.
**Phases**:

1. Deploy slices 1 and 2. Pure code; each reverts with one commit. From here every read is cleaned, so any dirty row is already harmless; the tripwire may log rows saved with protocol relative links before slice 1.
2. Deploy slice 3. The owner runs `pnpm db:stored-html` (no `--apply`) on `jovra_preprod` and shares the counts.
3. If no field is over 20,000, merge slice 4. If one is, the owner decides for that row first.
4. Slice 5: the owner runs `pnpm db:stored-html --apply`. Stored rows match what readers already see, and the tripwire goes quiet.

**Rollback**: every slice reverts with one commit. The `--apply` run only replaces HTML with its sanitized form, which is what every reader already receives, so there is nothing to undo.
**Risks**: a sanitizer output change between the dry run and `--apply` would rewrite more rows than reported; run `--apply` from the same commit as the dry run.

## Follow-up

- [ ] Section 5 (uploads, import): apply `HTML_FIELD_MAX` to the AI import path (`createResumeFromImport`) along with the entry caps already deferred there; it is sanitized today but not capped.
- [ ] Revisit `'unsafe-inline'` when a Next.js release supports nonce or hash CSP with Partial Prerendering.
- [ ] Zod messages in `src/lib/validations/resume.ts` ("Keep it under …") are English only; the forms show them inline. Outside this spec, but it breaks the "every user facing string in four catalogs" rule.

## Rationale

Reasoning, options and evidence: see [rationale.md](rationale.md).
