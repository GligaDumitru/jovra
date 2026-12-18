# 0009. Speed up the server and data paths

**Date**: 2026-12-18
**Status**: In Progress

## Summary

Section 9 of the audit makes the server faster without changing what users see. First it adds server timings (page load time on the server, export time, autosave time) to `pnpm baseline`, because the section 1 baseline has no server numbers to beat. Then it fixes what the code scan found: PDF export starts a fresh Chromium every time, the proxy runs an extra user lookup on every request, autosave makes two database trips where one will do, the dashboard list has no matching index, and the public share page reads and cleans the whole resume on every visit. Each fix is its own slice, measured before and after.

## Requirements

**User stories**:

- As someone exporting a PDF, I want the download to start sooner, so exporting feels quick.
- As a signed in user, I want the builder and dashboard to open faster, so I wait less for my resume.
- As the engineer, I want server timings in the baseline, so every speed claim in this and later sections is measured, not felt.

**Acceptance criteria**:

- **AC-1**: `pnpm baseline` writes a `server` block into `docs/audit/baseline.json` (and a table in `baseline.md`) with the median and p90 (the time 90% of runs beat) of 15 runs after 3 discarded warm up runs, for: time to the last byte of the streamed HTML of `/dashboard`, `/builder/[resumeId]` and `/r/[shareId]` (not the first byte: with streaming the first byte is only the static shell, which these fixes do not touch), signed in as the seeded visual user where the page needs it; full PDF export and full DOCX export (request sent to last byte received); and one autosave round trip (one section save, proxy time included). It runs against the local production build and the `jovra_e2e` database only, under the same database name guard as spec 0001 AC-4.
- **AC-2**: `pnpm baseline:compare` prints one row per server timing with baseline, current, delta and verdict. A median more than 15% above baseline is `warn`; server timings never produce `fail`. A new baseline with the server block is recorded and committed from `main` before any fix in this section merges.
- **AC-3**: The proxy (`src/proxy.ts`) makes no Mongo call. It keeps the Auth.js `auth()` wrapper (so the session cookie keeps rolling on every navigation, as today), built from a light config whose `jwt` callback makes no database call: it deletes `token.unavailable`, still ends a token whose `authAt` is past the 90 day cap (no database needed), and otherwise returns the token unchanged. The full and light configs share one base, `src/auth.config.ts` (cookie settings, secret, session strategy and `maxAge`, `trustHost`, the `session` callback), and a parity test proves a cookie minted by the full config is read as the same user by the light one. The proxy matcher is unchanged. The `/dashboard` and `/account` redirect for signed out visitors and the anon cookie set on `/builder` behave exactly as today. A deleted user or a session older than `sessionsValidFrom` still passes the proxy but gets `null` from `getSession` / `requireUser` (which keep the full database check, spec 0002, H-7), so `/dashboard` and `/account` redirect them to `/login` and every action refuses them.
- **AC-4**: While a signed in user still carries the anon draft cookie, a builder load (`/builder` through `resolveDefaultResumeId`, and `/builder/[resumeId]` through `getActiveResume`) runs the claim as today. Both callers report whether the claim finished without an error (a draft was claimed, or there was none). When it did, the builder renders a small client component that calls the server action `clearAnonDraftCookie()` (in `src/app/actions/resume.ts`) once after mount; the action reads the session (one user lookup, once per user) and deletes the cookie. It does nothing for a signed out caller, whose draft still needs the cookie. A claim that throws keeps the cookie, so the next load tries again. After the cookie is gone, a builder load runs no claim write.
- **AC-5**: A signed in section autosave stays unconditional, exactly as today: a stale save still lands, and `conflict` only warns the client (the current advisory behavior, `service.ts` around 311). It becomes one Mongo round trip: `findOneAndUpdate` with `$set: { ...input, updatedAt: now }` (`now` taken on the server), `timestamps: false` on that call, `new: false` and a projection of `updatedAt`. The returned old `updatedAt` is compared with `expectedUpdatedAt` to set `conflict`; no `expectedUpdatedAt` means `conflict: false`. The action returns `{ updatedAt: now, conflict }` (its callers read only these). A missing resume returns `null` as today. The anon save path keeps its current upsert flow and only gains the `updatedAt` projection.
- **AC-6**: `listUserResumes` excludes the fields the dashboard cards never read (`coverLetter`, `shareId`, `sharingEnabled`, `shareExpiresAt`, `anonId`, `archivedAt`) and keeps the per read cleaning (spec 0004) on everything it does fetch. `listArchivedResumes` projects to the fields its caller reads. The index `{ userId: 1, archivedAt: 1, updatedAt: -1 }` (named `user_active_updated`) is declared on the schema, listed and built by `pnpm db:resume-indexes` (`--apply`), and built by the e2e global setup for `jovra_e2e`. On `jovra_e2e`, `explain` of the dashboard query shows an index scan on that index and no in memory sort stage. Dashboard screenshots are unchanged.
- **AC-7**: `/r/[shareId]` first runs an uncached gate query with today's exact filter (`shareId`, `sharingEnabled: true`, `archivedAt: null`, not expired) projected to `_id` and `updatedAt`. Only when it matches does the page read the full resume through a `'use cache'` function with `cacheLife('hours')`, whose arguments are the resume id as a string and `updatedAt` as an ISO string; it reads by `_id`, runs the per read cleaning and the private field strip, and returns plain JSON (no ObjectId, Dates as ISO strings). The page, `generateMetadata` and `opengraph-image.tsx` all go through this one loader (gate plus cached read, wrapped in React `cache()` per request), and the gate runs inside the page's existing Suspense boundary. The stored HTML log in `cleanOnRead` fires only on a cache miss (accepted). Turning sharing off, archiving, or passing the expiry 404s the link on the very next request on every instance. An edit shows on the next load. On a cache hit no full resume read and no cleaning run. Hidden date of birth, marital status and photo are still never sent (spec 0003 AC-1).
- **AC-8**: PDF export reuses one Chromium per server instance, kept on a `global` holder. Launch is single flight: concurrent renders await one shared launch promise, so two slots never launch two browsers. Each export opens a fresh isolated browser context (its own cookies and storage, `downloadBehavior` deny set on the context) and closes it when done; the popup closer listens on that context's `targetcreated`, never on the browser, so it cannot close another export's pages. The browser is relaunched when it has disconnected or crashed; after 50 renders it is marked retiring, takes no new render, and closes once its running renders finish; it closes after 5 minutes with no render (the idle timer is reset on each render and `unref()`ed). The 2 render slots, the per caller lease and the 45 s deadline are unchanged; at the deadline the context is closed, and the whole browser is killed only when that close takes longer than the 5 s close bound. A render that loses its browser to that kill fails as `export_failed` (charge kept, as for any failed render). Two exports by two different users back to back never see each other's cookies. Slice 2 is checked with a PDF export (with a photo) on a preview deploy before merge, since `@sparticuz/chromium` only runs on Vercel.
- **AC-9**: The print page load waits for `load`, then `document.fonts.ready`, then the existing `data-fit-ready` marker, then every `img` inside the sheet reporting `complete` (inside the existing 10 s selector bound), instead of `networkidle0`. All 16 template screenshots stay unchanged, and an export of a resume with a photo shows the photo.
- **AC-10**: The Mongoose connection sets `maxPoolSize: 10`, `maxIdleTimeMS: 60000` and `bufferCommands: false`, and keeps `serverSelectionTimeoutMS: 5000`. A guard test fails when a service or action runs a model query without awaiting `connectToDatabase()` first. With Mongo unreachable, `getSession` still takes the `session_check_unavailable` path (spec 0002) and does not hang, and the proxy (which no longer touches Mongo) still answers.
- **AC-11**: The PDF export lookup (resume and cover letter) is `getExportTarget`, which reuses `findActiveResume` (the same helper `getActiveResume` uses, so the caller filter is never copied) with a projection to `_id`, `layoutSettings.pageFormat`, `layoutSettings.marginTopBottom` and `personalDetails.fullName` instead of the whole document. The caller filter stays as today: a signed in user gets their own resume that is not archived (after the anon draft claim), a signed out visitor gets the draft their anon cookie names. `_id` confirms the resume exists for this caller and stamps the export; the two layout fields set the page size and top and bottom margin on the resume route only (the cover letter route keeps A4 and its fixed margin, and reads them from the shared projection without using them); the name sets the file name (each route keeps its current fallback name when it is empty). The lookup carries no stored HTML, so it skips the per read cleaning; the print page does the full, cleaned read. DOCX renders from the resume data in process, so its lookup keeps the full read.
- **AC-12**: Close out on `main`: the `/dashboard` and `/builder/[resumeId]` last byte medians are below their baseline; every other server timing is within 15%; the section 1 compare rules (coverage, advisories, bundle) pass and Lighthouse shows no new warn; the unit, e2e and visual suites pass; one production PDF export with a photo works. The PDF goal is a median at least 30% below the AC-2 baseline, judged by a human like every server timing (local Chromium launches are cheap, so most of the gain shows only on Vercel); a production before and after of the PDF route's function duration, read from Vercel, is recorded alongside.

