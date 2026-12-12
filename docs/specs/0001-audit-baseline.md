# 0001. Audit baseline and visual safety net

**Date**: 2026-12-11
**Status**: In Progress

## Summary

Before the audit changes any code, this records where the app stands today: test coverage, dependency advisories, how much JavaScript each key page ships, and lab page speed, all written to one committed file by a single `pnpm baseline` command. A matching `pnpm baseline:compare` command measures again and says, metric by metric, whether a later section made things worse. On top of that, screenshot tests (pictures of pages compared pixel by pixel) of all 16 resume templates and the four key pages run in CI on every pull request, so "nothing users see changed" is proven, not hoped. Every later audit section (2 to 13) compares against this.

## Context

Jovra is live, and the audit scope promises that its twelve fix sections change nothing users see while making security, speed, and code quality better. Neither half of that promise can be checked today. Coverage is gated (90 lines / 85 branches) but the current numbers are not recorded anywhere a later section can diff against. `pnpm audit` runs in CI but only as pass or fail at moderate. Next.js 16 removed the per route "First Load JS" numbers from `next build`, so bundle size is invisible unless someone opens the analyzer. Nothing measures page speed in the lab at all.

The existing safety net is good at behavior and blind to looks. 18 Playwright specs drive a real production build against a seeded e2e database (port 3100, `jovra_e2e`), but they assert flows, not pixels. The highest stakes output, the resume itself across 16 templates rendered on a paper white page that Puppeteer turns into a PDF, has no visual check. A refactor in section 11 or 12 that shifts a margin in one template would pass every current test.

Two practical forces shape the answer. Lab performance numbers are noisy and depend on the machine, so they cannot be treated like coverage. Screenshot pixels depend on the operating system's font rendering, so pictures made on a Mac never match pictures made on the Linux CI runner. Whatever is built here is used twelve more times, so it has to be one command, repeatable, and cheap to run.

## Requirements

**User stories**:

- As the engineer running an audit section, I want one command that measures the app the same way every time, so I can prove my section did not make coverage, advisories, bundle size, or page speed worse.
- As the engineer reviewing an audit pull request, I want CI to fail when any key page or resume template looks different, so an accidental visual change cannot merge.
- As the engineer, I want the starting numbers committed in the repo, so every later section compares against the same baseline and not a memory.

**Acceptance criteria**:

- **AC-1**: At the commit the baseline is recorded from, the unit suite (`pnpm test`) and the e2e suite (`pnpm test:e2e`) are green on `main`, and the GitHub Actions run id that proves it is written into the baseline file.
- **AC-2**: `pnpm baseline` writes `docs/audit/baseline.json` (and a generated human table `docs/audit/baseline.md`) containing: run metadata (git SHA, date, Node version, OS, CPU model); coverage percentages for lines, statements, functions, branches; `pnpm audit` advisory counts by severity for production dependencies and for all dependencies; gzipped first load client JS bytes for `/`, `/dashboard`, `/builder/[resumeId]`, `/r/[shareId]`, `/print/resume` plus the sum across all routes; and Lighthouse medians (performance score, LCP, TBT, CLS, FCP, total script transfer bytes) for `/`, `/dashboard`, `/builder/[resumeId]`, `/r/[shareId]`.
- **AC-3**: `pnpm baseline:compare` measures again without touching the committed file and prints one row per metric with baseline, current, delta, and a verdict of `pass`, `warn`, or `fail` using these tolerances: any coverage drop greater than 0.05 points fails; any new production advisory at moderate or higher fails; a route's gzipped JS more than 2% above baseline fails; a Lighthouse performance score more than 5 points below baseline, or LCP more than 15% above baseline, warns (lab noise, a human decides). The full rule set is the **Compare rules** table in Feature design. It exits non zero when any row fails.
- **AC-4**: The baseline, compare, and visual runs only ever use the e2e database; the guard parses the final resolved URI (after `E2E_MONGODB_URI` precedence and the `e2e/mongo-uri.ts` derivation) and, if its database name is not `jovra_e2e`, the script stops before connecting. No secret or connection string is written to any output file or log.
- **AC-5**: Screenshot specs cover the print page of all 16 templates (one fixed seeded resume rendered through each, Desktop Chrome only) and the four key pages `/`, `/dashboard`, `/builder/[resumeId]`, `/r/[shareId]` on both Desktop Chrome and Pixel 7, with the browser clock frozen at a fixed time and any remaining live regions masked. Their reference PNGs are committed.
- **AC-6**: `pnpm test:visual` runs the screenshot specs inside the official Playwright Docker image whose tag matches the installed `@playwright/test` version, on macOS and Linux alike; `pnpm test:visual:update` regenerates the reference PNGs in that same image.
- **AC-7**: A `visual` job in `.github/workflows/ci.yml` (on `ubuntu-22.04`, the same pin as the e2e job) runs `pnpm test:visual` on every pull request and push to `main` through the same Docker path, uploads the Playwright report with the diff images when it fails, and is added as a required status check on `main` so a diff blocks the merge.
- **AC-8**: The existing `chromium` and `mobile` Playwright projects never pick up the screenshot specs, and the existing e2e job stays green and unchanged in behavior.
- **AC-9**: If `.next/diagnostics/route-bundle-stats.json` is missing, is not an array of `{ route, firstLoadChunkPaths }` entries, lacks one of the five key routes by exact `route` value, or lists a chunk file that does not exist on disk, `pnpm baseline` and `pnpm baseline:compare` fail with a message naming the problem; they never record zero or skip the route silently.
- **AC-10**: The screenshot suite is deterministic: three consecutive `pnpm test:visual` runs on an unchanged tree all pass.
- **AC-11**: The baseline is recorded from `main` and committed (`docs/audit/baseline.json`, `docs/audit/baseline.md`, the reference PNGs), and the audit scope's later sections can find it from this spec.

