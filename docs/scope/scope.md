# Scope: Jovra codebase audit

Jovra is a resume and cover letter builder (Next.js, MongoDB, Auth.js) that is already live. This scope plans a full audit of the existing codebase, split into sections: security first, then performance, then code quality. Each section finds problems, then fixes them, without changing what users see.

**Build approach:** Tracer Bullet (each section runs end to end, find, fix, verify, test, merge, before the next one starts).
**Workflow:** GA (after `/develop`: `/check verify`, `/test`, a fresh model `/check review`, then `/document`). The project default level of rigor. `/architect` is the recommended first stop for a section, because the findings and the fix plan live in its spec. Any section can carry its own tag to do more or less.

_These are recommendations to keep the audit orderly, not requirements. Skip anything that does not fit: if you already know the fix, use `/develop` and skip `/architect`. You decide when a section is `done`._

## At a glance

| #   | Feature                                         | Phase       | Status      |
| --- | ----------------------------------------------- | ----------- | ----------- |
| A   | Accounts and sign in                            | Existing    | existing    |
| B   | Resume and cover letter builder                 | Existing    | existing    |
| C   | Export (PDF, DOCX) and sharing                  | Existing    | existing    |
| D   | Import, photo upload, AI tools                  | Existing    | existing    |
| E   | Dashboard, onboarding, marketing, i18n          | Existing    | existing    |
| 1   | Audit baseline and safety net                   | Foundation  | done        |
| 2   | Security: auth and sessions                     | Security    | done        |
| 3   | Security: resume data access and server actions | Security    | done        |
| 4   | Security: user HTML, rich text, validation      | Security    | done        |
| 5   | Security: uploads, import, photo                | Security    | done        |
| 6   | Security: export pipeline                       | Security    | done        |
| 7   | Security: AI features                           | Security    | done        |
| 8   | Security: HTTP surface, config, dependencies    | Security    | done        |
| 9   | Performance: server and data                    | Performance | done        |
| 10  | Performance: client and bundle                  | Performance | done        |
| 11  | Quality: server logic                           | Quality     | done        |
| 12  | Quality: builder UI and preview                 | Quality     | done        |
| 14  | Quality: missing translations                   | Quality     | done        |
| 15  | Quality: spec 0013 test gaps                    | Quality     | planned     |
| 16  | Quality: stale tab overwrites newer edits       | Quality     | in-progress |
| 17  | Quality: template picker sample text            | Quality     | planned     |
| 18  | Quality: AI rewrite invents numbers             | Quality     | planned     |
| 13  | Quality: remaining UI                           | Quality     | planned     |

## Already built (context)

### A. Accounts and sign in · existing

GitHub, email plus password, and magic link sign in; email verification, password reset, account page. code in `src/auth.ts`, `src/lib/auth/`, `src/app/api/auth/`, `src/app/account/`

### B. Resume and cover letter builder · existing

Section forms, rich text, drag to reorder, autosave, templates, customize panels, live paged preview; signed out visitors build on an anon draft. code in `src/components/builder/`, `src/lib/resume/`, `src/app/actions/resume.ts`

### C. Export (PDF, DOCX) and sharing · existing

PDF through headless Chromium rendering the print pages, DOCX export, public share links. code in `src/lib/pdf/`, `src/lib/docx/`, `src/app/api/resumes/`, `src/app/r/`

### D. Import, photo upload, AI tools · existing

CV import from files, photo crop and upload to blob storage, AI summary, rewrite and keyword gap tools. code in `src/app/actions/resume-import.ts`, `src/lib/photo/`, `src/lib/ai/`, `src/app/actions/ai.ts`

### E. Dashboard, onboarding, marketing, i18n · existing

Resume list and management, onboarding wizard, landing pages, four locales (en, es, fr, ro). code in `src/components/dashboard/`, `src/components/onboarding/`, `src/components/marketing/`, `src/i18n/`, `messages/`

## Foundations

### 1. Audit baseline and safety net · done

Lock in a measured starting point, so every later fix can prove it changed nothing users see and made things better where it claims to.
**Done when:** unit and e2e suites run green on `main`; coverage, `pnpm audit`, bundle size and key page speed numbers are recorded in the spec as the baseline every section compares against.
**Spec:** [0001](../specs/0001-audit-baseline.md) · code in `scripts/baseline/`, `scripts/visual/`, `e2e/visual/`