## Decision

**Chosen option**: Option 1: Measure first, then targeted fixes in place, one slice each

Add server timings to the baseline, then fix each measured hot path where it lives (PDF browser reuse and wait, proxy session check, autosave write, dashboard index and projection, share page cache, pool settings), with no new infrastructure.

## Feature design

**Data model sketch**:

No new collection or field. One new index on `resumes`:

| Index                 | Keys                                          | Serves                            | Built by                                                                    |
| --------------------- | --------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------- |
| `user_active_updated` | `{ userId: 1, archivedAt: 1, updatedAt: -1 }` | `listUserResumes` filter and sort | schema declaration plus `pnpm db:resume-indexes --apply` (autoIndex is off) |

`userId_1` stays: other lookups by owner use it, and dropping an index is outside a speed pass.

**State transitions** (warm Chromium per instance):

`none` → `launching` (first render, or relaunch) → `ready` → `ready` (each render opens and closes a context, render count + 1) → `closed` (50 renders reached, 5 minutes idle, disconnected, or killed by a hung deadline close) → `launching` on the next render. A launch that fails leaves the state `none` and fails that export as today.

**API surface**:

| Surface                                  | Kind                                                                       | Change                                                                                           | Inputs                                         | Outputs                                                  | Auth                            | Errors                                    |
| ---------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------- | -------------------------------------------------------- | ------------------------------- | ----------------------------------------- |
| `src/proxy.ts`                           | proxy                                                                      | `auth()` built from a light config (no database in `jwt`), cookie keeps rolling                  | request cookies                                | redirect or next, anon cookie set, rolled session cookie | none (optimistic)               | none new                                  |
| `clearAnonDraftCookie()`                 | new server action in `src/app/actions/resume.ts` (or the anon cookie area) | deletes the anon draft cookie                                                                    | none                                           | `void`                                                   | signed in only; no op otherwise | none                                      |
| `saveResumeSection` (service)            | existing                                                                   | one unconditional write returning the old `updatedAt`                                            | section, value, `expectedUpdatedAt` (optional) | `{ updatedAt, conflict }`                                | unchanged                       | `null` when missing, as today             |
| `listUserResumes`, `listArchivedResumes` | existing reads                                                             | projection                                                                                       | session                                        | resumes                                                  | unchanged                       | unchanged                                 |
| `getSharedResume`                        | existing read, split                                                       | gate query plus cached full read; used by the page, `generateMetadata` and `opengraph-image.tsx` | `shareId`                                      | cleaned, stripped resume as plain JSON, or null          | public                          | 404 as today                              |
| `renderPdf`                              | existing                                                                   | warm browser, context per render, new wait                                                       | url, cookies                                   | PDF bytes                                                | unchanged                       | same `timeout` / `export_failed` / `busy` |
| `scripts/baseline`                       | existing tool                                                              | new `server` block and compare rows                                                              | none                                           | `baseline.json`, `baseline.md`                           | e2e database only               | stops on a non e2e database               |

