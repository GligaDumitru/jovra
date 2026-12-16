# 0006. Harden the export pipeline in place

**Date**: 2026-12-16
**Status**: In Progress

## Summary

PDF export starts a headless Chromium (a browser with no window) on the server for every request, and anonymous visitors can use it. Today one caller can start many at once, a render has no overall time limit, another site can start exports in a user's browser, and the browser gets every cookie the user has. This spec fixes each in place: one PDF export at a time per caller, a 45 second deadline that kills a stuck browser, a lower budget for anonymous callers, a same site check, only the cookies the print page needs, and a few extra browser locks. Users see the same exports, plus clear translated messages when one is refused.

The decision history (context, findings, options considered and rationale) is in [rationale.md](rationale.md).

## Requirements

**User stories**:

- As a person exporting a resume, I want a clear message in my language when an export is refused or times out, so I know whether to wait or try again.
- As a signed in user, I want no other website to be able to start exports in my name and use up my budget.
- As the owner, I want one caller, signed in or not, to be unable to tie up many Chromium processes or hold one for minutes.

**Acceptance criteria**:

- **AC-1**: All three export routes (`/api/resumes/export`, `/api/resumes/export-cover-letter`, `/api/resumes/export-docx`) read the `Sec-Fetch-Site` request header first, before any budget, database read or render. Values `same-origin` and `none` (the user opened the link directly) pass; a missing header passes (old browsers, scripts); `same-site`, `cross-site` and any other value are refused with 403 `{ error: "cross_site" }`, use no budget, and log `export_refused` with `reason: "cross_site"` (AC-8). `same-site` is refused on purpose (a sibling subdomain is not this app). Playwright's `page.request` sends no `Sec-Fetch-Site`, so existing e2e calls pass as "missing"; the cross site e2e sets the header itself (`page.request.get(url, { headers: { "Sec-Fetch-Site": "cross-site" } })`).
- **AC-2**: Budgets, each a fixed window of one hour through `consumeRateLimit`:
  - PDF (resume and cover letter share it): signed in callers use the existing `export` bucket, 30 per hour, keyed `user:<id>`; anonymous callers use a new `export-anon` bucket, 10 per hour, keyed `ip:<address>`.
  - DOCX: a new `export-docx` bucket, 60 per hour, keyed by `callerKey()` for everyone.
  - A refusal returns the existing `rateLimitResponse` (429 with `Retry-After`) and logs `export_refused` with `reason: "rate_limited"`.
  - In `rate-limit.ts`, both new buckets join the `RateLimitBucket` union and `POLICIES`, and stay out of `SECURITY_BUCKETS` (`export_refused` already logs them; `rate_limited` would duplicate it).
  - The guard reads the session once and builds `{ key, anon, bucket }`; the key follows `callerKey()` (`user:<id>`, else `ip:<callerIp()>`) without a second session read.
  - With no `x-forwarded-for` and no `x-real-ip` (local runs, no proxy), every anonymous caller shares the key `ip:unknown`, so they share 10 PDF exports per hour and one lease. Accepted; on Vercel the header is always set. H-8 (section 8) owns how the address is read.
