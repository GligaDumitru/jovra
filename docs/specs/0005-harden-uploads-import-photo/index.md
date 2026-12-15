# 0005. Harden uploads, CV import and photos in place

**Date**: 2026-12-15
**Status**: Accepted

## Summary

Three paths take files from users: the resume photo, the dashboard CV import, and the homepage "Upload my CV". Today the real size limit is Next.js's hidden 1MB default, CV types are trusted from the browser's label, a Word file is unzipped with no size bound, AI output is stored with no caps (including links that can carry `javascript:`), and photos outlive their resumes in public storage. This spec fixes each in place: one real 4MB limit, checks on the actual file bytes, a bounded unzip, capped and cleaned AI output, links checked on import and on every read, photo blobs deleted only when nothing uses them, and a daily sweep of orphaned photos. Users see clearer messages in their own language and nothing else changes.

The decision history (context, findings, options considered and rationale) is in [rationale.md](rationale.md).

## Requirements

**User stories**:

- As a person importing a CV, I want a clear message when my file is too big or not really a PDF or DOCX, so I know what to fix.
- As someone opening a shared resume, I want no link on it to run script, whatever file its author imported.
- As a person who deletes a resume or whose draft expires, I want my photo removed from public storage too.
- As the owner, I want a hostile file to be refused cheaply, before it can use up memory, AI budget, or an account.

**Acceptance criteria**:

- **AC-1**: `next.config.ts` sets `experimental.serverActions.bodySizeLimit: "4mb"`. One isomorphic constant, `UPLOAD_MAX_BYTES = 4_000_000` (in new `src/lib/validations/upload.ts`), is the file cap for `uploadPhotoAction`, `importResumeAction` and `uploadCvAction` (replacing the 8MB and 10MB constants), leaving room under the body limit for the multipart overhead and the email field. The three dialogs (`photo-field.tsx` / `photo-upload-dialog.tsx`, `import-resume-dialog.tsx`, `upload-cv-dialog.tsx`) check `file.size > UPLOAD_MAX_BYTES` (for the photo, the cropped blob that is actually sent) before calling the action, show `Uploads.fileTooLarge` and send no request. The server repeats the check and returns the same message. If an action call throws (a body over the limit from a crafted request, a network failure), the dialog shows `Uploads.uploadFailed` and stays usable. The size hint in each dialog reads its number from `UPLOAD_MAX_BYTES` (4 MB), never a literal.
- **AC-2**: After the declared type check (PDF or DOCX; the legacy `.doc` message stays), and before any parsing or model call, the server checks the bytes: a PDF must contain `%PDF-` within its first 1,024 bytes; a DOCX must pass AC-3. A file whose bytes do not match its declared type returns `Uploads.wrongFileType`, calls no parser and no model, and logs `upload_rejected` with `reason: "signature"` (AC-14).
- **AC-3**: A new server only `inspectDocx(buffer)` in `src/lib/import/docx-check.ts` runs before mammoth and refuses the file unless all hold: it starts with `PK\x03\x04`; the end of central directory record is found and its comment ends exactly at the last byte (no trailing data); it is not ZIP64; it has at most 1,000 entries; entry names are unique; `word/document.xml` is present; no entry has the encrypted flag (general purpose bit 0); every entry uses method 0 (stored) or 8 (deflate); every entry, inflated with `zlib.inflateRawSync` and `maxOutputLength` set to what is left of a 50 MiB (52,428,800 byte) total budget, stays within that budget and inflates to exactly its declared uncompressed size. A refusal returns `Uploads.wrongFileType` for a structural failure and `Uploads.fileTooComplex` for the entry count or size budget, and logs `upload_rejected` with the matching reason (AC-14). It uses only Node's `zlib`, no new dependency. Parser rules, all of which refuse with `zip_structure` unless noted:
  - The end of central directory record is searched for only in the last 22 + 65,535 bytes, and the last match is taken.
  - Its disk number fields are 0 (no multi disk archive).
  - Its two entry counts are equal and match the number of central directory records actually read.
  - The central directory ends exactly where that record begins.
  - Every read goes through a bounds checked helper (`readUInt16LE` / `readUInt32LE` after a length check), so a lying offset throws a refusal and never reads out of range or loops.
  - For each entry, the local header at its offset has signature `PK\x03\x04`. The data starts at offset + 30 + the name length + the extra length from the local header, and data start + compressed size lies at or before the central directory start.
  - Sizes come from the central directory. The data descriptor flag (bit 3) is therefore allowed.
  - A stored (method 0) entry must have compressed size equal to uncompressed size.
  - Overlapping entries need no special rule: each entry's inflation counts against the one 50 MiB budget, so shared data cannot multiply past it.
  - A `zlib` `ERR_BUFFER_TOO_LARGE` is reason `zip_size`.
  - `inflateRawSync` blocks the server for up to roughly 100 to 300 ms on a worst case file within the budget. That is accepted.