**Value sourcing**:

| Action                         | Value produced or displayed            | Source                                                                                                                                                                                                                        |
| ------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline server block          | last byte time per page                | measured by the baseline script with `fetch`, reading the streamed body to the end, against the local production build; session cookie from the seeded visual user's sign in (the Lighthouse step already signs in this user) |
| Baseline server block          | autosave round trip                    | measured in Playwright as the time from the save request to its response on the builder page, 15 saves, proxy time included                                                                                                   |
| Baseline server block          | export times                           | `fetch` of the PDF and DOCX export routes to the last byte, signed in as the visual user                                                                                                                                      |
| Baseline server block          | `resumeId`, `shareId` used in the URLs | the fixed seeded resumes from spec 0001                                                                                                                                                                                       |
| Proxy                          | signed in or not                       | the decoded JWT in the session cookie                                                                                                                                                                                         |
| `clearAnonDraftCookie` trigger | whether the claim succeeded            | `claimAnonDraftIfPresent` returning without throwing in the builder load                                                                                                                                                      |
| Autosave                       | `conflict`                             | old `updatedAt` returned by the write (`new: false`) compared with `expectedUpdatedAt`                                                                                                                                        |
| Autosave                       | new `updatedAt`                        | `now`, taken on the server and written in the `$set`                                                                                                                                                                          |
| Proxy                          | session expired by the 90 day cap      | `token.authAt` in the cookie                                                                                                                                                                                                  |
| `clearAnonDraftCookie`         | signed in or not                       | `getSession` (one user lookup)                                                                                                                                                                                                |
| Share page                     | cache key                              | resume `_id` and `updatedAt` from the gate query                                                                                                                                                                              |
| Share page                     | expiry                                 | `shareExpiresAt` compared with the current time inside the uncached gate query, never inside the cache                                                                                                                        |
| Warm Chromium                  | render count, last used time           | counters on the `global` browser holder                                                                                                                                                                                       |
| PDF export lookup              | page size, top and bottom margin       | `layoutSettings.pageFormat` and `layoutSettings.marginTopBottom` from the projected lookup, resume route only; the cover letter keeps A4 and 56 px (AC-11)                                                                    |
| PDF export lookup              | download file name                     | `personalDetails.fullName` from the projected lookup (AC-11)                                                                                                                                                                  |
| Close out                      | PDF goal                               | 30% below the AC-2 server baseline median, decided by the owner, judged by a human; production before and after from the PDF route's Vercel function duration                                                                 |