- **AC-3**: When a request ends without producing a file for a reason other than the render itself, the unit it used is given back with `refundRateLimit` on the same bucket and key: no resume found (404, including a malformed or foreign `resumeId`), DOCX not supported for the template (404), and an export already running (409, AC-4). A render that fails or times out (AC-5) is not refunded. The 403 of AC-1 never charged anything. Any error thrown after the charge and before Chromium launches (a database error in `getActiveResume` or in taking the lease) is caught by the guard, refunded, and answered with 500 `{ error: "export_failed" }` and `export_failed` with `reason: "error"`. The guard fails closed: if the lease cannot be checked, no Chromium starts.
- **AC-4**: A PDF export (either PDF route) holds a lease in a new `ExportLease` model while it renders, one per caller key (the same key as AC-2: `user:<id>` or `ip:<address>`). The lease is taken after the resume is found and before Chromium launches. While a live lease exists for that key, another PDF export gets 409 `{ error: "already_running" }`, is refunded (AC-3) and logs `export_refused` with `reason: "already_running"`. The lease is released in a `finally` by `_id` and its own `token`, so a late release never removes a newer lease. Release runs last, after the browser process is dead (AC-5 order), so a second export never starts while the first Chromium still lives. A lease nobody releases (a killed function) stops counting after 60 seconds. DOCX takes no lease.
- **AC-5**: One deadline of 45 seconds covers the whole PDF render: browser launch, navigation, the fit wait and `pdf()`. The existing step timeouts stay inside it. How it works in `renderPdf`:
  - A deadline timer starts before launch. The launch itself gets puppeteer's `timeout` option (the time left), and `launchBrowser()` (including `chromium.executablePath()` on Vercel) is raced against the timer with `Promise.race`.
  - If the deadline wins while launch is still running, the launch promise gets a handler that kills the browser as soon as it arrives (`browser.process()?.kill("SIGKILL")`, then `close()`), so a late browser never lives on.
  - The render steps after launch are raced against the same timer.
  - On expiry `renderPdf` throws a typed `RenderTimeoutError`. A puppeteer `TimeoutError` from any step (navigation, selector, `pdf()`) is also turned into `RenderTimeoutError`.
  - `finally`, in this order: clear the timer, kill the process if the deadline passed, `browser.close()` bounded to 5 seconds (then kill), and only then does the route release the lease (AC-4).
  - The route maps `RenderTimeoutError` to 504 `{ error: "timeout" }` with `export_failed` `reason: "timeout"`, and any other error to 500 `{ error: "export_failed" }` with `export_failed` `reason: "error"` and the error's `name` only. DOCX errors get the same 500 and log, with `format: "docx"`.
  - Both PDF route files export `maxDuration = 60`. The project is on the Vercel Hobby plan with Fluid Compute (300 second default), so 60 is allowed; slice 6 confirms Fluid Compute is on for the project.
- **AC-6**: The headless browser gets only the cookies the print page needs. A new pure `renderCookieHeader(cookieHeader)` in `src/lib/pdf/render-cookies.ts` parses the incoming `Cookie` header and keeps only: the Auth.js session cookie (`authjs.session-token` or `__Secure-authjs.session-token`, including its chunks `.0`, `.1` and so on), `ANON_DRAFT_COOKIE`, and `LOCALE_COOKIE`. Parsing rules: split the header on `;`, trim each part, split each part on its first `=` only (values may hold `=`), keep a name only if it matches exactly `authjs.session-token`, `__Secure-authjs.session-token`, either of those plus `.0` to `.9`, `jovra_anon_draft` or `locale`, and join the kept parts with `"; "` in their original order. Auth.js uses the `__Secure-` name when `APP_URL` is https (production) and the plain name on http (local); `src/auth.ts` sets no custom cookie names, and a test pins both. The print pages read nothing else (`getActiveResume` reads the session and the anon cookie; the locale comes from `locale`). It returns `null` when none remain. These are still attached per request and only to the page's own origin (unchanged). The page origin stays `env.APP_URL`, never the request's `Host` header.
- **AC-7**: Extra browser locks in `render-pdf.ts`, each refusing something the print page never needs:
  - New pages and popups: after `browser.newPage()`, a `browser.on("targetcreated")` listener ignores any target whose `type()` is not `"page"` and the export page's own `page.target()`, and closes every other page with `(await target.page())?.close()`, swallowing errors. Closing a popup must not affect the export page's `waitForSelector`.
  - The page bypasses service workers (`page.setBypassServiceWorker(true)`), and the init script below also removes `navigator.serviceWorker`, so a page cannot register one.
  - WebSockets and workers: `page.evaluateOnNewDocument` runs a script in every frame before any page script, which sets `WebSocket`, `WebSocketStream`, `WebTransport`, `Worker`, `SharedWorker`, `EventSource`, `RTCPeerConnection` and `webkitRTCPeerConnection` on `globalThis`, and `serviceWorker` on `navigator`, to `undefined`, not writable and not configurable (each wrapped in its own `try`, since some do not exist in every frame or Chromium version). The print page uses none of them. Workers go too, because a worker has its own `WebSocket`; WebRTC goes because its network traffic (ICE, STUN) is not seen by request interception either. A page script that calls a removed constructor gets a `TypeError`; the export still renders, and the e2e fixture checks exactly that. Request interception does not see sockets, and CDP `Network.setBlockedURLs` does not block them in Chromium (a real test showed a socket still reaching its server), so it is not used. Unit tests check the script against a stand in global; the e2e proof in real Chromium is `e2e/render-lockdown.spec.ts`, which runs the node script `e2e/fixtures/render-lockdown.ts` (a hostile page served locally and exported through `renderPdf`).
  - Downloads are denied with the launch option `downloadBehavior: { policy: "deny" }`, set on both launch paths in `launchBrowser` (Vercel `puppeteer-core` and local `puppeteer`).
  - Any dialog (`alert`, `confirm`, `prompt`, `beforeunload`) is dismissed (`page.on("dialog", (dialog) => void dialog.dismiss())`).

  A blocked subresource request logs `export_request_blocked` with only the scheme and host of the URL (no path or query), replacing today's `console.warn` with the full URL.

