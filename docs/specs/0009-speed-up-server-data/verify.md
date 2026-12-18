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

## Acceptance criteria coverage

- AC-1: slice 1 commands and value sourcing steps
- AC-2: slice 1 compare steps and the recorded baseline
- AC-3 to AC-12: steps added as their slices land