- [x] Design it (spec): `/architect audit baseline`
- [x] Build it: `/develop audit baseline`
  - [x] Seed data and shared server settings (visual user, 16 fixed template resumes, `e2e/server-env.ts`), AC-4, AC-5, AC-8
  - [x] Thin thread end to end: `pnpm baseline` / `baseline:compare` for `/`, and one Docker screenshot plus the `visual` CI job, AC-2, AC-3, AC-4, AC-6, AC-7, AC-8, AC-9
  - [x] Thicken: five bundle routes, signed in Lighthouse on four pages, all 16 template and key page screenshots, AC-1, AC-2, AC-3, AC-5, AC-9
  - [x] Prove determinism and record the baseline on `main` (commit numbers and screenshots), AC-1, AC-10, AC-11

_Closed on 2026-12-12 by the owner's decision. The `visual` job runs on every pull request but is deliberately not a required check, so that part of AC-7 is dropped: a failing `visual` job does not block a merge. The separate `/check verify`, `/test`, `/check review` and `/document` steps were not run._

## Security

### 2. Security: auth and sessions · done

Review sign in, sessions, tokens and account flows. Includes open hardening items H-1 (magic link token used up in two steps, not one), H-6 (GitHub email not checked as verified), H-7 (a deleted user keeps a working session).
**Done when:** every finding is fixed or recorded as an accepted risk with a reason; H-1, H-6, H-7 closed; tests cover each fix.

**Spec:** [0002](../specs/0002-harden-auth-and-sessions.md) · code in `src/auth.ts`, `src/lib/auth/`, `src/lib/rate-limit.ts`, `src/app/actions/auth.ts`

- [x] Design it (spec): `/architect security auth and sessions`
- [x] Build it: `/develop security auth and sessions`
  - [x] Limits on every auth form, one entry point per flow, AC-1, AC-2, AC-3, AC-4, AC-17, AC-18
  - [x] GitHub identity: verified email only, lookup by GitHub id, unverified account takeover (H-6), AC-5, AC-6, AC-7, AC-16, AC-17
  - [x] Sessions: deleted users, 90 day cap, database outage (H-7), AC-10, AC-11, AC-12, AC-17
  - [x] Single use tokens, verify email page, full recovery on reset (H-1), AC-2, AC-8, AC-9, AC-13, AC-14, AC-15, AC-16, AC-17
  - [x] Close out: full suites and baseline compare, AC-19
- [x] Verify it: `/check verify security auth and sessions`
- [x] Test it: `/test security auth and sessions`
- [x] Review it (fresh model): `/check review security auth and sessions`
- [x] Document it: `/document security auth and sessions`

### 3. Security: resume data access and server actions · done

Check that every action, route and share link only reaches data the caller owns (signed in user or anon draft), and that inputs are validated. Includes H-2 (Mongo query filter sanitizing not enabled) and H-3 (server action inputs that skip zod).
**Done when:** each of the server actions and routes has a confirmed ownership check and schema validated input; H-2, H-3 closed.

**Spec:** [0003](../specs/0003-harden-resume-data-access/index.md) · code in `src/app/actions/`, `src/lib/resume/service.ts`, `src/lib/validations/`, `src/lib/db.ts`, `src/models/Resume.ts`

- [x] Design it (spec): `/architect security resume data access`
- [x] Build it: `/develop security resume data access`
  - [x] Share page strips hidden date of birth, marital status and photo, AC-1
  - [x] Every resume write names its resume: ids parsed, archived read only, safe restore, atomic claim, export stamp, AC-2, AC-3, AC-5, AC-6, AC-8, AC-11
  - [x] Remaining actions parsed, entry caps, guard test, AC-3, AC-10, AC-12
  - [x] sanitizeFilter on with trusted operator filters, AC-4
  - [x] Anon draft limit, TTL indexes, index script, close out, AC-7, AC-8, AC-9, AC-13, AC-14 (caps confirmed and indexes applied on `jovra_preprod` on 2026-12-15)
- [x] Verify it: `/check verify security resume data access`
- [x] Test it: `/test security resume data access`
- [x] Review it (fresh model): `/check review security resume data access`
- [x] Document it: `/document security resume data access`

### 4. Security: user HTML, rich text, validation · done

Stored HTML is rendered raw, so the sanitizer is the main defense against script injection. Includes H-9 (protocol relative links allowed; CSP still allows inline scripts).
**Done when:** every raw HTML render goes through the sanitizer; H-9 closed or accepted with a reason; tests cover known bypass patterns.
**Spec:** [0004](../specs/0004-harden-user-html/index.md) · code in `src/lib/sanitize-html.ts`, `src/lib/resume/service.ts`, `src/app/actions/resume.ts`, `src/lib/validations/resume.ts`, `scripts/db/`