**Key invariants**:

- Every write that changes what a shared page shows (content, settings, photo, personal detail visibility) bumps `updatedAt`, through Mongoose timestamps on `Resume` or, for a write with `timestamps: false` (the autosave), by setting `updatedAt` itself. A guard test scans resume writes (`updateOne`, `updateMany`, `findOneAndUpdate`, `bulkWrite`, raw `collection` calls) and fails on one that turns timestamps off without setting `updatedAt`, or that goes through the raw collection, because the share cache key depends on it.
- The share gate is never cached. Sharing, archive and expiry are always checked live.
- A cached share value holds only plain data (string ids, ISO strings or Dates, no Mongoose ObjectId), already cleaned and already stripped of hidden private fields.
- Contexts never share cookies; cookies still reach Chromium only through `renderCookieHeader` and only for same origin requests.
- Nothing queries Mongo before `connectToDatabase()` resolves (needed once `bufferCommands` is off); a guard test enforces it.
- One Chromium per instance at most; launch is single flight; each export lives in its own context and its listeners are on that context.
- The light proxy config never replaces the real check. Every read and write still goes through `getSession` / `requireUser`.

**Security model**:

No access rule changes. The proxy stays an optimistic redirect; the authoritative check stays in `requireUser`, the actions and the routes. A revoked or deleted user's cookie still decodes, so the proxy keeps rolling it, but `getSession` returns `null` on every page and action: `/dashboard` and `/account` redirect to `/login`, and actions refuse. The 90 day sign in cap still clears the cookie in the proxy. Warm Chromium keeps the request allowlist, the lockdown init script, download denial and the popup blocker on every page in every context. The share page keeps its public, unlisted behavior and its private field strip.

