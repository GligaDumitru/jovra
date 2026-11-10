# Evidence Index and Items Requiring Manual Verification

This file consolidates the most important source citations used across this documentation set, and lists every point flagged as **[Partial]** or **[Unverified]** elsewhere, so they can be checked directly against the running application or source history before being relied on in the dissertation.

## 1. Key Source File Citations by Topic

### Database (`database.md`)

- `src/lib/db.ts` — connection caching (global-object cache pattern)
- `src/models/User.ts`, `src/models/Resume.ts`, `src/models/DeletedResumeEntry.ts` — full schema definitions
- `src/models/Resume.ts` (TTL index declaration) — 30-day archive purge
- `src/models/DeletedResumeEntry.ts` (TTL index declaration) — 24-hour tombstone purge
- `src/lib/validations/resume.ts` — the application-layer Zod schema, including `TEMPLATE_IDS` (16 values) vs. the Mongoose `templateId` enum (5 values)
- `src/lib/resume/service.ts` — all query/mutation logic (`getActiveResume`, `duplicateResume`, `archiveResume`, `restoreArchivedResume`, `recordDeletedEntry`, `restoreDeletedEntry`, `claimAnonDraftIfPresent`)

### Architecture (`architecture.md`)

- `next.config.ts` — Partial Prerendering flag, Vercel-specific build workarounds
- `src/proxy.ts` — middleware (Next 16's renamed `middleware.ts`): auth gate + anonymous-draft cookie
- `src/app/builder/[resumeId]/page.tsx` + `src/components/builder/builder-shell.tsx` — Server Component → Client Component data flow example
- `src/lib/resume/use-autosave.ts` — autosave hook (debounce, conflict detection)
- `src/lib/resume/resume-id-context.tsx`, `src/lib/resume/resume-updated-at-context.tsx` — the two Context providers
- `src/i18n/request.ts` — cookie-based locale resolution
- `src/app/actions/*.ts` (six files, each opens with `"use server"`) — full Server Action inventory

### Functionalities (`functionalities.md`)

- `src/lib/resume/template-metadata.ts` — per-template capability metadata (`columns`, `atsFriendly`, `supportsDocxExport`)
- `src/lib/resume/locale-visibility.ts` — locale-based default-visibility logic
- `src/app/actions/resume-import.ts` — import/upload entry points and shared extraction pipeline
- `src/components/onboarding/onboarding-wizard.tsx`, `src/app/builder/new/page.tsx`, `src/app/builder/new/finish/page.tsx` — onboarding wizard
- `src/lib/resume/use-undoable-remove.ts` — 5-second client undo window
- `src/app/actions/photo.ts`, `src/lib/photo/process-photo.ts`, `src/lib/photo/crop-image-client.ts` — photo pipeline

### PDF and AI (`pdf-and-ai.md`)

- `src/lib/pdf/render-pdf.ts` — Puppeteer launch branching (`process.env.VERCEL`), navigation-based rendering, readiness wait
- `src/app/api/resumes/export/route.ts`, `export-cover-letter/route.ts`, `export-docx/route.ts` — export trigger routes
- `src/app/print/resume/page.tsx`, `src/app/print/cover-letter/page.tsx` — Puppeteer's actual render targets
- `src/lib/pdf/use-one-page-fit.ts` — auto-compression-to-fit-one-page logic
- `src/lib/pdf/template-styles.ts` — shared per-template CSS (large file; not read in full line-by-line, structure confirmed)
- `src/lib/docx/render-docx.ts` — independent DOCX object-model renderer
- `src/lib/ai/client.ts` — AI Gateway model selection (`google/gemini-2.5-flash`) and configuration check
- `src/app/actions/ai.ts` — the four AI-powered Server Actions and their Zod output schemas
- `src/lib/validations/ai.ts` — `resumeCritiqueSchema`, `keywordGapSchema`, `importedResumeSchema`

### Security and Testing (`security-and-testing.md`)

- `src/auth.ts` — all four NextAuth providers, callbacks, account-linking logic
- `src/lib/auth/password.ts` — bcrypt hashing (12 rounds)
- `src/lib/auth/tokens.ts` — token generation (256-bit) and SHA-256 hashing before storage
- `src/lib/auth/service.ts` — TTL constants, resend cooldown, anti-enumeration behavior
- `src/lib/auth/dal.ts` — `requireUser()`
- `src/lib/resume/service.ts` — `requireSignedInUserId()` (a second, differently-behaved auth helper)
- `src/lib/sanitize-html.ts` — the HTML sanitization allowlist
- `src/lib/env.ts` — environment-variable validation schema (names only)
- `vitest.config.ts`, `vitest.setup.ts` — unit test configuration and coverage thresholds
- `playwright.config.ts` — production-build e2e setup, browser/device projects
- `e2e/global-setup.ts`, `e2e/env.ts` — seeded test-user accounts
- `.github/workflows/ci.yml` — CI pipeline (`build` and `e2e` jobs)

## 2. Items Flagged [Partial] — Confirmed but With a Caveat

| Item                                 | Caveat                                                                                                                                                                                                                                                                                                                                                                                                                           | Where discussed                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `templateId` enum                    | Mongoose schema lists 5 values; application layer (Zod) lists 16. Not currently a functional bug because the save path's Mongoose validators are not globally enforced, but a real, confirmed inconsistency between layers.                                                                                                                                                                                                      | `database.md`, `architecture.md`      |
| DOCX export scope                    | Supported for only 1 of 16 templates. Confirmed as an intentional, documented design decision via source comments, not an unfinished feature — but still a significant functional limitation worth stating plainly.                                                                                                                                                                                                              | `functionalities.md`, `pdf-and-ai.md` |
| MongoDB connection pool sizing       | No explicit pool-size options found passed to `mongoose.connect()`. Could be configured in the connection string itself (not inspected, to avoid handling a secret value) or left at driver defaults — not confirmed either way.                                                                                                                                                                                                 | `database.md`                         |
| Password-reset rate limiting         | Login-link requests have a 60-second cooldown; password-reset requests have none. A confirmed asymmetry, not necessarily a vulnerability (reset still requires a valid, short-lived token per request, and anti-enumeration behavior is in place).                                                                                                                                                                               | `security-and-testing.md`             |
| Two authorization helper functions   | `requireUser()` (returns `null`) and `requireSignedInUserId()` (throws) coexist with different failure semantics. Both are used correctly at their respective call sites; this is a code-consistency observation, not a known bypass.                                                                                                                                                                                            | `security-and-testing.md`             |
| AI cost control                      | No explicit per-user quota/budget mechanism; cost is bounded only informally (free-tier model choice, upload size cap, output array-length caps).                                                                                                                                                                                                                                                                                | `pdf-and-ai.md`                       |
| Zod vs. Mongoose validation layering | The two schema layers are structurally similar but independently maintained, with Mongoose's `required` constraints effectively unenforced on the main save path (validators not run by default). Worth framing as a deliberate "liberal persistence, strict application-layer validation" design rather than a flaw, but should be verified against the author's actual intent if that matters for the dissertation's argument. | `database.md`                         |

## 3. Items Flagged [Unverified] — Requiring Manual/Runtime Verification

| Item                                                                                                                              | Why it couldn't be confirmed from source alone                                                                                                                                                                  | Suggested verification method                                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| CSRF protection on NextAuth sign-in flows                                                                                         | Any such protection would be implemented inside the third-party `next-auth` library itself, not this application's own source, so this review could not confirm its specifics by reading this repository alone. | Check the installed NextAuth version's documentation/changelog, or test directly (e.g., attempt a cross-origin POST to a NextAuth endpoint).     |
| Actual runtime behavior of the `templateId` enum drift                                                                            | Confirmed from source that Mongoose validators are conditionally skipped on the relevant save path, but this was not executed/tested at runtime.                                                                | Manually save a resume with one of the 11 "newer" template IDs and confirm it persists correctly without a validation error.                     |
| `src/app/api/users/me/route.ts` — full set of supported HTTP methods                                                              | Only the `GET` handler was directly read in detail during this review; a `PATCH`/`PUT` handler's exact behavior was inferred from an imported `updateProfile` function reference rather than fully read.        | Read the full route file, or test the endpoint directly.                                                                                         |
| Exact production MongoDB connection pool configuration                                                                            | Not present in application code; may be set via the connection string (not inspected) or infrastructure configuration outside this repository.                                                                  | Check the deployment's actual `MONGODB_URI` query parameters (without exposing the value in any written document) or ask the project maintainer. |
| Full internals of every builder sub-form (`skills-form.tsx`, `links-form.tsx`, `languages-form.tsx`, `custom-section-editor.tsx`) | Confirmed their use of autosave/validation/drag-and-drop via import checks, but not read line-by-line in full.                                                                                                  | Read these files directly if fine-grained implementation detail is needed for the dissertation.                                                  |
| Knip (unused-code) findings                                                                                                       | The `knip` tool is configured in the project but was not actually executed as part of this review.                                                                                                              | Run `pnpm knip` locally (does not require code changes) and review its output.                                                                   |

## 4. Methodology Note

This documentation set was produced through direct, read-only inspection of the application's source code (no files were modified, no packages were installed, and no database records were accessed or exported). Findings were gathered through systematic file reading and targeted searches across the codebase, cross-checked against the actual import/usage sites of each technology rather than inferred from dependency names alone. Every claim in `overview.md` through `security-and-testing.md` traces back to a specific file (and, where practical, a specific line range) in this source tree at the time of writing; this file exists so those citations remain traceable and so every item requiring further confirmation is visible in one place rather than buried in prose.