- [x] Design it (spec): `/architect security user html`
- [x] Build it: `/develop security user html`
  - [x] Protocol relative link rewrite and bypass corpus, AC-1, AC-6
  - [x] Read side cleaning, tripwire log, render and share page e2e tests, AC-2, AC-3, AC-7, AC-8
  - [x] Stored HTML scan script (owner runs the dry run), AC-5 (dry run on `jovra_preprod` on 2026-12-15: 32 resumes, 1 field to clean, 0 over the cap)
  - [x] Server only 20,000 character HTML cap, AC-4 (dry run showed no field over 20,000)
  - [x] Close out: CSP accepted risk, `--apply` run, full suites and baseline, AC-5, AC-9, AC-10 (`--apply` on `jovra_preprod` on 2026-12-15 cleaned 1 resume; the dry run after it lists 0 fields)
- [x] Verify it: `/check verify security user html`
- [x] Test it: `/test security user html`
- [x] Review it (fresh model): `/check review security user html`
- [x] Document it: `/document security user html`

### 5. Security: uploads, import, photo · done

File parsing and image processing run on the server with untrusted input: size and type limits, parser safety, blob storage access, SSRF through URLs.
**Done when:** each upload path has size, type and content checks with tests; no user controlled URL is fetched by the server outside the allowlist.
**Spec:** [0005](../specs/0005-harden-uploads-import-photo/index.md) · code in `src/app/actions/photo.ts`, `src/app/actions/resume-import.ts`, `src/lib/photo/`, `src/lib/import/`, `src/lib/resume/`, `src/lib/sanitize-html.ts`, `scripts/blob/`, `.github/workflows/`

- [x] Design it (spec): `/architect security uploads`
- [x] Build it: `/develop security uploads`
  - [x] Real 4MB limit and translated upload messages, AC-1, AC-13
  - [x] Byte checks, bounded DOCX reader, file checks before the homepage account claim, AC-2, AC-3, AC-4, AC-5, AC-9, AC-14
  - [x] One link rule on import, read and scan; import clamp; summary cap, AC-6, AC-7, AC-8
  - [x] Photo blob ownership and the daily orphan sweep, AC-10, AC-11, AC-12
  - [x] Close out: owner runs (index, stored HTML scan, sweep dry run), full suites, network call review, AC-15, AC-16
- [x] Verify it: `/check verify security uploads` (AC-12 confirmed after merge: the first sweep run deleted 18 orphans and logged counts only)
- [x] Test it: `/test security uploads`
- [x] Review it (fresh model): `/check review security uploads`
- [x] Document it: `/document security uploads`

### 6. Security: export pipeline · done

Headless Chromium loads app pages with the user's cookies; review the request allowlist, timeouts, anonymous abuse and DOCX generation.
**Done when:** the render allowlist, cookie scoping and time limits are confirmed by tests; anonymous export cannot be used to tie up servers.
**Spec:** [0006](../specs/0006-harden-export-pipeline/index.md) · code in `src/lib/pdf/`, `src/app/api/resumes/`, `src/lib/rate-limit.ts`, `src/models/ExportLease.ts`, `src/lib/resume/use-export-download.ts`, `src/app/print/`, `scripts/db/`