- **AC-8**: New security events in `src/lib/auth/security-log.ts`, holding no resume content and no URL path:
  - `export_refused` with `reason: "cross_site" | "rate_limited" | "already_running"`, `format: "pdf" | "cover_letter_pdf" | "docx"` and `anon: boolean`. `anon` is optional and left out for `cross_site`, because that check runs before the session is read.
  - `export_failed` with `reason: "timeout" | "error"`, `format` (all three, DOCX included), and for `error` the error `name`.
  - `export_request_blocked` with `origin` (scheme plus host).

  The three arms join the `SecurityEvent` union, with tests in `security-log.test.ts`.

- **AC-9**: The client shows a specific, translated message for each refusal.
  - A new `Export` namespace in `messages/en.json` and the es, fr and ro catalogs holds `failedTitle`, `alreadyRunning`, `tooMany`, `tooManySoon`, `timedOut`, `resumeFailed`, `coverLetterFailed` and `docxFailed`. `tooMany` uses an ICU plural on `{minutes}` with the categories each language needs: en and es `one` / `other`, fr `one` / `many` / `other`, ro `one` / `few` / `other`. Catalog plural text holds no literal `#` (it always means the count) and uses only `=N`, plural categories and `other` (no `offset:`, `select` or apostrophe quoting), the subset `formatPlural` reads.
  - `downloadFile` throws a new `ExportDownloadError` with `status: number` and `retryAfterSeconds: number | null` (`Retry-After` parsed as an integer; anything else is `null`).
  - The app has no `NextIntlClientProvider` (it passes translated strings to client components as props, see `src/lib/i18n/format.ts`), so the messages reach the hook as a prop. A server only `getExportMessages()` in `src/lib/i18n/export-messages.ts` returns `{ locale, messages }`, the raw `Export` strings (`t.raw`). The key list and the `ExportMessages` type live in a plain module, `src/lib/i18n/export-message-keys.ts` (a value exported from a `"use client"` file is only a client reference on the server). The builder gets it as `labels.exportMessages` from `getBuilderLabels()`; both cover letter pages load it and pass `exportMessages` to `CoverLetterShell`.
  - `useExportDownload(exportMessages)` picks the message itself. The one plural, `tooMany`, is formatted by `formatPlural(template, locale, "minutes", count)` in `src/lib/i18n/format.ts`: it reads the same ICU syntax as the catalogs, picks `=N`, then the `Intl.PluralRules` category, then `other`, and puts the count in place of `#`. Both the plural rules and the number format use `exportMessages.locale` (the `locale` cookie, through `getLocale()`), never the browser's own locale. A template with no plural for that name, or a broken one, comes back unchanged. next-intl's `createTranslator` is not used on the client: it adds about 11.6 KB to the builder's JavaScript, over the 2% baseline gate. A test pins `formatPlural` to next-intl's own output for every catalog and every wait from 1 to 60 minutes.
  - `exportFile(id, url, kind)` takes `kind: "resume" | "coverLetter" | "docx"` in place of the message text. It maps 409 to `alreadyRunning`; 429 to `tooMany` with `minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60))`, or `tooManySoon` when `retryAfterSeconds` is `null`; 504 to `timedOut`; anything else (403, 404, 500, a network error) to the `kind`'s message: `resume` → `resumeFailed`, `coverLetter` → `coverLetterFailed`, `docx` → `docxFailed`. The toast title is `failedTitle`, replacing the hardcoded `"EXPORT FAILED"`.
  - `Builder.exportFailed` is deleted from all four catalogs and from `src/lib/resume/builder-labels.ts`, along with the hardcoded English cover letter message. The test fixtures that hold it (`builder-shell.test.tsx`, `share-dialog.test.tsx`, `builder-header-bar.test.tsx`) are updated, and the catalog parity test and `knip` pass.
