# Verify: Performance, server and data · spec 0009 · updated 2026-12-18

_Steps derived from spec 0009 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Where this stands (2026-12-20)

Every step below is ticked, and section 9 is closed. The baseline was recorded on home wifi from `main` and merged in PR #224; `/check verify` passed on 2026-12-19; the gap tests landed in PR #226.

AC-12 close out (2026-12-20, `main` at `c542690`, home wifi): `pnpm baseline:compare` gave 0 fail, 0 warn, 25 pass (coverage, advisories, bundle and Lighthouse all pass). Server medians, before (wifi trial) → after (this run): dashboard 157 → 122, builder 187 → 151, share 91 → 54, PDF 3000 → 1082 (64% lower, goal 30%), DOCX 270 → 274, autosave 167 → 93 ms. Production PDF export of the owner's resume with a photo, three in a row from the signed in page: 9,554 ms cold, then 2,219 and 2,309 ms warm, each a 113 KB PDF with the photo. The Vercel function duration can't be read on the Hobby plan (metrics need Observability Plus, logs keep one hour), so these production timings stand in for it. Unit, e2e and visual suites passed in CI on PR #226.

## Slice 1: server timings

### Commands

- [x] `pnpm baseline` (port 3100 free, `jovra_e2e` database) → `docs/audit/baseline.json` has `schemaVersion: 2` and a `server` block with `medianMs` and `p90Ms` for `/dashboard`, `/builder/[resumeId]`, `/r/[shareId]`, `PDF export`, `DOCX export` and `autosave` → AC-1 (2026-12-19, recorded from `ba55f8e`, merged in PR #224)
- [x] Same run → `docs/audit/baseline.md` ends with a "Server timings" table holding the same six rows → AC-1 (2026-12-19)
- [x] Same run → the console prints 15 measured runs per timing after 3 warm ups (one line per timing with median and p90) → AC-1 (2026-12-19: one median and p90 line per timing; 3 warm ups and 15 runs are the constants in `server-timings.ts`)
- [x] After the run, open `/builder/65a000000000000000000001` as the visual user → Full name still reads "Alex Morgan" (the autosave timing restores it) → AC-1 (2026-12-19: read from `jovra_e2e` after the compare run, `fullName` is "Alex Morgan", `updatedAt` inside that run)
- [x] Set `E2E_MONGODB_URI` to a database not named `jovra_e2e` and run `pnpm baseline` → it stops before measuring, with the database name refusal → AC-1 (2026-12-18, local verify run)
- [x] `pnpm baseline:compare` → one `server <timing> median` row per timing with baseline, current, delta (ms and %) and verdict → AC-2 (2026-12-19: 6 server rows, 0 fail, 0 warn, 25 pass)
- [x] Edit a server median in `baseline.json` to well below the current one and run compare → that row is `warn`, the run still exits 0 (server rows never `fail`) → AC-2 (2026-12-19: the real `compareMeasurements` on the compare run's saved measurements, PDF median edited to 300 ms in memory → `warn`, 0 fail rows)
- [x] Record the new baseline from a pushed commit on `main` with a green CI run, and commit it before any later slice merges → AC-2 (2026-12-19, PR #224; note: it landed after PR #222 merged, by the owner's choice, so the before numbers for AC-12 are the wifi trial medians)

### Value sourcing

- [x] Page timings come from `fetch` with the visual user's session cookie, read to the last byte, no redirect followed (a lost session fails the run instead of timing `/login`) → AC-1 (2026-12-19: `timeFetch` sends the cookie, `redirect: "manual"`, reads the body, throws on anything but 200; the run passed)
- [x] Export timings hit `/api/resumes/export` and `/api/resumes/export-docx` with the minimal visual resume id and need a 200 → AC-1 (2026-12-19: `SERVER_EXPORTS` uses the minimal visual id through `timeFetch`; the run passed)
- [x] Autosave timing runs from the Server Action request leaving the builder to its response finishing (the 800 ms debounce is not counted) → AC-1 (2026-12-19: the clock starts when the `next-action` POST leaves; the run passed)

## Slice 2: PDF thread

### UI / manual

- [x] On the PR preview deploy, sign in, open a resume with a photo and export the PDF → the download starts, the PDF shows the photo → AC-8, AC-9 (owner, PR #222 preview, 2026-12-18)
- [x] On the same preview, export the PDF again right away → it is faster than the first (warm browser); in Vercel logs the second call shows no Chromium launch → AC-8 (owner: first about 12 s, second 3 to 4 s)
- [x] On the preview, export the cover letter PDF → it downloads and reads correctly → AC-8, AC-11 (owner, PR #222 preview, 2026-12-18)
- [x] Locally, export as user A, then sign in as user B in another browser and export → B's PDF shows B's resume, never A's → AC-8 (2026-12-18, local verify run)
- [x] Export a resume set to US Letter with a custom top and bottom margin → the PDF is Letter size with that margin, and the file is named after the full name → AC-11 (2026-12-18, local: 612 x 792 pt, margin 1 → 2 moves text 72 pt, no name → `resume.pdf`)

### Commands

- [x] `pnpm test:visual` → all 16 template screenshots unchanged → AC-9 (25 of 25, 2026-12-18)
- [x] `pnpm exec playwright test e2e/export-guard.spec.ts e2e/render-lockdown.spec.ts e2e/photo-ssrf.spec.ts --workers=1` → all pass (busy 503, lease 409, popups and sockets still blocked with the shared browser) → AC-8 (10 of 10, 2026-12-18)
- [x] `pnpm exec vitest run src/lib/pdf` → warm browser tests pass: one launch for back to back and concurrent renders, retire after 50 with drain, 5 minute idle close, relaunch after disconnect or kill → AC-8 (213 of 213, 2026-12-18)
- [x] `pnpm baseline:compare` (after the slice 1 baseline is committed) → the `PDF export` median row, compared with the baseline → AC-8, AC-12 (2026-12-19: 1115 → 1083 ms, pass; before PR #222 the wifi trial was about 3000 ms)

### Value sourcing

- [x] Render count and last use live on `globalThis.__jovraWarmBrowser`; with a page route and a route handler in one instance, still one browser → AC-8 (2026-12-19, live: four exports across the resume and cover letter route handlers used one Chromium)
- [x] The PDF route's page format, margin and file name come from the projected lookup (`getExportTarget`), not a full read; a resume with no name downloads as `resume.pdf` → AC-11 (2026-12-19: `getExportTarget` selects `_id layoutSettings.pageFormat layoutSettings.marginTopBottom personalDetails.fullName`; no name gave `resume.pdf` on 2026-12-18)

## Slices 5 and 6: dashboard index and projection, share page cache

### UI / manual

- [x] Sign in with a few resumes, open `/dashboard` → every card shows its thumbnail, name, edit and export dates as before → AC-6 (2026-12-18, local verify run)
- [x] Open the Recently deleted list → archived resumes show with their name and dates → AC-6 (2026-12-18, local; the list shows the name only, as it always has on `main`, no dates)
- [x] Share a resume, open the link signed out twice, then turn sharing off in the builder → the next load shows the not found page → AC-7 (2026-12-18, local; the status stays 200 because the page streams, the not found page is the proof)
- [x] Share again, open the link, edit the name in the builder, reload the link → the new name shows → AC-7 (2026-12-18, local verify run)
- [x] Share a resume with a hidden date of birth, marital status and photo, view the page source → none of the three is in it → AC-7 (2026-12-18, local verify run)

### Commands

- [x] `pnpm exec playwright test e2e/dashboard-index.spec.ts` → the dashboard query scans `user_active_updated`, no `SORT` stage → AC-6 (2026-12-18)
- [x] `pnpm exec playwright test e2e/sharing.spec.ts` → unshare, archive and expiry 404 a cached page on the next request; an edit shows on the next load → AC-7 (2026-12-18)
- [x] `pnpm test:visual e2e/visual/pages.visual.spec.ts` → dashboard and shared resume screenshots unchanged → AC-6, AC-7 (9 of 9, 2026-12-18)
- [x] `pnpm db:resume-indexes` on `jovra_preprod` (report only) → lists `--apply would ... create user_active_updated`; then the owner runs it with `--apply` before merge → AC-6 (owner, 2026-12-18: created, done)
- [x] `pnpm baseline:compare` → the `/dashboard` and `/r/[shareId]` last byte rows, compared with the baseline → AC-6, AC-7, AC-12 (2026-12-19: dashboard 121 → 114 ms, share 54 → 51 ms, pass)

### Value sourcing

- [x] Share cache key: open a shared page, change a field the page does not show through a normal save (bumps `updatedAt`) → the next load reads again (one `getSharedResume` stored HTML log at most on a dirty row, only on a miss) → AC-7 (2026-12-19, live `next start`: a raw write that keeps `updatedAt` still served the cached page, a normal save read again; a dirty employment description logged `stored_html_changed` once over four loads and a miss, and the page came out clean)
- [x] Share expiry: a link whose `shareExpiresAt` passes while its page is cached → the next load is not found, because expiry is checked in the uncached gate → AC-7 (2026-12-18, local verify run)

## Acceptance criteria coverage

- AC-1: slice 1 commands and value sourcing steps
- AC-2: slice 1 compare steps and the recorded baseline
- AC-8, AC-9, AC-11: slice 2 steps
- AC-6, AC-7: slices 5 and 6 steps
- AC-3 to AC-5, AC-10, AC-12: steps added as their slices land