- **AC-4**: The DOCX path is split in two: `extractDocxText(buffer)` (inspect, then mammoth) and the model call. Both import actions use the split, so all text checks run before the model call. Extracted text that is empty after trimming returns `Uploads.emptyDocument` and makes no model call. Text over 50,000 characters is refused with `Uploads.textTooLong` (logged, reason `text_length`) and never sent to the model. A DOCX that passes AC-3 but that mammoth cannot read is refused with `Uploads.wrongFileType`, logged with reason `zip_structure`, and never throws out of the action. On the homepage path, mammoth runs before any sign in; its CPU cost is accepted, bounded by AC-1, AC-3 and the upload rate limit. Both `generateObject` calls in `resume-import.ts` set `maxOutputTokens: 16_000`.
- **AC-5**: In `uploadCvAction`, every check in AC-1 to AC-4, including mammoth's text extraction for a DOCX, runs before `consumeEmailRateLimit` and `claimEmail`. A file that fails any of them creates no user, sends no email and uses no email budget. Only the model call runs after the claim. If it fails, the person stays signed in and gets `Uploads.importFailedSignedIn` ("Your account is ready, but we couldn't read that file. Open your dashboard and try the import again."). An existing email still never reaches the model; with a bad file, the file error now shows instead of the collision message.
- **AC-6**: A new isomorphic `safeLinkUrl(raw): string | null` in `src/lib/validations/resume.ts` trims the value, then builds a probe with every ASCII control and whitespace character removed.
  - A probe starting with `http://` or `https://` (any case) returns the trimmed value.
  - A probe of the form `host:port` is treated as having no scheme. The host is `localhost`, or letters, digits, dots or hyphens with at least one dot; then `:`, one or more digits, then the end or `/`, `?` or `#`. A host with no dot is a scheme, so `tel:123` is dropped while `example.com:8080/x` and `localhost:3000` get `https://` (decided during the build, 2026-12-15, because the looser wording contradicted the AC-15 table on `tel:123`).
  - Any other probe starting with a scheme (`^[a-z][a-z0-9+.-]*:`) returns `null`. That covers `javascript:`, `JaVaScRiPt:`, `java\tscript:`, `data:`, `vbscript:`, and also `mailto:` and `tel:`, which typed links cannot hold either.
  - Anything else returns `https://` plus the trimmed value.

  It is applied in three places:
  - **Import**: every imported link goes through the clamp (AC-7). A URL over 200 characters is dropped (import only), a `null` drops the link, and labels are cut to 60 characters.
  - **Read side**: `sanitizeStoredResume` gains a `links` branch (its `StoredHtmlFields` type gains `links?: { url: string }[]`). It replaces each `links[].url` with its result and drops a link that gets `null`, so `getActiveResume`, `getSharedResume`, `listUserResumes` and `duplicateResume` never return an unsafe URL. A change is logged as `stored_html_changed` with the path `links.N.url`, where N is the index in the stored array. The read side never drops a link for its length.
  - **Scan**: `STORED_HTML_PROJECTION` gains `links` and `personalDetails.summary`. `planStoredHtmlRow` gains a whole array change kind, `{ path: "links", value: Link[] }`, beside its string changes, and reports the dropped or changed `links.N.url` paths. `--apply` sets `links` as one whole array inside the same single guarded update per resume as spec 0004, never `$set` on `links.N.url`.

  Visible effect on existing data, accepted:
  - A stored scheme-less URL (only imports wrote these) now renders with `https://` in front.
  - A stored `mailto:`, `tel:` or other non web link disappears from the resume.

  Typed links (`linkEntrySchema`) keep their current behavior.