- **AC-10**: `/print/resume` and `/print/cover-letter` set `robots: { index: false }` in their metadata. They still render only the caller's own resume (unchanged).
- **AC-11**: DOCX generation is unchanged and its safety is recorded with tests: text that holds `<`, `>`, `&`, quotes and `<script>` ends up as literal text in `word/document.xml` (escaped by the `docx` library); `htmlToDocxBlocks` on a 20,000 character field (the `HTML_FIELD_MAX` cap) finishes in under 1 second (a loose bound so CI stays steady); links come only from `resolveLinks`, so they already pass `safeLinkUrl`. The `Content-Disposition` filename keeps only ASCII letters and digits (unchanged).
- **AC-12**: E2e stays steady with the lease: the PDF export tests in `e2e/builder.spec.ts` that share `E2E_BUILDER_USER` run in a `test.describe.configure({ mode: "serial" })` block, and `e2e/global-setup.ts` runs `ExportLeaseModel.syncIndexes()` and `ExportLeaseModel.deleteMany({})` (a crashed run can leave a live lease for 60 seconds). `sharing.spec.ts` and `photo-ssrf.spec.ts` export once each on their own users and stay as they are. Close out: full unit and e2e suites pass, `pnpm baseline:compare` shows no visual change and no slower export, the `exportleases` TTL index exists on `jovra_preprod` (AC-4), and a manual export on the Vercel preview of a resume with a photo still works (Chromium bundling).

## Decision

**Chosen option**: fix in place, inside the existing routes and `render-pdf.ts`, with one new small model for the lease.

The export keeps its shape (GET route, Chromium loads the real print page). Each gap gets its own guard, in this order per request: same site check, budget, resume lookup, lease, bounded render.

## Feature design

**Data model sketch** (new collection `exportleases`, model `ExportLease` in `src/models/ExportLease.ts`):

| Field       | Type   | Required | Notes                                                                                                        |
| ----------- | ------ | -------- | ------------------------------------------------------------------------------------------------------------ |
| `_id`       | string | yes      | The caller key, `user:<id>` or `ip:<address>` (same as `callerKey()`). Primary key, so one lease per caller. |
| `token`     | string | yes      | `crypto.randomUUID()` per export; release matches on it.                                                     |
| `expiresAt` | Date   | yes      | Now plus 60 seconds. TTL index `{ expiresAt: 1 }`, `expireAfterSeconds: 0`, name `expires_ttl`.              |
| `createdAt` | Date   | yes      | When the lease was taken, for logs and debugging.                                                            |