## Options considered

### Option 1: Committed baseline file, a compare script, and Docker screenshot tests in CI

One script measures everything into a committed JSON file; a compare mode measures again and applies fixed tolerances. Visual regressions are caught by Playwright `toHaveScreenshot` specs that run inside the Playwright Docker image locally and in CI, blocking merges. Performance stays out of CI gates.

**Pros**:

- Deterministic metrics (coverage, advisories, bundle bytes) get hard pass or fail; noisy ones (Lighthouse) get a warning a human judges.
- One Docker path means one set of reference PNGs with no font drift between Mac and Linux.
- Reuses the e2e production build, seeded database, and Puppeteer the repo already has.

**Cons**:

- Updating screenshots locally needs Docker running.
- The bundle numbers read an undocumented Next.js build file that a future Next release could change.
- Every Chromium bump (Dependabot raising `@playwright/test`) can change pixels and needs a deliberate screenshot update in that pull request.

### Option 2: The same, plus CI gates on bundle size and Lighthouse (Lighthouse CI)

Add `@lhci/cli` with assertions so CI fails when page speed or bundle size regress.

**Pros**:

- Nothing relies on a human remembering to run compare.
- Lighthouse CI is the purpose built tool, with history if you host its server.

**Cons**:

- Lab numbers on shared CI runners swing well past any useful threshold, so the gate flakes or is set so loose it catches nothing.
- Authenticated pages still need a Puppeteer login script, so LHCI adds a tool without removing work.
- Adds minutes to every pull request, including Dependabot ones.

### Option 3: Measure once by hand and write the numbers into this spec

**Pros**:

- No new code or tooling.

**Cons**:

- Twelve later sections each have to measure the same way by hand, and they will not.
- Proves nothing about visuals.

## Decision

**Chosen option**: Option 1: Committed baseline file, a compare script, and Docker screenshot tests in CI.

Build `pnpm baseline` / `pnpm baseline:compare` writing `docs/audit/baseline.json`, plus Docker based Playwright screenshot specs that block merges in CI; keep performance as a recorded comparison, not a CI gate.

**Implementation skills**: `playwright-best-practices` (`currents-dev/playwright-best-practices-skill`, `.agents/skills/playwright-best-practices/`)

**Decisions made while writing (recommended, with the runner up)**:

- **Bundle source**: for each of the five key routes, matched by exact `route` value (`/`, `/dashboard`, `/builder/[resumeId]`, `/r/[shareId]`, `/print/resume`) in `.next/diagnostics/route-bundle-stats.json`, gzip each file in `firstLoadChunkPaths` separately with Node `zlib` at level 9 and add the results. Per route numbers overlap on shared chunks and are never summed with each other; `totalGzipBytes` is the gzip total of the union of distinct chunk paths across every route in the file. Shape and file existence are checked (AC-9). Runner up: Lighthouse's script transfer bytes, recorded per page as a cross check, but they cover only four pages and include network noise.
- **Where things run**: coverage, audit, bundle, and Lighthouse run on the host (Node 24, Puppeteer's bundled Chrome), because those numbers must match how CI and production build. Only the screenshots run in Docker.
- **Lighthouse settings**: `lighthouse` npm package, driven programmatically against the Chrome that `puppeteer` launches (port taken from `browser.wsEndpoint()`), `onlyCategories: ["performance"]`, default mobile form factor, screen emulation, and simulated throttling (the least noisy mode), `disableStorageReset: true` so the signed in session survives (Lighthouse still clears the HTTP cache between runs). 5 runs per page in one browser session; the run with the median performance score is kept whole and every metric is read from that one report (not a per metric median, so the numbers stay internally consistent). `/print/resume` is measured for bundle size only, never with Lighthouse (Puppeteer is its consumer, not a person). Runner up: devtools throttling, more realistic but far noisier.
- **Authenticated pages**: a dedicated seeded user, `E2E_VISUAL_USER` (`e2e-visual@jovra.test`, same password pattern and bcrypt seeding as the other `E2E_*_USER` entries). Lighthouse signs in by driving the real multi step `/login` wizard in Puppeteer, reusing the steps `e2e/auth.spec.ts` already uses. Screenshots sign in once in a `visual-setup` Playwright project and reuse its saved `storageState` (the login cookies). Runner up: forging a session cookie, which skips the real auth path and couples the scripts to Auth.js internals.
- **Seed data**: that one user owns 16 resumes, one per template id, with fixed ObjectIds (so every URL is stable and nothing id based needs masking), identical content from a committed fixture `e2e/fixtures/visual-resume.ts` (every section filled, no photo), fixed `createdAt`/`updatedAt` of `2026-01-15T09:00:00Z`, `archivedAt: null`, default fonts, colors, and layout, and on the `minimal` one a fixed `shareId` with sharing enabled. The seed fully replaces these documents by `_id` on every run (`replaceOne` with upsert), not a partial upsert, so no stale field survives. Seeding lives in `e2e/global-setup.ts` next to the other users. Runner up: switching template through the builder UI per shot, which is slower and tests the switcher, not the template.
- **Screenshot determinism**: the browser clock is frozen with `page.clock.install({ time: "2026-02-01T12:00:00Z" })` before each navigation, so relative dates ("x days ago") render the same every run; plus `animations: "disabled"`, `caret: "hide"`, `timezoneId: "UTC"`, `locale` cookie `en` (also set for the Lighthouse runs), `scale: "css"` to keep PNGs small. Full page shots for the print page, viewport shots for app pages. Masks only for anything still live after the clock freeze, listed per page in the spec file that takes the shot (found while building; prefer existing roles or text locators over adding `data-testid`). Playwright's default per pixel threshold, zero differing pixels allowed.
- **Playwright projects**: `visual-setup` (signs in, saves `storageState`), `visual-desktop` (Desktop Chrome, `e2e/visual/*.visual.spec.ts`, includes the print shots) and `visual-mobile` (Pixel 7, `e2e/visual/pages.visual.spec.ts` only, so print shots are desktop only). Both depend on `visual-setup`, run with `workers: 1`, and use an explicit `snapshotPathTemplate` of `{testDir}/visual/__screenshots__/{projectName}/{arg}{ext}` so desktop and mobile files never collide. They reuse the existing `webServer` block (which already builds and starts on port 3100).
- **Docker wrapper** (the Docker image tag only affects screenshots, never the numbers): one script, `scripts/visual/run.sh`, used by `pnpm test:visual`, `pnpm test:visual:update`, and CI. It reads the installed `@playwright/test` version and checks that `mcr.microsoft.com/playwright:v<version>-noble` can be pulled, failing with a clear "image for Playwright <version> not published yet" message if not (Dependabot bumps can land before the image). It creates a private Docker network, starts a throwaway `mongo:8` container on it, and runs the Playwright image on the same network with `MONGODB_URI=mongodb://mongo:27017/jovra_e2e`, `CI=true` (so the `webServer` never reuses a stale server on the host), `PLAYWRIGHT_VISUAL_DOCKER=1`, and the same placeholder auth and email values the CI e2e job uses. It mounts the repo, runs as the caller (`--user $(id -u):$(id -g)`) so written PNGs and reports are not owned by root, keeps `node_modules`, `.next`, and the pnpm store in named Docker volumes (so Mac binaries never leak into Linux), runs `corepack enable && pnpm install --frozen-lockfile`, then `pnpm exec playwright test --project=visual-desktop --project=visual-mobile` (with `--update-snapshots` for update). It removes the Mongo container and network on exit. Identical on macOS and Linux, no host networking. Runner up: a CI `container:` job with the image tag read from `package.json`, which works in CI but leaves local runs with a separate, drifting path.
- **Lighthouse noise handling**: a Lighthouse row beyond tolerance triggers one fresh set of 5 runs for that page, which replaces the first set; only if it is still beyond tolerance is it reported as `warn`. Compare also warns at the top when the CPU model, OS, or Node major differs from the baseline's, since lab numbers are only comparable on the same machine and runtime.
- **Baseline server lifecycle**: `pnpm baseline` (and compare) runs `pnpm build` once, then starts `node e2e/run-filtered-server.mjs` on port 3100 with the environment from a new shared `e2e/server-env.ts`, which `playwright.config.ts` also imports so the server settings live in one place. It seeds by importing and calling `e2e/global-setup.ts` directly, waits for the port, measures, and stops the server in a `finally` block. If something already listens on 3100 it stops with a message, rather than measuring an unknown server.

## Rationale

The audit's promise has two halves with different physics. Coverage, advisories, and bundle bytes are deterministic, so they can carry hard tolerances and a non zero exit. Lab page speed is not; putting it behind a CI gate (Option 2) produces either false alarms on every Dependabot pull request or a threshold too loose to matter. Recording it with a warning tier keeps it honest without teaching everyone to ignore red builds.

The visual guard is the part that actually enforces "nothing users see changes", so it is the one thing that blocks merges. The 16 templates on the paper white print page are the product's core output and the place where a CSS refactor would quietly hurt users, which is why every template is covered rather than a sample. Running the screenshots only inside the version matched Playwright image is the only way to get a single, trustworthy set of reference pictures when development happens on macOS and CI on Linux.

Everything else reuses what the repo already runs: the production build on port 3100, the derived `jovra_e2e` database with per spec seeded users, the Puppeteer dependency already shipped for PDF export. The only new dependency is `lighthouse` (dev only). The undocumented `route-bundle-stats.json` is a real risk, accepted because Next 16 removed the documented numbers; the shape check turns a silent break into a loud one.

## Feature design

**Data model sketch** (no application schema change; seed data plus one committed file):

`docs/audit/baseline.json`

| Field                                                             | Type                                                          | Notes                                                                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `schemaVersion`                                                   | number, required                                              | starts at `1`; compare refuses a mismatched version                                                   |
| `meta.sha`, `meta.recordedAt`, `meta.node`, `meta.os`, `meta.cpu` | string, required                                              | from git, the clock, `process.version`, `os.platform()/release()`, `os.cpus()[0].model`               |
| `meta.ciRunId`                                                    | string or null                                                | the green CI run id for `meta.sha` (AC-1); `null` only with a loud warning, see Value sourcing        |
| `coverage.{lines,statements,functions,branches}`                  | number (percent), required                                    |                                                                                                       |
| `audit.prod` / `audit.all`                                        | object `{low, moderate, high, critical}` of numbers, required | `info` is ignored; plus `audit.prod.ids`, the advisory ids, so compare can tell "new" from "existing" |
| `bundle.routes[route]`                                            | number (gzipped bytes), required for the five key routes      | keyed by the exact `route` value from the stats file                                                  |
| `bundle.totalGzipBytes`                                           | number, required                                              | gzip total of the union of distinct chunk paths over all routes                                       |
| `lighthouse[page].{score,lcpMs,tbtMs,cls,fcpMs,scriptBytes}`      | number, required for four pages                               | medians of 5 runs                                                                                     |
| `tolerances`                                                      | object, required                                              | the AC-3 numbers, stored so compare and humans read one source                                        |

Seed: `E2E_VISUAL_USER` (`e2e-visual@jovra.test`, new entry in `e2e/env.ts` with a password like the others), 16 resumes with fixed ObjectIds (a `VISUAL_RESUME_IDS` map from template id to id, exported from `e2e/env.ts`), content from `e2e/fixtures/visual-resume.ts`, fixed dates, fixed `shareId` with sharing enabled on the `minimal` resume, fully replaced on every seed.

**API surface** (scripts and commands, no HTTP endpoints added):

| Command                   | Inputs                                        | Outputs                                                                                                         | Errors                                                                       |
| ------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `pnpm baseline`           | none; reads `.env.local` through `e2e/env.ts` | writes `docs/audit/baseline.json` and `docs/audit/baseline.md`; raw Lighthouse JSON to git ignored `.baseline/` | non zero on any step failing, wrong database (AC-4), bad bundle stats (AC-9) |
| `pnpm baseline:compare`   | committed `baseline.json`                     | table on stdout, `.baseline/compare.json`                                                                       | exit 1 on any `fail` row                                                     |
| `pnpm test:visual`        | Docker running                                | Playwright report in `playwright-report/`                                                                       | exit non zero on any diff                                                    |
| `pnpm test:visual:update` | Docker running                                | rewritten PNGs under `e2e/visual/__screenshots__/`                                                              |                                                                              |

**Value sourcing**:

| Action   | Value                                              | Source                                                                                                                                                                                                                                                                               |
| -------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| baseline | coverage percents                                  | `coverage/coverage-summary.json` `total` (the `json-summary` reporter is already configured) after `pnpm test:coverage`; if the run fails, including the existing coverage threshold gate, the baseline aborts                                                                       |
| baseline | advisory counts and ids                            | `pnpm audit --json --prod` and `pnpm audit --json`; read the `advisories` map (keyed by advisory id, each with `severity`), count `low`/`moderate`/`high`/`critical`, ignore `info`; output that is not valid JSON (for example an unreachable registry) fails the step              |
| baseline | per route gzipped JS                               | `firstLoadChunkPaths` for the exact key `route` in `.next/diagnostics/route-bundle-stats.json`, each file gzipped separately (Node `zlib`, level 9) and summed                                                                                                                       |
| baseline | Lighthouse metrics                                 | from the median score run's report: `lhr.categories.performance.score` (times 100), audits `largest-contentful-paint`, `total-blocking-time`, `cumulative-layout-shift`, `first-contentful-paint`, and `resource-summary` script `transferSize`                                      |
| baseline | concrete URLs for `[resumeId]`, `[shareId]`, print | the fixed ids in `VISUAL_RESUME_IDS` and the fixed `shareId` from `e2e/env.ts`; the print page is `/print/resume?resumeId=<id>` with the visual user signed in                                                                                                                       |
| baseline | server environment                                 | `e2e/server-env.ts` (shared with `playwright.config.ts`)                                                                                                                                                                                                                             |
| baseline | `meta.sha`                                         | `git rev-parse HEAD`, the commit being measured; the commit that adds `baseline.json` is its child, and that is expected                                                                                                                                                             |
| baseline | `meta.ciRunId`                                     | `gh run list --commit <sha> --workflow CI --json databaseId,conclusion`, first `success`. If `gh` is missing or not signed in, the commit is not pushed, or no green run exists, write `null` and print a loud warning; a committed baseline with `ciRunId: null` does not meet AC-1 |
| compare  | tolerances                                         | `baseline.json` `tolerances`                                                                                                                                                                                                                                                         |
| compare  | "new" advisory                                     | an id in current `audit.prod.ids` with severity moderate or higher that is not in the baseline's ids (development only dependencies are recorded, never judged)                                                                                                                      |
| visual   | template list                                      | `TEMPLATE_IDS` from `src/lib/validations/resume.ts` (the spec iterates it, so a 17th template fails until it gets a seed id and a reference)                                                                                                                                         |
| visual   | Docker image tag                                   | `version` in `node_modules/@playwright/test/package.json`                                                                                                                                                                                                                            |
| visual   | frozen time                                        | the constant `2026-02-01T12:00:00Z` in the visual spec helpers                                                                                                                                                                                                                       |

**Compare rules**:

| Case                                                                                 | Verdict                                                         |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| A metric improves (coverage up, bytes down, score up)                                | `pass`, shown with its delta                                    |
| Coverage drops 0.05 points or less                                                   | `pass`                                                          |
| Coverage drops more than 0.05 points                                                 | `fail`                                                          |
| New production advisory, moderate or higher                                          | `fail`; a new `low` one is a `warn`                             |
| Advisory counts for all dependencies change                                          | recorded only, no verdict                                       |
| Route gzipped JS above baseline by up to 2%                                          | `pass`; above 2% is `fail`                                      |
| A key route is missing from the new build's stats                                    | `fail` (AC-9)                                                   |
| `totalGzipBytes` above baseline by more than 2%                                      | `warn` (one route may move code into another on purpose)        |
| Lighthouse score down more than 5, or LCP up more than 15%, after the one re-measure | `warn`                                                          |
| TBT, CLS, FCP, script bytes                                                          | recorded and shown, no verdict                                  |
| `schemaVersion` differs from the committed file                                      | stop before measuring, with a message                           |
| CPU, OS, or Node major differs from `meta`                                           | a warning at the top; all Lighthouse rows are shown as advisory |

**Key invariants**:

- The scripts never connect to a database whose name, parsed from the final resolved URI, is not `jovra_e2e`.
- The visual seed resumes always match the fixture exactly at the start of every run.
- `baseline.json` is only rewritten by `pnpm baseline`; compare never writes it.
- Screenshot references are only ever produced inside the Docker image; the visual projects refuse to run when `PLAYWRIGHT_VISUAL_DOCKER` (set by `scripts/visual/run.sh`) is absent, so a Mac run cannot create mismatched PNGs.
- Resume print shots stay paper white regardless of theme.

**Security model**: Development tooling only; nothing ships to users. The scripts run with the same `.env.local` the e2e suite already uses and must not log it; output files hold numbers, SHAs, and route names only. The seeded user exists only in `jovra_e2e`. The CI `visual` job gets the same placeholder secrets as the e2e job plus `BLOB_READ_WRITE_TOKEN` only if a visual page needs it (none should; omit it).

**Configuration required**: none new. `PLAYWRIGHT_VISUAL_DOCKER` is set internally by the wrapper, not a user setting.

**Critical test scenarios**:

- Happy path: on a clean `main`, `pnpm baseline` writes a file with every field present, and an immediate `pnpm baseline:compare` reports all `pass` (Lighthouse at most `warn`), verifies **AC-2**, **AC-3**.
- Regression: add a large import to the builder page, compare fails on `/builder/[resumeId]` with the delta shown, verifies **AC-3**.
- Wrong database: point the derived URI at another name, the script stops before connecting, verifies **AC-4**.
- Broken bundle stats: delete or corrupt `route-bundle-stats.json`, both commands fail with a named reason, verifies **AC-9**.
- Visual change: alter one template's padding, `pnpm test:visual` fails on exactly that template's shot, verifies **AC-5**, **AC-7**.
- Determinism: three unchanged runs pass, verifies **AC-10**.
- Isolation: `pnpm test:e2e` runs the same spec count as before, verifies **AC-8**.

## Build plan

Tracer Bullet: first one thin thread through every layer (seed, measure, record, compare, screenshot, CI), then thicken.

1. Seed `E2E_VISUAL_USER` with its password, the `VISUAL_RESUME_IDS` map, the `e2e/fixtures/visual-resume.ts` fixture, and the 16 fully replaced resumes plus the fixed `shareId`, in `e2e/env.ts` and `e2e/global-setup.ts`; extract `e2e/server-env.ts` from `playwright.config.ts` with no behavior change, satisfies **AC-5**, **AC-4**, **AC-8**
2. Thin thread, numbers: `scripts/baseline/` with the resolved URI database guard, the server lifecycle (build, port check, start, seed, stop in `finally`), coverage, audit parsing, bundle for `/` only with the shape and file checks, Lighthouse for `/` only (unauthenticated), writing `baseline.json` and `baseline.md`; add `compare` with the Compare rules table and exit codes; add `lighthouse` as a dev dependency, `.baseline/` to `.gitignore`, scripts to `package.json`, satisfies **AC-2**, **AC-3**, **AC-4**, **AC-9**
3. Thin thread, pixels: `scripts/visual/run.sh` (image check, private network, throwaway Mongo, user id, named volumes, corepack); `visual-setup`, `visual-desktop`, `visual-mobile` projects with `snapshotPathTemplate` and `workers: 1`, excluded from `chromium` and `mobile`; one home page shot; the `visual` CI job on `ubuntu-22.04` with report upload on failure; confirm `next/font` files are self hosted at build so the Docker build needs no font fetch at runtime, satisfies **AC-6**, **AC-7**, **AC-8**
4. Thicken bundle to the five key routes and the union total, satisfies **AC-2**, **AC-9**
5. Thicken Lighthouse: Puppeteer login through the wizard as the visual user, the four pages, 5 runs keeping the median score report, one replacing re-measure on a breach, machine and Node mismatch warning, `ciRunId` lookup with its null warning, satisfies **AC-1**, **AC-2**, **AC-3**
6. Thicken screenshots: all `TEMPLATE_IDS` on the print page (desktop only), the four key pages on both devices, frozen clock and the remaining masks, satisfies **AC-5**
7. Prove determinism: three consecutive `pnpm test:visual` runs pass; fix any flaky region with a mask, not a looser threshold, satisfies **AC-10**
8. Record the baseline on `main`: confirm the CI run for the head commit is green, run `pnpm test:visual:update` and `pnpm baseline` (which must find a non null `ciRunId`), commit `docs/audit/baseline.json`, `docs/audit/baseline.md`, and the reference PNGs, then mark the `visual` job as a required check on `main` (a repository setting, done by you), satisfies **AC-1**, **AC-7**, **AC-11**

## Consequences

**Positive**:

- Every later section has an objective "did I make it worse" check in one command.
- Visual regressions in any template or key page block merges automatically.
- The project gets per route bundle numbers back after Next 16 removed them.

**Negative / tradeoffs**:

- CI gets a new job that installs and builds the app a second time inside Docker, with no cache between hosted runs; expect roughly 5 to 8 extra minutes per pull request (it runs in parallel with the other jobs, so wall time grows less).
- Dependabot bumps of `@playwright/test` change Chromium and likely pixels: those pull requests will fail `visual` until someone runs `pnpm test:visual:update` and reviews the diffs.
- Updating screenshots locally needs Docker Desktop.
- Lighthouse numbers are only comparable on the machine that recorded them; a section run on another machine gets a warning and weaker evidence.
- `route-bundle-stats.json` is undocumented; a Next upgrade may break the bundle step (loudly, by design) and need a new source.
- Any intended visual change in later sections now costs a screenshot update in the same pull request.

**Neutral**:

- New dev dependency `lighthouse`; new seeded e2e user; new `docs/audit/` folder.
- No application code, schema, or user facing behavior changes.

## Follow-up

- [ ] `playwright-best-practices` (`.agents/skills/playwright-best-practices/`) is installed but not listed in `AGENTS.md`; its conventions belong in `e2e/AGENTS.md` (area specific), with a pointer only from root.
- [ ] `e2e/AGENTS.md` should gain the visual projects, `pnpm test:visual`, the Docker requirement, and the "update screenshots on Playwright bumps" gotcha once built (`/sync`).
- [ ] Declined skills to record so they are not offered again: `onnokh/lighthouse`, `tech-leads-club/agent-skills@perf-lighthouse`.
- [ ] Confirm the Node major inside the chosen Playwright image; if it is not 24, note it in `e2e/AGENTS.md` (screenshots only need a consistent build, not the CI Node version).
- [ ] Later sections: add a "baseline compare" line to their `/check verify` evidence.