- **AC-7**: The inline field maximums in `src/lib/validations/resume.ts` move into one exported `FIELD_MAX` object (for example `FIELD_MAX.company = 160`), and the schemas read from it. This refactor is in scope, and the manual limits do not change. A new `clampImportedResume(data)` in `src/lib/resume/import-caps.ts`, called first inside `createResumeFromImport` (so both import paths, and before the resume name falls back to `fullName`), returns the clamped data and the changed paths. In order:
  1. It trims every string.
  2. It runs each link through the import rule of AC-6, then drops links with an empty URL.
  3. It cuts each list to its `SECTION_CAPS` entry: links 20, employment 50, education 50, skills 100, languages 30, custom sections 20, items per section 50.
  4. It cuts each plain text field to its `FIELD_MAX` value.
  5. It sets `email` to `""` unless it passes `z.email()` and is at most 254 characters.
  6. It cuts `summary` (plain text, rendered as text, never as HTML) to `HTML_FIELD_MAX` characters.
  7. It runs each description through `sanitizeHtml` and sets one still over `HTML_FIELD_MAX` to `""`. A description is never cut partway, so no tag is ever split.

  When anything changed beyond trimming whitespace, `createResumeFromImport` logs one `import_clamped` event after the resume is created, with its new id (AC-14). The import still succeeds.