No relations. Correctness never depends on the TTL monitor: acquire treats a lease past `expiresAt` as free. The TTL index only keeps the collection small.

**Lease operations** (`src/lib/pdf/export-lease.ts`, server only):

- Model: `_id: { type: String }`, `timestamps: false`, exported as `models.ExportLease ?? model("ExportLease", schema)`, like `RateLimit.ts`.
- `acquireExportLease(key)`: `findOneAndUpdate({ _id: key, expiresAt: mongoose.trusted({ $lte: now }) }, { $set: { token, expiresAt, createdAt: now } }, { upsert: true })`. On insert the `$set` fields and the `_id` from the filter are written, so `token` and `createdAt` are always set. A live lease makes the filter miss, the upsert insert collides on `_id`, and a `MongoServerError` with `code === 11000` means "already running": return `null`. Any other error is thrown (the guard fails closed, AC-3). Otherwise return the token. `mongoose.trusted` wraps only the `$lte` operand, because `sanitizeFilter` is on (spec 0003); the trusted operator source scan test covers the new file.
- `releaseExportLease(key, token)`: `deleteOne({ _id: key, token })`. Errors are logged and never thrown.
- Timing: lease 60 seconds against at most 45 seconds of render plus 5 seconds of close, taken after the resume lookup, so it outlasts a normal export.

**API surface** (all GET, unchanged paths and query):

| Route                                       | Steps in order                                                                                                         | Success  | Errors                                                                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `/api/resumes/export?resumeId`              | site check, budget (`export` or `export-anon`), `getActiveResume`, lease, render (45 s), release, `markResumeExported` | 200 PDF  | 403 `cross_site`, 429, 404 (refunded), 409 `already_running` (refunded), 504 `timeout`, 500 `export_failed` |
| `/api/resumes/export-cover-letter?resumeId` | same as above                                                                                                          | 200 PDF  | same                                                                                                        |
| `/api/resumes/export-docx?resumeId`         | site check, budget (`export-docx`), `getActiveResume`, template check, render                                          | 200 DOCX | 403, 429, 404 (refunded)                                                                                    |

A shared server only helper, `src/lib/pdf/export-guard.ts`, holds the site check, the bucket choice, and the refund pairing so the three routes stay short and identical in order.

**Value sourcing**:

| Action         | Value                   | Source                                                                                                             |
| -------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Site check     | Allowed or not          | `Sec-Fetch-Site` request header                                                                                    |
| Budget         | Bucket                  | Format (route) plus `getSession()`: signed in PDF `export`, anonymous PDF `export-anon`, DOCX `export-docx`        |
| Budget, lease  | Caller key              | `callerKey()` in `rate-limit.ts`                                                                                   |
| Refund         | Bucket and key          | The same values used to consume, held in the request                                                               |
| Lease          | Token                   | `crypto.randomUUID()`                                                                                              |
| Lease          | Expiry                  | Now plus `EXPORT_LEASE_MS = 60_000` (equals `maxDuration`)                                                         |
| Render         | Deadline                | `EXPORT_DEADLINE_MS = 45_000`                                                                                      |
| Render         | Cookies for the browser | `renderCookieHeader(headers().get("cookie"))`                                                                      |
| Render         | Page origin             | `env.APP_URL`                                                                                                      |
| Logs           | `anon`                  | `getSession()` has no user                                                                                         |
| Client message | Minutes to wait         | `Retry-After` response header, seconds divided by 60, rounded up, at least 1                                       |
| Client message | Which text              | Response status, else the per format key the caller passes                                                         |
| Client message | Text, plural form       | `getExportMessages()` (raw `Export` catalog and `getLocale()`), passed as a prop; `tooMany` through `formatPlural` |

**Key invariants**:

- No Chromium launches unless the site check, budget, resume lookup and lease all passed.
- At most one live lease per caller key; a release only removes its own lease.
- No render outlives 45 seconds plus the 5 second close bound; no PDF route outlives 60 seconds.
- The headless browser never holds a cookie outside the AC-6 list, and never sends one to another origin.
- Every refusal before the render leaves the caller's budget as it was.

**Security model**: unchanged ownership. Every export renders only the caller's own resume through `getActiveResume` (signed in user's own, or the anon draft of the cookie). Anonymous export stays allowed, with its own lower budget. Render origin is fixed by `env.APP_URL`. No new personal data is stored: the lease holds only the caller key, which for anonymous callers is the IP address for at most about 2 minutes (60 seconds plus the TTL monitor delay).

**Configuration required**: none. No new environment variables.

**Critical test scenarios**:

- Happy path: signed in PDF, cover letter PDF and DOCX exports download as today (existing e2e), verifies **AC-12**
- Cross site: a request with `Sec-Fetch-Site: cross-site` gets 403 and the budget count is unchanged; `none` and a missing header pass (unit and e2e), verifies **AC-1**
- Anonymous budget: the 11th anonymous PDF export in an hour gets 429 while a signed in user is unaffected (unit with the model, e2e on a fresh IP bucket), verifies **AC-2**
- Refund: a 404 export leaves the count where it was (unit), verifies **AC-3**
- Concurrency: two PDF exports started together by one caller, one gets 409; after the first ends a new one works; an expired lease is taken over (unit against MongoDB in memory or the e2e database, plus one e2e), verifies **AC-4**
- Deadline: a render whose page never becomes ready is killed at the deadline and returns 504 (unit with a fake browser and fake timers), verifies **AC-5**
- Cookies: `renderCookieHeader` keeps the session (plain and chunked), anon and locale cookies and drops all others (unit table), verifies **AC-6**
- Browser locks: a hostile fixture page that raises a dialog and tries a WebSocket, a worker and a popup still renders a PDF; the socket and worker cannot be created, nothing reaches the socket server, and the popup is closed (`e2e/render-lockdown.spec.ts` running `e2e/fixtures/render-lockdown.ts`), verifies **AC-7**
- Messages: the hook shows the right message for 409, 429 (minutes from `Retry-After`), 504 and 500, in the locale's plural form (component test), and `formatPlural` matches next-intl for every catalog (unit test), verifies **AC-9**

## Build plan

Tracer Bullet: each slice runs end to end (route, client, messages, tests) and leaves export working.

1. **Thin thread: the guard on all three routes**: `export-guard.ts` with the `Sec-Fetch-Site` check and the bucket choice, the `export-anon` and `export-docx` buckets, refund on 404 and on the unsupported template, the `export_refused` event, the `Export` namespace in en/es/fr/ro, `downloadFile` carrying status and `Retry-After`, `getExportMessages` and `formatPlural`, the hook mapping, cover letter and builder shells passing the messages and the new kinds, unit and e2e tests, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-8**, **AC-9**
2. **One export at a time**: `ExportLease` model with its TTL index, `export-lease.ts`, the lease in both PDF routes with refund on 409 and fail closed on other errors, `syncIndexes` and `deleteMany` in `e2e/global-setup.ts`, the serial block for the builder PDF tests, `scripts/db/resume-indexes.ts` changed to loop over a list of `{ collection, model }` (`resumes` with `ResumeModel`, `exportleases` with `ExportLeaseModel`) so the report and `--apply` cover `expires_ttl` with its `expireAfterSeconds: 0` (the `ratelimits` index stays out of scope), tests, satisfies **AC-3**, **AC-4**, **AC-12**
3. **Bounded render**: the 45 second deadline with process kill, the bounded close, 504 and 500 responses with `export_failed`, `maxDuration = 60` on both PDF routes, fake timer tests, satisfies **AC-5**, **AC-8**
4. **What the browser gets and may do**: `renderCookieHeader` and its table test, the AC-7 locks (the init script for sockets, workers, WebRTC and service worker registration), `export_request_blocked` replacing the `console.warn`, the print page `robots` metadata, the e2e fixture check, satisfies **AC-6**, **AC-7**, **AC-10**
   4b. **More locks from the cross check** (added and built 2026-12-16): add `WebSocketStream`, `RTCPeerConnection`, `webkitRTCPeerConnection` and `navigator.serviceWorker` to the init script in `render-pdf.ts`; extend `e2e/fixtures/render-lockdown.ts` so the hostile page also tries `new RTCPeerConnection()` and `navigator.serviceWorker.register(...)` and reports both as blocked; extend the stubbed lock test in `render-pdf.test.ts`, satisfies **AC-7**
