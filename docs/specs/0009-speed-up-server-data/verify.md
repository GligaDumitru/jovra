# Verify: Performance, server and data · spec 0009 · updated 2026-12-18

_Steps derived from spec 0009 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Slice 1: server timings

### Commands

- [ ] `pnpm baseline` (port 3100 free, `jovra_e2e` database) → `docs/audit/baseline.json` has `schemaVersion: 2` and a `server` block with `medianMs` and `p90Ms` for `/dashboard`, `/builder/[resumeId]`, `/r/[shareId]`, `PDF export`, `DOCX export` and `autosave` → AC-1
- [ ] Same run → `docs/audit/baseline.md` ends with a "Server timings" table holding the same six rows → AC-1
- [ ] Same run → the console prints 15 measured runs per timing after 3 warm ups (one line per timing with median and p90) → AC-1
- [ ] After the run, open `/builder/65a000000000000000000001` as the visual user → Full name still reads "Alex Morgan" (the autosave timing restores it) → AC-1
- [ ] Set `E2E_MONGODB_URI` to a database not named `jovra_e2e` and run `pnpm baseline` → it stops before measuring, with the database name refusal → AC-1
- [ ] `pnpm baseline:compare` → one `server <timing> median` row per timing with baseline, current, delta (ms and %) and verdict → AC-2
- [ ] Edit a server median in `baseline.json` to well below the current one and run compare → that row is `warn`, the run still exits 0 (server rows never `fail`) → AC-2
- [ ] Record the new baseline from a pushed commit on `main` with a green CI run, and commit it before any later slice merges → AC-2

### Value sourcing

- [ ] Page timings come from `fetch` with the visual user's session cookie, read to the last byte, no redirect followed (a lost session fails the run instead of timing `/login`) → AC-1
- [ ] Export timings hit `/api/resumes/export` and `/api/resumes/export-docx` with the minimal visual resume id and need a 200 → AC-1
- [ ] Autosave timing runs from the Server Action request leaving the builder to its response finishing (the 800 ms debounce is not counted) → AC-1

## Slice 2: PDF thread

### UI / manual

- [x] On the PR preview deploy, sign in, open a resume with a photo and export the PDF → the download starts, the PDF shows the photo → AC-8, AC-9 (owner, PR #222 preview, 2026-12-18)
- [x] On the same preview, export the PDF again right away → it is faster than the first (warm browser); in Vercel logs the second call shows no Chromium launch → AC-8 (owner: first about 12 s, second 3 to 4 s)
- [ ] On the preview, export the cover letter PDF → it downloads and reads correctly → AC-8, AC-11
- [ ] Locally, export as user A, then sign in as user B in another browser and export → B's PDF shows B's resume, never A's → AC-8
- [ ] Export a resume set to US Letter with a custom top and bottom margin → the PDF is Letter size with that margin, and the file is named after the full name → AC-11

### Commands

- [x] `pnpm test:visual` → all 16 template screenshots unchanged → AC-9 (25 of 25, 2026-12-18)
- [ ] `pnpm exec playwright test e2e/export-guard.spec.ts e2e/render-lockdown.spec.ts e2e/photo-ssrf.spec.ts --workers=1` → all pass (busy 503, lease 409, popups and sockets still blocked with the shared browser) → AC-8
- [ ] `pnpm exec vitest run src/lib/pdf` → warm browser tests pass: one launch for back to back and concurrent renders, retire after 50 with drain, 5 minute idle close, relaunch after disconnect or kill → AC-8
- [ ] `pnpm baseline:compare` (after the slice 1 baseline is committed) → the `PDF export` median row, compared with the baseline → AC-8, AC-12

### Value sourcing

- [ ] Render count and last use live on `globalThis.__jovraWarmBrowser`; with a page route and a route handler in one instance, still one browser → AC-8
- [ ] The PDF route's page format, margin and file name come from the projected lookup (`getExportTarget`), not a full read; a resume with no name downloads as `resume.pdf` → AC-11

## Acceptance criteria coverage

- AC-1: slice 1 commands and value sourcing steps
- AC-2: slice 1 compare steps and the recorded baseline
- AC-8, AC-9, AC-11: slice 2 steps
- AC-3 to AC-7, AC-10, AC-12: steps added as their slices land