- [x] Design it (spec): `/architect security export pipeline`
- [x] Build it: `/develop security export pipeline`
  - [x] Guard on all three routes: same site check, anon and DOCX budgets, refunds, translated `Export` messages, AC-1, AC-2, AC-3, AC-8, AC-9
  - [x] One PDF export per caller: `ExportLease`, index script, serial e2e, AC-3, AC-4, AC-12
  - [x] Bounded render: 45 s deadline with process kill, 504/500, `maxDuration`, AC-5, AC-8
  - [x] Browser cookies and locks, print page `noindex`, DOCX safety tests, AC-6, AC-7, AC-10, AC-11
  - [x] Close out: full suites, baseline compare, index `--apply`, export with a photo, AC-12 (`--apply` on `jovra_preprod` on 2026-12-16; the preview export renders production's print page because the preview's `APP_URL` is the production domain, so the photo export was done on production after #209 merged, and it worked)
- [x] Verify it: `/check verify security export pipeline`
- [x] Test it: `/test security export pipeline`
- [x] Review it (fresh model): `/check review security export pipeline`
- [x] Document it: `/document security export pipeline`

Review follow ups (2026-12-16): findings 3, 4 and 7 fixed in #212; findings 1, 2 and 6 decided in spec 0006 (AC-13 to AC-15, build plan step 7); finding 5 stays as accepted in AC-2.

- [x] Design the follow ups (spec): `/architect export review findings`
- [x] Build the follow ups: `/develop security export pipeline review follow ups`
  - [x] Popup blocker on both launch paths, popup e2e counts 0, AC-13
  - [x] Charge a missing resume (`refund` on `Prepared`), AC-3, AC-14
  - [x] Two renders per instance, `busy` 503 and message, AC-3, AC-8, AC-15
  - [x] Close out: full suites, production export with a photo, AC-13, AC-15
- [x] Verify the follow ups: `/check verify security export pipeline review follow ups`
- [x] Test the follow ups: `/test security export pipeline review follow ups`
- [x] Review the follow ups (fresh model): `/check review security export pipeline review follow ups`
- [x] Document the follow ups: `/document security export pipeline review follow ups`

### 7. Security: AI features · done

Prompt injection from resume content, cost abuse, rate limits and what user data is sent to the model.
**Done when:** AI routes are rate limited and authorized before any model call; model output is treated as untrusted when rendered.
**Spec:** [0007](../specs/0007-harden-ai-features/index.md) · code in `src/app/actions/ai.ts`, `src/app/actions/resume-import.ts`, `src/lib/ai/`, `src/lib/rate-limit.ts`, `src/lib/sanitize-html.ts`, `src/lib/html-allowlist.ts`, `src/lib/clean-html.ts`, `src/lib/rich-text.ts`, `src/lib/i18n/`, `src/components/builder/`, `messages/`

- [x] Design it (spec): `/architect security ai features`
- [x] Build it: `/develop security ai features`
  - [x] Cover letter thread: sign in gate, `chargeAi` with the `ai-ip` budget, bounded call, server cleaning, closed log events, `Ai` messages, AC-1, AC-2, AC-3, AC-4, AC-5, AC-10, AC-11, AC-12
  - [x] Rewrite, critique and keyword gap on the same shape, plain text rewrite, schema caps, AC-6, AC-7
  - [x] No contact details in prompts; import paths bounded and logged, AC-9, AC-13
  - [x] E2E for signed out and the new texts; preview cleaning wall (DOMPurify in the browser, one shared allowlist and `filterStyle`, parity test), AC-1, AC-8 (built 2026-12-16; `pnpm db:stored-html` on `jovra_preprod`, the database production uses, found 0 rows to change)
  - [x] Close out: full suites, baseline, AI Gateway budget, preview check of every tool, AC-14, AC-15 (2026-12-17: 2,528 unit and 147 e2e pass, 25/25 screenshots match; the about 13 KB DOMPurify bundle increase accepted by the owner; cap is the Hobby free credit with no bought credit, auto reload or BYOK; all four tools, one import and the injection check worked on the PR #217 preview)
  - [x] Review follow ups (spec 0007 build plan step 8, decided 2026-12-17): signed in import charged on the `upload` budget, user id passed into `chargeAi`, hex only `data-color` in both cleaners and `hexStyleColors`, pinning tests, one `db:stored-html` scan, AC-2, AC-6, AC-8, AC-16 (built 2026-12-17: 2,571 unit tests pass; e2e import, upload and AI tool specs pass; the scan on `jovra_preprod` found 0 rows to change)
- [x] Verify it: `/check verify security ai features`
- [x] Test it: `/test security ai features`
- [x] Review it (fresh model): `/check review security ai features`
- [x] Document it: `/document security ai features`

### 8. Security: HTTP surface, config, dependencies · done

Headers and CSP, env handling, rate limiting by IP, JSON route error handling, cross site requests, CI checks and dependency advisories. Includes H-4 (bad JSON gives 500, not 400), H-5 (cross site POST to JSON routes), H-8 (trusting the leftmost `x-forwarded-for`; callers without the header share one rate limit bucket). Also includes the preview `APP_URL` gap (found 2026-12-16 in section 6): the Preview environment's `APP_URL` is the production domain, so on a preview every link built from it (sign in, verify email, reset password, the PDF export's print page) points at production, and a preview export fails as `export_failed` / `timeout`. Planned fix: on a preview deployment the app uses the address Vercel gives that deployment, and production still uses `APP_URL`.
**Done when:** H-4, H-5, H-8 closed; `pnpm audit --prod` clean; security headers covered by the e2e spec; on a preview, sign in links and PDF export use the preview's own address while production keeps `APP_URL`, and the section 6 photo export step in `verify.md` passes on a preview.
**Spec:** [0008](../specs/0008-harden-http-surface/index.md) · code in `src/lib/app-url.ts`, `src/lib/env.ts`, `src/lib/rate-limit.ts`, `src/lib/pdf/render-pdf.ts`, `src/lib/auth/`, `src/app/api/`, `src/app/layout.tsx`, `next.config.ts`, `e2e/security-headers.spec.ts`, `.github/workflows/ci.yml`

- [x] Design it (spec): `/architect security http surface`
- [x] Build it: `/develop security http surface`
  - [x] Preview thread: `appUrl()` for every link and print page, bypass header to the app's own origin, fail fast without the secret, guard test, AC-4, AC-5, AC-6
  - [x] Remove `/api/users/me` and the write route guard test (H-4, H-5), AC-1, AC-2
  - [x] `callerIp()` read order and `ip_missing` (H-8), AC-3
  - [x] Headers (CORP, no `preload`, wider e2e), CI read only token, AC-7, AC-8
  - [x] Close out: owner turns on the automation bypass, full suites, baseline, audit, preview checks, AC-9, AC-10 (2026-12-17: bypass on, preview checks passed, PR #219 merged, production magic link and headers checked, 2,631 unit tests, audit clean)
- [x] Verify it: `/check verify security http surface`
- [x] Test it: `/test security http surface`
- [x] Review it (fresh model): `/check review security http surface`
- [x] Document it: `/document security http surface`

## Performance

### 9. Performance: server and data · done

Database queries and indexes, caching with `cacheComponents`, server action and export latency.
**Done when:** slow queries have indexes or are reshaped; export and builder load times beat the baseline from section 1.
**Spec:** [0009](../specs/0009-speed-up-server-data/index.md) · code in `scripts/baseline/`, `src/lib/pdf/`, `src/proxy.ts`, `src/auth.ts`, `src/auth.config.ts`, `src/lib/db.ts`, `src/lib/resume/service.ts`, `src/app/actions/resume.ts`, `src/app/builder/`, `src/app/r/`, `src/models/Resume.ts`, `scripts/db/`

- [x] Design it (spec): `/architect performance server and data`
- [x] Build it: `/develop performance server and data`
  - [x] Server timings in the baseline, new baseline recorded on `main`, AC-1, AC-2 (2026-12-19, PR #224)
  - [x] PDF thread: warm Chromium per instance, context per export, faster page wait, projected PDF lookup, preview photo export, AC-8, AC-9, AC-11
  - [x] Request path and builder writes: light proxy config, pool settings, one trip autosave, anon cookie cleared after claim, AC-3, AC-4, AC-5, AC-10
  - [x] Dashboard index and projection (owner runs `--apply` on `jovra_preprod`), share page gate plus cache, AC-6, AC-7 (2026-12-18: code built, unit, e2e and page screenshots pass; `user_active_updated` built on `jovra_preprod`)
  - [x] Close out: full suites, baseline compare, production PDF before and after, AC-12 (2026-12-20: `baseline:compare` on `main` 0 fail, 0 warn; server medians before → after: dashboard 157 → 122, builder 187 → 151, share 91 → 54, PDF 3000 → 1082, DOCX 270 → 274, autosave 167 → 93 ms; production PDF with a photo 9.6 s cold, 2.2 and 2.3 s warm; Vercel function duration not readable on the Hobby plan, so the production browser timings stand in for it; unit, e2e and visual green in CI on #226)
- [x] Verify it: `/check verify performance server and data`
- [x] Test it: `/test performance server and data`
- [x] Review it (fresh model): `/check review performance server and data`
- [x] Document it: `/document performance server and data`

### 10. Performance: client and bundle · done

Builder bundle size, preview re-renders while typing, rich text editor cost, Core Web Vitals on public pages.
**Done when:** bundle and Web Vitals numbers beat the baseline; typing in the builder stays smooth on a mid range phone.
**Spec:** [0010](../specs/0010-speed-up-builder-client/index.md) · code in `scripts/baseline/`, `src/components/builder/`, `src/lib/pdf/use-one-page-fit.ts`, `src/lib/pdf/use-paged-preview.ts`, `src/lib/pdf/template-styles.ts`, `e2e/visual/`

- [x] Design it (spec): `/architect performance client and bundle`
- [x] Build it: `/develop performance client and bundle`
  - [x] Typing run in the baseline, new baseline recorded on `main` before any fix, AC-1, AC-2
  - [x] Lazy editor: own chunk, read only stand in, retry and load failure note, waits in visual and e2e, AC-3, AC-4, AC-5, AC-9
  - [x] Deferred, memoised preview: `useDeferredValue`, `memo`, `fitKey` memo, template CSS cache, AC-6, AC-7
  - [x] Per frame measure in the builder only (`batchMeasure`), fit parity check, PDF and visual pass, AC-7, AC-8
  - [x] Memoised form: `memo` on the section forms and `DescriptionField`, stable custom section handlers, render isolation test, AC-11, AC-12 (3 typing runs: full name p90 16 ms floor, description p90 72 to 80 ms against the 67 ms target)
  - [x] Description after paint: `startTransition` in `DescriptionField`, value stored at once, AC-13, AC-14 (3 typing runs on a local build: description p90 24, 24, 24 ms, full name 16 ms floor; after a blur both 16 ms)
  - [x] Close out: full suites, baseline compare, three typing runs, before and after recorded, AC-10 (first try on `1c3e11b` missed: bundle −27.2%, typing p90 −3.8% and 0%, TBT 1,525 ms; targets revised 2026-12-22. 2026-12-22 on `main` at `627a189`: `baseline:compare` 0 fail, 0 warn, 29 pass; builder first load JS 486,016 → 353,821 B (−27.2%); TBT 1,477 → 1,596 ms (cap 1,625); typing p90 over three runs, full name 79 → 16, 16, 16 ms (median 16), description 96 → 40, 40, 40 ms (median 40); unit and coverage green, e2e 158/158 (one mobile test timed out during a machine sleep, passed on rerun), visual 25/25)
- [x] Verify it: `/check verify performance client and bundle`
- [x] Test it: `/test performance client and bundle`
- [x] Review it (fresh model): `/check review performance client and bundle`
- [x] Document it: `/document performance client and bundle`

## Quality

### 11. Quality: server logic · done

Clarity and consistency in the largest server modules (`src/lib/resume/service.ts`, `src/app/actions/resume.ts`, `src/lib/auth/service.ts`, `src/lib/validations/`), using the code simplifier, with behavior unchanged.
**Done when:** simplified modules pass the full unit and e2e suites unchanged; coverage stays at or above the gate.
**Spec:** [0011](../specs/0011-simplify-server-logic/index.md) · code in `src/lib/resume/service.ts`, `src/app/actions/resume.ts`, `src/app/actions/auth.ts`, `src/lib/auth/service.ts`, `src/lib/validations/resume.ts`, `src/lib/resume/index-plan.ts`, `scripts/db/resume-indexes.ts`, `messages/`

- [x] Design it (spec): `/architect quality server logic`
- [x] Build it: `/develop quality server logic`
  - [x] Resume service: one cookie read, one owned resume lookup, shared share link step (AC-1, AC-2) (1,068 → 1,079 lines: the share link step and cookie read folded in, two doc comments added)
  - [x] Resume actions: one save helper, toggle message fix (AC-1, AC-3, AC-4) (812 → 697 lines)
  - [x] Auth service: one token claim helper, email logs name only (AC-1, AC-5, AC-6) (493 → 490 lines)
  - [x] Validations and index script: shared date refine, tombstone TTL index named and managed (AC-1, AC-7, AC-8)
  - [x] Translated errors: key table, shared test mock, catalogs, guard (AC-1, AC-9, AC-10)
- [x] Verify it: `/check verify quality server logic`
- [x] Test it: `/test quality server logic`
- [x] Review it (fresh model): `/check review quality server logic`
- [x] Document it: `/document quality server logic`

### 12. Quality: builder UI and preview · done

The builder shell, preview, forms and PDF template styles (the biggest client files), simplified for clarity with behavior unchanged. Includes a click on "Add link" that is lost when it lands just as the builder starts up (found 2026-12-15).
Also fixes typing before startup, English only form messages, the mobile builder header overlap and nav shift, and lighter dashboard cards (F4).
**Done when:** simplified components pass their tests and the builder e2e specs; preview and PDF output look the same as before.
**Spec:** [0012](../specs/0012-simplify-builder-ui/index.md) · code in `src/components/builder/`, `src/components/dashboard/dashboard-shell.tsx`, `src/lib/pdf/template-styles.ts`, `src/lib/validations/resume.ts`, `src/lib/resume/`, `src/lib/hooks/`, `src/lib/i18n/`, `messages/`, `e2e/`

- [x] Design it (spec): `/architect quality builder ui`
- [x] Build it: `/develop quality builder ui`
  - [x] Forms: `useEntryList` and `RemovedEntryRow` (AC-1, AC-2)
  - [x] Shell: section table, collapse hook, one reorder function (AC-1, AC-3)
  - [x] Preview: format helpers moved, dated sections merged, one block list (AC-1, AC-4)
  - [x] Template styles: byte equality test first, shared cover letter rules (AC-1, AC-5)
  - [x] Startup lock: saved values in server HTML, `ReadyFieldset`, `data-builder-ready` (AC-1, AC-6)
  - [x] Form messages: `Validation` keys, `fieldError`, rename action (AC-1, AC-7)
  - [x] Mobile: icon link, CSS hidden nav, layout shift e2e (AC-1, AC-8). Below `sm` the header wraps in two rows (owner pick 2026-12-23: the tabs alone overflowed 320px in es, fr, ro)
  - [x] Dashboard cards: lazy mount (AC-1, AC-9)
  - [x] Close out: full suites, `baseline:compare`, throttled verify (AC-10) (2026-12-23 on `main` at `4b01afd`: CI 51416528239 green, build, e2e and visual; `baseline:compare` 0 fail, 0 warn, 29 pass; builder JS 486,016 → 357,433 B, typing p90 full name 16 ms, description 32 ms, coverage 96.21/91.76; the throttled AC-6 pass ran in `/check verify`)
- [x] Verify it: `/check verify quality builder ui` (2026-12-23, PASS on a production build of `4b01afd`: AC-6 by hand on Slow 3G, locked 8 s with saved values shown, early typing and an early "Add link" click kept out, then one row added; cover letter locked too; AC-7 French full name and rename messages; AC-8 ro 320 px; AC-9 off screen card mounts on scroll)
- [x] Test it: `/test quality builder ui` (2026-12-23: gap audit over slices 1 to 8; added server HTML tests for employment, education and the custom section editor (AC-6), suite 2865 pass)
- [x] Review it (fresh model): `/check review quality builder ui` (2026-12-23, Sonnet, Approve with nits; both majors are owner decisions in AC-6 and AC-7, see `docs/reviews/2026-12-23-spec-0012-builder-ui.md`)
- [x] Document it: `/document quality builder ui`

### 14. Quality: missing translations · done

Every user facing string in the app shows in the user's language. In French the builder still shows English ("Full name", "Photo", "Upload photo", the save toast titles such as "SAVING…" and "COULDN'T SAVE", found 2026-12-23); the rest of the app (cover letter, dashboard, onboarding, account, marketing, emails, toasts, `aria-label`s, page metadata) likely has more. Runs before section 13 so both don't edit the same components.
**Done when:** no hardcoded user facing English is left in components; every key exists and is really translated in es, fr and ro (not an English copy); a guard test fails on a new hardcoded string; e2e in fr shows no English on the main screens.

**Spec:** [0013](../specs/0013-translate-missing-ui-text/index.md) · code in `src/components/`, `src/app/`, `src/lib/resume/`, `src/lib/docx/`, `src/lib/email.ts`, `src/lib/auth/`, `src/lib/ai/`, `src/models/Resume.ts`, `src/lib/i18n/`, `messages/`, `e2e/`

- [x] Design it (spec): `/architect quality missing translations`
- [x] Build it: `/develop quality missing translations`
  - [x] Guard, copy check, builder UI, `latin-ext` fonts, `<html lang>`, first French e2e (AC-1, AC-2, AC-3, AC-11, AC-12, AC-14)
  - [x] Resume language: `documentLanguage`, `createResumeRow`, select, document text in preview, PDF, DOCX, share, AI output (AC-4 to AC-8, AC-12)
  - [x] Remaining screens and tab titles: cover letter, dashboard, onboarding, auth, account, marketing, errors, UI primitives (AC-3, AC-9, AC-12) (2026-12-24: slices 3 and 4; `PENDING_FILES` now empty)
  - [x] Emails in the request's language, including the reset sent from `after()` (AC-10) (2026-12-24: slice 5; `Email` namespace, `locale` through `src/lib/email.ts` and the auth services)
  - [x] Close out: `PENDING_FILES` empty, full suites, coverage (AC-13, AC-14) (2026-12-24: slice 6; unit, e2e and the 25 screen visual suite green, coverage 95.7/91.6)
- [x] Verify it: `/check verify quality missing translations` (2026-12-26: e2e and manual run pass, incl. password changed email, AI in the resume language, ș ț in PDF)
- [x] Test it: `/test quality missing translations` (2026-12-24: gap tests for AC-4, AC-5, AC-7, AC-8, AC-9, AC-10)
- [x] Review it (fresh model): `/check review quality missing translations` (2026-12-24: sonnet, approve with nits, docs/reviews/2026-12-24-main-spec-0013-tests.md)
- [x] Document it: `/document quality missing translations` (2026-12-26: PR #257 description)

### 13. Quality: remaining UI · needs a decision

Dashboard, onboarding, marketing, account and shared UI. Coordinate with the planned base-maia design migration so the two don't edit the same lines twice.
**Done when:** simplified components pass their tests and e2e specs; no visual change.

- [ ] Design it (spec): `/architect quality remaining ui`

### 15. Quality: spec 0013 test gaps · planned

The three minor gaps the spec 0013 review left open (`docs/reviews/2026-12-24-main-spec-0013-tests.md`): the create row guard does not see the signed out draft upsert (`findOneAndUpdate` with `upsert` in `src/lib/resume/service.ts`, which sets the language through `newRowFields`); the share page test stubs the viewer, so no unit test checks that the page passes the resume's language down; the Open Graph image has no test for a missing share.
**Done when:** each gap has a test that fails if the behavior breaks, and the full suite passes.

- [ ] Test it: `/test quality spec 0013 test gaps`

### 16. Quality: stale tab overwrites newer edits · in-progress

A builder tab left open can overwrite newer edits made in another tab: after the "modified elsewhere" toast, its next autosave still wins. The conflict check is advisory by design (from #83), so fixing it means choosing how a save conflict should end (refuse, reload, or merge), not a quick patch. Found during the spec 0013 verify.
**Done when:** a save from a stale tab can no longer silently replace newer content, an e2e with two tabs proves it, and the user sees what happened in their language.

**Spec:** [0014](../specs/0014-stop-stale-tab-overwrites/index.md) · code in `src/models/Resume.ts`, `src/lib/resume/`, `src/lib/leave-guard.ts`, `src/app/actions/resume.ts`, `src/app/builder/`, `src/components/builder/`, `messages/`, `e2e/`

- [x] Design it (spec): `/architect quality stale tab overwrites`
- [x] Build it: `/develop quality stale tab overwrites` (one feature branch, merged to `main` together)
  - [x] Jobs, end to end: section counters, checked write, extended `useAutosave`, banner, two tab e2e (AC-1, AC-3, AC-4, AC-5, AC-6, AC-10, AC-11)
  - [x] The other seven sections, restores, the counter guard test, cover letter e2e (AC-1, AC-2, AC-3, AC-4, AC-11)
  - [x] Autosave clean up: dropped edits fixed, settings on the new hook, `expectedUpdatedAt` removed (AC-2, AC-6, AC-7)
  - [x] Leave guard, and the block before export and restore (AC-8, AC-9, AC-10)
  - [x] Close the last two gaps: load newer waits for its save, template, accent color and show level switches on the autosave hook, with unit tests and an e2e (AC-4, AC-9, AC-10)
- [x] Verify it: `/check verify quality stale tab overwrites`
  - [ ] Verify the last build step too, it was built after that run (AC-4, AC-9, AC-10)
- [x] Test it: `/test quality stale tab overwrites`
- [ ] Review it (fresh model): `/check review quality stale tab overwrites`
- [ ] Document it: `/document quality stale tab overwrites`

### 17. Quality: template picker sample text · planned

The template picker previews each template with a sample person whose text stays in English in every locale. Move that text into the catalogs (`messages/en.json` and the es, fr, ro catalogs), the way spec 0013 did for the rest of the UI. Found during the spec 0013 verify.
**Done when:** in French, Spanish and Romanian the picker's sample resume shows no English text, and the hardcoded text guard and catalog parity tests pass.

- [ ] Build it: `/develop quality template picker sample text`

### 18. Quality: AI rewrite invents numbers · needs a decision

"Rewrite with AI" can add facts that were not in the bullet: a bullet with no figures came back with "15 %" and "20+ bugs". Made up numbers on a resume hurt the user. The choice is whether a prompt rule is enough, or whether the server should also check the output for numbers the input did not have (spec 0007 owns the model call rules). Found during the spec 0013 verify.
**Done when:** a rewrite never adds a number the original bullet did not contain, checked by tests on the prompt and on the output handling.

- [ ] Design it (spec): `/architect quality ai invented numbers`

## Deferred

- **Unique anon draft index** (from spec 0003): two concurrent first saves from one anon cookie can create two drafts; add a unique partial index on `anonId` once the index script shows no live duplicates.
- **Caps on AI import** (from spec 0003): `createResumeFromImport` writes AI output without the section 3 entry caps; apply them in section 5, together with the 20,000 character HTML cap from spec 0004.
- **AI privacy** (from spec 0007): zero data retention for model calls through the AI Gateway if the provider and plan allow it, and a privacy policy page naming the AI provider (the upload dialog links one that does not exist).
- **Lighter dashboard cards** (from specs 0009 and 0010, F4): each card mounts a full live preview with its own fit and paging work, and the list read can't be trimmed further without a UI change; the cost grows with the number of resumes. Taken by section 12 (spec 0012, AC-9).
- **Share page JavaScript** (from spec 0010, F5): the read only share page ships the whole client preview, 202 KB gzipped first load; render the resume on the server and keep a small client wrapper for scaling.
- **Zod in the builder** (from spec 0010, F3): about 46 KB gzipped of form validation code ships to the browser.
- **Index script coverage** (from spec 0009): `pnpm db:resume-indexes` does not list the `deleteddresumeentries` and `ratelimits` indexes; fits section 11.
- **Account controls** (from spec 0002): delete my account, sign out everywhere, and change password while signed in. New features, so outside this audit.

## Legend

- **Next step** = the first unticked box.
- **needs a decision** = run `/architect` first; the spec holds the findings and the fix plan. The tag drops once the spec is captured.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (built before this workflow) and `dropped` (taken out of scope, kept for history).
- **Workflow** GA: after `/develop`, run `/check verify`, `/test`, `/check review`, `/document`. `done` is suggested after `/test`.
- **Pointer line** (`spec <n> · code in <path>`): added by `/architect` and `/develop` as they run.