**Configuration required**: none. No new environment variable.

**Critical test scenarios**:

- Happy path: back to back PDF exports reuse one browser (launch count stays 1) and each produces the same PDF bytes layout as before, verifies **AC-8**, **AC-9**
- Isolation: user A exports, then user B exports on the same instance; B's render sees only B's cookies, verifies **AC-8**
- Failure: a render that hangs past the deadline closes its context; when the close hangs, the browser is killed and the next export relaunches it, verifies **AC-8**
- Share: unsharing a resume whose page is cached 404s on the next request; editing it shows the edit on the next load, verifies **AC-7**
- Autosave conflict: a save with an old `expectedUpdatedAt` still lands, returns `conflict: true` and the new `updatedAt`, in one Mongo round trip; the next save with that `updatedAt` returns `conflict: false`, verifies **AC-5**
- Auth: the proxy runs no Mongo query (spy on the model or the driver); a cookie from the full config is read as the same user by the light one; a deleted or revoked user's request to `/dashboard` redirects to `/login` and their action is refused; a token past the 90 day cap is cleared by the proxy, verifies **AC-3**
- Claim: a claim that throws keeps the cookie; a successful one leads to the cookie being cleared and no claim write on the next load, verifies **AC-4**
- Outage: with Mongo unreachable and buffering off, `getSession` logs `session_check_unavailable` and the page answers within the selection timeout; the proxy answers without touching Mongo, verifies **AC-10**
- Popup isolation: two concurrent exports on one browser; a popup opened in one context is closed without touching the other export's page, verifies **AC-8**
- Photo: an export whose photo loads after hydration still shows the photo, verifies **AC-9**
- Index: `explain` on `jovra_e2e` shows `user_active_updated` and no `SORT` stage, verifies **AC-6**

## Build plan

Tracer Bullet: each slice is its own pull request that runs measure, fix, measure again, so every claim has a before and after. The first slice is the measuring thread every later slice uses; the PDF slice comes next because it is the owner's main pain and the largest expected win.

1. Server timings: add the `server` block to `scripts/baseline` (collect, compare rows with the 15% warn rule, report table), then record and commit the new baseline from `main`, satisfies **AC-1**, **AC-2**
2. PDF thread: warm Chromium holder on `global` (single flight launch, retire after 50 with drain, idle close), context per render with its own download setting and popup listener, deadline closes the context first and `withRenderDeadline` reworked around a shared browser; replace `networkidle0` with `load` + `document.fonts.ready` + `data-fit-ready` + sheet images complete; PDF lookups projected to `_id`, page format, margin and full name; note the lifecycle for `src/lib/pdf/AGENTS.md`; run `baseline:compare`, the visual suite and a photo export on the preview deploy, satisfies **AC-8**, **AC-9**, **AC-11**
3. Request path: `src/auth.config.ts` shared base, light `jwt` for the proxy, parity and revoked user tests; Mongoose pool settings, the connect before query guard test, outage tests for `getSession` and the proxy, satisfies **AC-3**, **AC-10**
4. Builder writes: one round trip autosave (`new: false`, server set `updatedAt`, `timestamps: false`), the `updatedAt` guard test; claim callers report success, `clearAnonDraftCookie()` and the client component on both builder routes, satisfies **AC-4**, **AC-5**, **AC-7**
5. Dashboard: exclusion projection on `listUserResumes`, tight projection on `listArchivedResumes`, `user_active_updated` on the schema and in `scripts/db/resume-indexes.ts`; the owner runs `pnpm db:resume-indexes --apply` on `jovra_preprod` before merge; `explain` check on `jovra_e2e`, satisfies **AC-6**
6. Share page: uncached gate plus `'use cache'` full read keyed by id and `updatedAt`, plain JSON result, one loader for page, metadata and the social image; e2e for unshare, archive, expiry and edit on a cached page, satisfies **AC-7**
7. Close out: full unit, e2e and visual suites, `pnpm baseline:compare` against the AC-2 baseline, one production PDF export with a photo, results written into the scope, satisfies **AC-12**