5. **DOCX record**: the escaping and timing tests in `render-docx.test.ts`, satisfies **AC-11**
6. **Close out** (built 2026-12-16; the photo export ran on production, see the scope note; the `AGENTS.md` notes are left for `/sync`): full suites, `pnpm baseline:compare`, confirm Fluid Compute is on for the Vercel project (Hobby plan), owner runs `pnpm db:resume-indexes --apply` on `jovra_preprod`, a preview export with a photo, update `src/lib/pdf/AGENTS.md` notes through `/sync`, satisfies **AC-12**

## Consequences

**Positive**:

- One caller can hold at most one Chromium at a time, for at most about 50 seconds.
- Another site can no longer spend a user's export budget or set their export stamp.
- The headless browser carries three known cookies instead of everything, and can no longer open tabs, sockets, downloads or dialogs.
- Export failures are logged with a reason, and users get messages in their own language.

**Negative / tradeoffs**:

- A user who clicks PDF twice quickly, or exports a resume and its cover letter at the same moment, gets "an export is already running" for the second.
- Anonymous visitors behind one shared IP (an office, a school) share 10 PDF exports per hour.
- A failed or timed out render still uses one export from the budget.
- `Sec-Fetch-Site` missing passes, so a non browser script is not stopped by AC-1 (it has no victim cookies to ride, and the budget still applies).
- One more collection and one more index to apply by hand (`autoIndex` is off).
- Each export makes two or three extra small MongoDB writes (lease take and release, and sometimes a refund).
- The PDF tests in `e2e/builder.spec.ts` now run one after another, so that file runs a little slower.
- Without a forwarded address (local runs), all anonymous callers share one key, one budget and one lease.
- A real export that takes longer than 45 seconds (a very slow Chromium cold start) now fails with "timed out" instead of finishing late.

**Neutral**:

- Section 8 still owns H-5 (cross site POST to JSON routes) and H-8 (trusting the leftmost `x-forwarded-for`, which also keys the anonymous budget and lease here).

## Migration plan

**Strategy**: feature in place, no data migration.
**Phases**:

1. Merge slices 1 to 5 (one PR or several). The lease works without its TTL index.
2. Owner runs `pnpm db:resume-indexes` (dry run), then `--apply` on `jovra_preprod`, to add `expires_ttl` on `exportleases`.

**Rollback**: revert the slice's commit. The `exportleases` collection can be dropped at any time; nothing else reads it.
**Risks**: Chromium cold start on Vercel near 45 seconds would turn slow exports into 504s; the baseline compare and the preview export in slice 6 check this before merge.

## Follow-up

- [ ] Section 8: H-8 changes how the anonymous key is read; the export budget and lease follow it with no change here.
- [ ] Section 8: H-5 decides whether JSON routes get the same `Sec-Fetch-Site` helper; reuse `export-guard.ts` if so.
- [ ] Section 9: export latency against the baseline, now that there is a hard 45 second ceiling.
- [ ] If "already running" shows up in logs from real users often, consider letting the resume and cover letter PDF hold separate leases.

## Rationale

Reasoning, findings and options: see [rationale.md](rationale.md).
