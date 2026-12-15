# 0005. Rationale: harden uploads, CV import and photos

Decision record for [index.md](index.md). `/develop` does not need this file.

## Context

Three paths take files from untrusted callers, one of them with no session at all: the photo (`src/app/actions/photo.ts`, `src/lib/photo/`), the dashboard import and the homepage "Upload my CV" (`src/app/actions/resume-import.ts`). The photo path was hardened in November 2026: it checks the container with sharp before decoding, caps pixels, re-encodes, and allowlists the stored URL. The import paths trust much more: the declared MIME type, the unzip, and the model's output.

The forces: the app runs on Vercel Functions (request bodies capped at 4.5 MB by the platform), Server Actions cap bodies at 1 MB unless configured, the import costs an AI call per file, the homepage path creates an account, and the stored resume renders raw HTML and `href`s on a public share page whose CSP still allows inline script (accepted in spec 0004). Dev and prod share the `jovra_preprod` database; `autoIndex` is off. The repo is private.

### Findings (2026-12-15, from `main` at 940cdab)

1. **Imported links skip the https rule.** `linkEntrySchema` prefixes typed URLs with `https://`; `importedResumeSchema.links[].url` is any string and `createResumeFromImport` stores it, so a crafted CV can store `javascript:` and `resume-preview.tsx` renders it as an `href` on `/r/[shareId]`. Clicking runs script, since `script-src 'unsafe-inline'` covers `javascript:` URLs.
2. **The real body limit is 1 MB.** No `experimental.serverActions.bodySizeLimit`, so Next.js refuses bodies over 1 MB before the action runs; the 8 MB (photo) and 10 MB (import) checks are dead code, and a 2 MB CV fails with a generic error. The homepage dialog advertises "max 10MB".
3. **CV type comes from the declared label only.** `file.type` is the caller's claim. A DOCX is unzipped by mammoth (JSZip) with no bound on inflated size: a zip bomb under the body limit can expand to gigabytes in memory.
4. **AI output is not capped.** No section caps, field maximums or `HTML_FIELD_MAX` on import (spec 0003 follow up).
5. **Photos outlive their rows.** The `archived_ttl` and `anon_draft_ttl` indexes delete resumes inside MongoDB; nothing deletes their public Blob photo.
6. **Account before file.** `uploadCvAction` claims the email and signs in before it reads the file (open since 2026-12-14).
7. **Duplicates share a blob.** `duplicateResume` copies `personalDetails.photo` including `pathname`; removing or replacing the photo on either copy calls `del()` on the shared blob and breaks the other.
8. **The summary has no maximum** (`z.string().trim()`), which matters once the body limit rises.
9. **SSRF: none on these paths.** No user URL is fetched; `isTrustedPhotoUrl` binds the photo URL. Puppeteer is section 6.

## Options considered

### Size limit

- **4 MB everywhere (chosen).** Set `bodySizeLimit` under Vercel's cap, one file constant, client pre checks. _Pro_: small, fixes real 1 to 4 MB CVs. _Con_: raises the body limit for every action; refuses CVs over 4 MB.
- **Direct upload to a private Blob store.** _Pro_: no size ceiling. _Con_: a token route, a private store, cleanup of unprocessed uploads, and a server side fetch of the stored file: a lot of new surface for a rare need.
- **Keep 1 MB, fix the text.** _Pro_: no config change. _Con_: refuses real CVs.

### DOCX bound

- **Own central directory reader plus `zlib` `maxOutputLength` (chosen).** _Pro_: measures real inflated bytes, no dependency, easy to test with generated bombs. _Con_: code to own; JSZip may read an archive differently.
- **`yauzl`.** _Pro_: mature streaming reader. _Con_: a new dependency for one check; still needs byte counting.
- **Declared sizes only.** _Pro_: trivial. _Con_: a bomb lies in its headers, so it is no bound.
- **Drop DOCX.** _Pro_: no unzip at all. _Con_: Word users lose import.

### Import caps

- **Clamp (chosen).** _Pro_: the user gets a resume and cannot fix the model's output anyway. _Con_: silently shortens an extreme CV (logged).
- **Refuse the import.** _Pro_: strict. _Con_: punishes the user for the model.
- **`maxOutputTokens` only.** _Pro_: bounds cost. _Con_: does not bound shape; kept as an addition, not the answer.

### Links

- **One rule on import, read and scan (chosen).** _Pro_: the same "clean on write, clean on read, find old rows" wall as spec 0004. _Con_: one more pass on every read.
- **Import only.** _Pro_: smallest. _Con_: any row already holding a bad link stays live.

### Orphaned photos

- **Sweep script plus a daily job (chosen).** _Pro_: catches every way a row disappears (both TTLs, any future path). _Con_: a scheduled job with production write secrets.
- **Manual sweep.** _Pro_: no secrets outside the owner's machine. _Con_: orphans pile up between runs.
- **Accept the risk.** _Pro_: nothing to build. _Con_: faces stay public at a URL past viewers already have.

### Scheduler

- **GitHub Actions schedule (chosen).** _Pro_: reuses CI, no public endpoint, no `CRON_SECRET` in the app. _Con_: production secrets in GitHub; depends on Actions.
- **Vercel Schedules route.** _Pro_: runs beside the app with its env. _Con_: a public, secret guarded endpoint, and the product is in beta.
- **Vercel Cron.** _Pro_: works today. _Con_: being migrated to Schedules; same endpoint cost.

### Shared photo blobs

- **Delete only when unreferenced (chosen).** _Pro_: also fixes existing duplicates, and matches the sweep's rule. _Con_: one indexed query per delete, and a narrow race with a concurrent duplicate.
- **Copy on duplicate.** _Pro_: clean ownership. _Con_: existing duplicates stay broken without a backfill.

### Homepage order

- **Checks first, model after the claim (chosen).** _Pro_: no account from a bad file; an existing email never costs an AI call. _Con_: a model failure still leaves a signed in user with no resume, though one told how to retry.
- **Model before the claim.** _Pro_: no account without a resume. _Con_: collision emails spend AI.
- **Roll back the account.** _Con_: a delete path for a fresh user and session, the H-7 risk spec 0002 avoided.

## Rationale

Every gap here is a missing check on an existing path, so fixing in place beats any replacement: the paths, auth and rate limits from spec 0003 stay, and each gets a check on the real bytes before the costly step (sharp decode, mammoth, the model, the account claim). The 1 MB finding makes the size decision urgent and cheap: the platform caps bodies at 4.5 MB, so 4 MB is the largest limit that needs no new upload architecture, and a CV is rarely bigger.

The DOCX bound has to measure, not trust, because the zip headers are attacker written; Node's `zlib` already offers a hard output limit, so a small reader costs less than a dependency and can be tested against generated bombs. The link fix copies spec 0004 deliberately: the share page is public and the CSP cannot stop `javascript:` URLs, so the read side wall is the one that protects rows written before this fix.

Orphan cleanup belongs in a sweep, not in delete hooks, because rows disappear inside MongoDB (TTL) where no app code runs. GitHub Actions avoids adding a public endpoint to the app; the cost is two strong secrets in GitHub, limited by a read only job, counts only logs, an empty database guard and a manual first dry run.