## Migration plan

**Strategy**: no data migration; each slice ships and reverts on its own.
**Phases**:

1. Slice 5 needs the new index on the production database before its code merges: the owner runs `pnpm db:resume-indexes --apply` against `jovra_preprod` (the database production uses). Without it the query still works, only slower, so the order is a speed matter, not a correctness one.
2. Every other slice is code only.
   **Rollback**: revert the slice's pull request. The index can stay; it costs only a little write time.
   **Risks**: building the index on a live collection takes a short time; at the current size (dozens of resumes) it is instant.

## Consequences

**Positive**:

- PDF export skips the Chromium cold start (often seconds on Vercel) on every export after the first per instance, and drops the fixed 500 ms network idle wait.
- One less Mongo round trip on every page load and server action (the proxy), and one less on every autosave.
- The dashboard query uses an index for both filter and sort, which keeps it fast as users collect resumes.
- The share page skips the full read and the HTML cleaning on a cache hit.
- Later sections get server numbers to compare against.

**Negative / tradeoffs**:

- A warm Chromium holds memory (on the order of a few hundred MB) on each instance that has exported recently, up to the 5 minute idle close.
- Killing a hung browser now also fails the other render that shares it, if one is running at that moment. Rare (it needs a hang plus a concurrent export on the same instance).
- Two Auth.js configs (full and light) must stay in step; the shared `src/auth.config.ts` and the parity test hold them together.
- A revoked or deleted user's cookie keeps rolling in the proxy instead of being cleared there; it grants nothing, because every page and action checks the database, but it lingers until the 90 day cap.
- The autosave call turns Mongoose timestamps off and sets `updatedAt` itself, an exception the guard test has to know about.
- `bufferCommands: false` turns a missing `connectToDatabase()` into an immediate error instead of a silent wait; the guard test catches it, but it is a new failure mode to know.
- The default `'use cache'` store is per instance memory, so the share cache hit rate depends on instance reuse; the gate query still runs on every visit.
- The anon cookie clearing adds one server action call, once per user who had a draft.

**Neutral**:

- `src/lib/pdf/AGENTS.md` and `src/lib/auth/AGENTS.md` need a line each (warm browser lifecycle; the light proxy config). `/sync` owns that.
- The server timing rows warn only, like Lighthouse; a human judges them.

## Follow-up

- [ ] Section 10: dashboard cards render full resume thumbnails from every section, which is why the list cannot be projected tighter; a lighter card would change the UI and belongs in section 10 or 12.
- [ ] `scripts/db/resume-indexes.ts` reports only `resumes` and `exportleases`; the `deleteddresumeentries` and `ratelimits` indexes are not listed. Worth adding in section 11.
- [ ] `recordDeletedEntry` makes four round trips per deletion; deletion is rare, so it is left as is here.
- [ ] If the share cache hit rate turns out low on Vercel, consider `'use cache: remote'` later; not needed now.

## Rationale

Reasoning, options and the scan evidence: see [rationale.md](rationale.md).