- **AC-8**: `personalDetails.summary` (plain text) gets a length cap only: `HTML_FIELD_MAX` (20,000) characters, on the server only, the same way spec 0004 caps HTML fields. The shared schema gets no `.max()`. `savePersonalDetailsAction` refuses an over cap value with `Builder.htmlTooLongError` and writes nothing. `pnpm db:stored-html` lists stored summaries over the cap (report only). A stored over cap summary is left as it is and still shown in full; the owner decides on it by hand.
- **AC-9**: The photo upload uses `UPLOAD_MAX_BYTES` (AC-1). The content check stays as it is (sharp reads the header, then allows JPEG, PNG or WebP only, 50 megapixels at most, re-encoded to a 480 px JPEG with no EXIF). An `UnsupportedPhotoFormatError` additionally logs `upload_rejected` with `kind: "photo"`, `reason: "signature"`.
- **AC-10**: Replacing or removing a photo deletes the old blob only when no resume row (active, archived or anon) still holds that `personalDetails.photo.pathname`, checked after `setPhoto` has written with `ResumeModel.exists({ "personalDetails.photo.pathname": pathname })`. The filter has no `userId`, no `archivedAt` and no `anonId` condition, and it matches on `pathname`, never `url`. Accepted race: a `duplicateResume` that copies the row between `setPhoto` and `del()` leaves the copy pointing at a deleted blob (a broken photo the user can replace). The sweep cannot repair this, and it is rare enough to accept. A new sparse index `photo_pathname_1` on `personalDetails.photo.pathname` backs the check; it is declared in `src/models/Resume.ts` and applied with `pnpm db:resume-indexes --apply`. Duplicating a resume and then removing the photo from either copy leaves the other copy's photo working.
- **AC-11**: A script, `pnpm blob:orphans` (`scripts/blob/orphans.ts`), lists every blob under `resume-photos/`, then reads every `personalDetails.photo.pathname` in `resumes` (all rows). A blob is an orphan when its pathname matches `PHOTO_PATHNAME` (`isTrustedPhotoPathname`), no row holds it, and its `uploadedAt` is more than 24 hours ago. Blobs that do not match the pattern are counted and never touched. By default it changes nothing and prints counts only: listed, referenced, too new, unmatched, orphans. `--list` also prints the orphan pathnames. `--apply` deletes orphans in batches of at most 100 and prints the count. It refuses to run at all unless the connected database's name equals `SWEEP_EXPECTED_DB` (default `jovra_preprod`, overridable by that variable), and refuses `--apply` when `resumes` holds no documents. `--apply` also refuses when there are orphans but not one listed photo blob is referenced, and when orphans are more than half of the photo blobs (referenced, too new and orphans together) and more than 50. `--allow-many` overrides those two after the owner checks the counts by hand; nothing overrides the empty case. A refused `--apply` deletes nothing and exits 1, and the report only run says when `--apply` would refuse. The guards live in the pure `applyRefusal` in `src/lib/photo/orphan-plan.ts`. Listing pages through the whole store first and reading references second. If any page of the listing or the reference read fails, it deletes nothing and exits 1. A failed delete batch is reported and the run exits 1 after the remaining batches. It reads `MONGODB_URI` and `BLOB_READ_WRITE_TOKEN` through its own small Zod check and imports neither `src/lib/env.ts` nor anything that pulls it in, because CI has none of the app's other secrets. It exits 0 when it runs, and 1 when it cannot connect or list.
- **AC-12**: A workflow, `.github/workflows/blob-orphans.yml`, runs `pnpm blob:orphans --apply` daily at 03:17 UTC and on `workflow_dispatch`, with `permissions: contents: read`. It takes the GitHub secrets `ORPHAN_SWEEP_MONGODB_URI` (the `jovra_preprod` database) and `ORPHAN_SWEEP_BLOB_TOKEN` (the production Blob store's read and write token), and the job is skipped when either secret is missing. Its log shows counts only.
- **AC-13**: Every user facing error returned by `uploadPhotoAction`, `removePhotoAction`, `importResumeAction` and `uploadCvAction`, and every size hint in the three dialogs, comes from a new `Uploads` namespace in `messages/en.json` with es, fr and ro translations (the builder writes them), resolved with the caller's locale through `getTranslations("Uploads")`, as `actions/resume.ts` already does for `Builder`. No English literal remains in those return values. The keys are:
  - `noFile`, `noPhotoFile`
  - `fileTooLarge` (`{max}`), `uploadFailed`, `removeFailed`
  - `wrongFileType`, `wrongPhotoType`, `legacyDoc`
  - `fileTooComplex`, `textTooLong`, `emptyDocument`
  - `noResume`, `tooManyUploads`, `tooManyRequests`
  - `signInToImport`, `aiNotConfigured`, `importFailed`, `importFailedSignedIn`
  - `invalidEmail`, `emailExists`, `signInFailed`
  - `sizeHint` (`{max}`)

  `{max}` is always `formatUploadMax(locale)` from `src/lib/validations/upload.ts`, which formats `UPLOAD_MAX_BYTES / 1_000_000` as a locale number ("4"), with "MB" in the message text. It shows decimal megabytes, which is what the 4,000,000 byte file cap is (the config's 4 MiB body limit is a separate, larger number). Action tests mock `getTranslations` as a key echo, as `input-guard.test.ts` does.

- **AC-14**: Security events go through `logSecurityEvent`, extending its `SecurityEvent` union. `upload_rejected`: `{ kind: "photo" | "pdf" | "docx", reason: "signature" | "zip_structure" | "zip_entries" | "zip_size" | "zip_method" | "zip_encrypted" | "zip_missing_document" | "text_length", action: "uploadPhotoAction" | "importResumeAction" | "uploadCvAction" }`. `kind: "photo"` and `kind: "pdf"` only ever carry `reason: "signature"`; the `zip_*` reasons and `text_length` are `kind: "docx"` only. `kind: "docx"` also carries `reason: "signature"` when a file declared as DOCX is not a zip at all (AC-2). `import_clamped`: `{ resumeId: string, paths: string[] (first 20), pathCount: number }`, logged after the resume is created. Neither ever holds a file name, file content, extracted text, an email or a URL. An over cap size and a wrong declared type are ordinary mistakes and are not logged.
- **AC-15**: Tests. Unit: `inspectDocx` against zips generated in the test (a valid minimal DOCX; one entry inflating past 50 MiB; 1,001 entries; method 12; the encrypted flag; trailing bytes; duplicate names; a declared size that lies; no `word/document.xml`; a multi disk record; an entry offset past the central directory; a stored entry with unequal sizes; mismatched entry counts; a data descriptor entry that is valid); the PDF signature check; an empty DOCX; a `safeLinkUrl` table (including `javascript:`, `JaVaScRiPt:`, `java\tscript:`, `data:`, `mailto:a@b.co`, `tel:123`, ` https://ok.com`, `example.com`, `example.com:8080/x`, `localhost:3000`); the import only 200 character drop, and a 201 character stored URL that the read side keeps; the scan's whole array `links` change; `clampImportedResume`; the AC-10 reference check; and a pure orphan planner (blobs, references, now → orphans) used by the script. e2e, with no AI call needed: a file over 4,000,000 bytes in each import dialog shows the size message and sends no action request; a text file renamed `.pdf` on the homepage upload shows the wrong type message and creates no user in the e2e database; a resume seeded with a `javascript:` link renders `/r/[shareId]` with no such `href`.
- **AC-16**: No upload, import or photo path fetches a URL taken from user input. Their only network calls are Vercel Blob (`put`, `del`, `list`), the AI Gateway and MongoDB. The photo URL stays bound by `isTrustedPhotoUrl` (existing tests). Imported links are stored and rendered, never fetched by the server. This is confirmed in the close out review; Puppeteer's fetches belong to section 6.

## Decision

**Chosen option**: fix in place, path by path, with one shared size constant, byte level checks, a bounded DOCX reader on Node's `zlib`, an import clamp, one link rule used on import, read and scan, a reference checked photo delete, and a daily orphan sweep run from GitHub Actions.

Each upload path keeps its shape and gains checks on the real bytes before anything costly runs. Stored data gets the same read side wall as spec 0004.

## Feature design

**Data model sketch**: no new collection or field. One new index on `resumes`: `photo_pathname_1`, `{ "personalDetails.photo.pathname": 1 }`, sparse. Existing data changes only through `pnpm db:stored-html --apply` (bad links) and `pnpm blob:orphans --apply` (Blob objects, not rows).

**API surface** (Server Actions and scripts; inputs as today unless noted):

| Surface                                  | Kind   | Key inputs                                   | Key outputs            | Auth                                             | Key errors                                                                                                                                                  |
| ---------------------------------------- | ------ | -------------------------------------------- | ---------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `uploadPhotoAction(formData, resumeId?)` | action | `photo: File` ≤ 4,000,000 bytes              | `{ photo, updatedAt }` | session or anon draft (unchanged)                | `Uploads.fileTooLarge`, `Uploads.wrongPhotoType`, `Uploads.noResume`, `Uploads.tooManyUploads`, `Uploads.uploadFailed`                                      |
| `removePhotoAction(resumeId?)`           | action | resume id                                    | `{ updatedAt }`        | as today                                         | `Uploads.removeFailed`                                                                                                                                      |
| `importResumeAction(formData)`           | action | `resume: File` PDF or DOCX ≤ 4,000,000 bytes | `{ id }`               | `requireUser` first (unchanged)                  | `Uploads.signInToImport`, `fileTooLarge`, `wrongFileType`, `legacyDoc`, `fileTooComplex`, `textTooLong`, `emptyDocument`, `aiNotConfigured`, `importFailed` |
| `uploadCvAction(formData)`               | action | `resume: File`, `email`                      | `{ id }`               | none; rate limited per caller and IP (unchanged) | the import errors plus `Uploads.invalidEmail`, `Uploads.emailExists`, `Uploads.signInFailed`, `Uploads.importFailedSignedIn`                                |
| `savePersonalDetailsAction` (existing)   | action | `summary` ≤ 20,000                           | as today               | as today                                         | `Builder.htmlTooLongError`                                                                                                                                  |
| `pnpm db:stored-html [--apply]`          | script | none                                         | report by id and path  | owner, local                                     | none                                                                                                                                                        |
| `pnpm blob:orphans [--list] [--apply]`   | script | `MONGODB_URI`, `BLOB_READ_WRITE_TOKEN`       | counts                 | owner or the workflow                            | exit 1 on connect or list failure                                                                                                                           |

**Value sourcing**:

| Action                         | Value produced / displayed                  | Source                                                                                            |
| ------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| all three dialogs, all actions | size cap and the "4 MB" in hints and errors | `UPLOAD_MAX_BYTES` in `src/lib/validations/upload.ts`                                             |
| import actions                 | real file kind                              | declared `file.type` for the branch, confirmed by bytes (AC-2, AC-3)                              |
| `inspectDocx`                  | entry count, sizes, methods, flags          | the zip's central directory, plus inflated length measured by `zlib`                              |
| import                         | text length                                 | mammoth's `extractRawText().value.length`                                                         |
| `clampImportedResume`          | each cap                                    | `SECTION_CAPS`, `HTML_FIELD_MAX`, and `FIELD_MAX` (new export in `src/lib/validations/resume.ts`) |
| `clampImportedResume`          | valid email                                 | `z.email()`, at most 254 characters                                                               |
| `import_clamped`               | `resumeId`                                  | the `_id` of the resume `createResumeFromImport` just created                                     |
| all `{max}` placeholders       | "4"                                         | `formatUploadMax(locale)` from `UPLOAD_MAX_BYTES`                                                 |
| orphan sweep                   | allowed database                            | `SWEEP_EXPECTED_DB`, default `jovra_preprod`, compared with the connection's `db.databaseName`    |
| import, read side, scan        | safe link URL                               | `safeLinkUrl(stored or imported url)`                                                             |
| `uploadCvAction`               | the localized error text                    | `Uploads.*` keys, locale from the `locale` cookie                                                 |
| photo delete                   | whether a blob is still used                | `ResumeModel.exists({ "personalDetails.photo.pathname": p })` after `setPhoto`                    |
| orphan sweep                   | blob list and age                           | `list({ prefix: "resume-photos/", cursor })` → `pathname`, `uploadedAt`                           |
| orphan sweep                   | referenced set                              | every `personalDetails.photo.pathname` in `resumes`, read after the listing                       |
| orphan sweep                   | "too new"                                   | `now − uploadedAt < 24 h`                                                                         |
| security events                | `kind`, `reason`, `action`, paths           | the check that failed; the clamp's changed paths                                                  |

**Key invariants**:

- No parser (sharp decode, mammoth, the model) sees a file whose bytes have not passed the checks for its kind.
- Total inflated bytes for one DOCX never exceed 50 MiB, measured, not taken from the zip's headers.
- No stored or returned `links[].url` has a scheme other than `http` or `https`.
- No AI output reaches the database without the clamp and the sanitizer.
- A photo blob is deleted only when no row holds its pathname; the sweep never touches a blob younger than 24 hours or outside the `resume-photos/<uuid>` pattern.
- Logs hold ids, paths, kinds and counts, never content.

**Security model**: authorization is unchanged (spec 0003): the photo needs a session or the anon draft cookie and `canAttachPhoto`; the dashboard import needs `requireUser` before the file is read; the homepage upload is public, rate limited per caller and per IP, and claims an account only after the file passes. The workflow's two secrets give write access to production data and the production Blob store: they live only in GitHub secrets, are used by one job with read only repo permissions, and its log holds counts only. No compliance scope beyond the personal data already held; deleting orphaned photos reduces what is kept.

**Configuration required**:

- `ORPHAN_SWEEP_MONGODB_URI` (GitHub secret): the `jovra_preprod` connection string, for the sweep.
- `ORPHAN_SWEEP_BLOB_TOKEN` (GitHub secret): the production Blob store's read and write token, for the sweep.
- `SWEEP_EXPECTED_DB` (optional, script only): the database name the sweep must be connected to; defaults to `jovra_preprod`.
- No new app env var. Locally the script reads `MONGODB_URI` and `BLOB_READ_WRITE_TOKEN` from `.env.local` or the shell.

**Critical test scenarios**:

- Happy path: a valid 2 MB PDF and a valid DOCX import on the dashboard and the homepage, which needs AI, so it is a manual check on the preview, verifies **AC-1**, **AC-2**, **AC-3**.
- Failure case: a zip bomb DOCX is refused before mammoth, within the budget, verifies **AC-3**.
- Failure case: a bad file on the homepage creates no user, verifies **AC-5**.
- Failure case: a `javascript:` link from an import or in a seeded row never renders as an `href`, verifies **AC-6**.
- Failure case: after a duplicate, removing the photo on one copy keeps the other, verifies **AC-10**.
- Auth/permission: the sweep refuses `--apply` against an empty database, a run with orphans but no referenced photo, and a run that would delete over half of the photos past 50, verifies **AC-11**.

## Build plan

Tracer Bullet: each slice runs end to end (code, messages, tests) and leaves the app working.

1. **Real size limit and the `Uploads` messages**: `bodySizeLimit`, `UPLOAD_MAX_BYTES`, server checks in all three actions, client pre checks and thrown call handling in the three dialogs, the `Uploads` namespace in en/es/fr/ro for every message these actions return, the size e2e, satisfies **AC-1**, **AC-13**
2. **Byte checks and the CV order**: split `extractResumeFromDocx` into `extractDocxText` and the model call (both actions), PDF signature, `inspectDocx` with its generated fixture tests, the text cap, `maxOutputTokens`, the `upload_rejected` event (photo included), moving every check before the claim in `uploadCvAction`, `Uploads.importFailedSignedIn`, the wrong type and no user e2e, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-9**, **AC-14**
3. **One link rule**: `safeLinkUrl` and its table test, import, read side in `sanitizeStoredResume`, `db:stored-html` report and `--apply`, the share page e2e, satisfies **AC-6**
4. **Import clamp and summary cap**: the `FIELD_MAX` refactor (limits unchanged), `clampImportedResume` with tests and the `import_clamped` event, the server only summary cap and its scan line, satisfies **AC-7**, **AC-8**, **AC-14**
5. **Photo blob ownership**: `photo_pathname_1` in the model and `db:resume-indexes`, the reference checked delete and its test, satisfies **AC-10**
6. **Orphan sweep**: the pure planner and its test, `scripts/blob/orphans.ts`, the `blob:orphans` package script, the workflow, satisfies **AC-11**, **AC-12**
7. **Close out**: full unit and e2e suites, the AC-16 review of network calls, the owner runs (index `--apply`, `db:stored-html` dry run then `--apply`, sweep dry run), tick spec 0003's import caps follow up, satisfies **AC-15**, **AC-16**

## Consequences

**Positive**:

- The limits in code are the limits users meet, and CVs between 1 and 4 MB import for the first time.
- A hostile file is refused before it costs memory, AI budget, an email or an account.
- Imported links get the same protection as typed ones, with a second wall on read.
- Photos no longer stay public after their resume is gone, and duplicates stop breaking each other's photos.
- Closes spec 0003's import caps follow up and the open "account before file" finding.

**Negative / tradeoffs**:

- `bodySizeLimit` applies to every Server Action, so every action now accepts bodies up to 4 MB instead of 1 MB. Fields with no maximum (the summary, fixed here) grow with it.
- A CV PDF over 4 MB is refused; there is no larger path.
- The DOCX is inflated twice (once by the check, once by mammoth): bounded, but extra CPU per import.
- `inspectDocx` is about 80 lines of zip parsing the team owns. A parser difference from mammoth's JSZip is narrowed by refusing trailing data and duplicate names, not removed.
- GitHub holds a production database connection string and a Blob write token. A leak of either is serious, and the daily sweep depends on GitHub Actions running.
- The sweep script reads its variables outside `src/lib/env.ts`, a narrow, commented exception to the AGENTS.md rule.
- On the homepage, a bad file with an existing email now shows the file error rather than the collision message.
- Existing imported links change on screen: scheme-less ones gain `https://`, and `mailto:`, `tel:` and other non web links disappear.
- A duplicate made at the same moment its source's photo is replaced can be left with a broken photo (AC-10).
- Mammoth runs for callers who aren't signed in yet (bounded by the size, zip and rate limits).

**Neutral**:

- One new index to apply by hand (`autoIndex` is off).
- A new security event pair to read in the logs.

## Migration plan

**Strategy**: feature in place, with owner run data steps.
**Phases**:

1. Merge slices 1 to 5. Then the owner runs `pnpm db:resume-indexes --apply` on `jovra_preprod` (before the reference check is relied on), then `pnpm db:stored-html` and, if links or summaries are listed, `--apply`.
2. Merge slice 6. Then the owner runs `pnpm blob:orphans` locally against production (dry run), checks that the counts look right (referenced is close to the number of resumes with photos), and only then adds the two GitHub secrets, which turns the scheduled `--apply` on.

**Rollback**: revert the slice's commit. A deleted orphan blob cannot be restored, which is why the dry run and the 24 hour grace come first. Removing the secrets stops the sweep at once.
**Risks**: a wrong `ORPHAN_SWEEP_MONGODB_URI` pointing at a database with rows but not the production ones would delete real photos. The guards catch an empty database, a run where no listed photo is referenced, and a run that would delete over half of the photos past 50; the manual dry run is still the real check.

## Follow-up

- [ ] Section 8: check every Server Action input for strings with no maximum, now that the body limit is 4 MB.
- [ ] Section 7: AI cost and prompt injection for the import prompt beyond `maxOutputTokens` (whether a PDF page cap is worth a parser).
- [ ] If CVs over 4 MB turn out to be common, revisit direct to Blob upload (rationale.md, size options).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
