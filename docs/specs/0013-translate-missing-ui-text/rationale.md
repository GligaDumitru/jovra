# 0013. Rationale: translate the missing UI text and give each resume a language

## Context

The app supports four locales (en, es, fr, ro), chosen by a `locale` cookie, and the four catalogs are healthy: 231 keys, every key in every file, and none of the es, fr or ro values is a copy of English (checked 2026-12-24). But only 18 of the 226 source files under `src/` ever call next-intl. On 2026-12-23 a French user still saw "Full name", "Photo", "Upload photo" and the save toasts ("SAVING…", "COULDN'T SAVE") in English, and a scan found about 320 such strings across the app (inventory below).

Three places need more than moving strings. First, the resume document. Its headings, field labels, fallbacks, `Present` and the month names are printed into the preview, the PDF (rendered by headless Chromium on the print page), the DOCX and the public share page. Neither `Resume` nor `User` stores a language. A resume's reader is often not its author (a recruiter opening a share link), and the PDF is rendered by a headless browser that has no user cookie of its own. Second, emails: `src/lib/email.ts` sends English only, and its functions take no locale. Third, fonts: every `next/font` declaration loads only the `latin` subset, so the Romanian ș and ț (in `latin-ext`) fall back to another font today, on screen and in the PDF.

Section 13 (remaining UI) will edit many of the same components, so this runs first. Prior work set the pattern: spec 0011 made action errors catalog text with a guard test (`error-literal.guard.test.ts`), and spec 0012 did the same for form validation messages.

## Options considered

### Option 1: Translate only what users reported, no guard

Fix the builder strings found on 2026-12-23 and stop.

**Pros**:

- Smallest change, one PR.

**Cons**:

- About 300 other strings stay English, and nothing stops new ones; the same report comes back next month.

### Option 2: Fix in place, area by area, behind a shrinking guard, with a per resume language (chosen)

Move every string into the existing catalogs slice by slice. A vitest AST guard with a pending file list that can only shrink, plus a catalog copy check, stop regressions from slice 1. The resume gets a `documentLanguage` field that every document surface reads.

**Pros**:

- Uses what is installed (next-intl, the guard test pattern); no new dependency or service.
- No English can creep in while the work is under way.
- A document stays in one language whoever reads it, and the PDF render needs nothing beyond the session cookie it already forwards, because the language is on the row.

**Cons**:

- Six PRs and roughly 320 strings times three languages to draft and spot check.
- One schema field and a language select to build and maintain.

### Option 3: Same sweep, but the document follows the reader's UI language

No new field: the preview, PDF, DOCX and share page use whoever's cookie is present.

**Pros**:

- No schema change, no select.

**Cons**:

- A recruiter with an English UI sees English headings around French content.
- The PDF print page is requested by headless Chromium, so the locale would have to be forwarded into the render request; DOCX and share page get different answers depending on the reader.

### Option 4: A translation management service (Crowdin, Lokalise) with an ESLint plugin

Extract strings with tooling, sync catalogs to a hosted service, enforce with `eslint-plugin-i18next`.

**Pros**:

- Human translators and a review UI; editor feedback on new literals.

**Cons**:

- A new account, sync step and dependency for four locales and about 550 keys; the ESLint rule needs heavy configuration and misses toasts and metadata the way this project uses them.

## Rationale

The problem is not the catalogs (they are clean) but code that bypasses them, so the fix belongs in the code, and the lasting value is the guard. A vitest AST guard matches how this project already enforces rules (`error-literal.guard.test.ts`, `app-url.guard.test.ts`) and can target exactly the props, toast calls and metadata that carry user text, which `react/jsx-no-literals` cannot without flagging every `className`. Turning it on in slice 1 with a pending list keeps the sweep honest: each slice must remove its files, and nothing new can slip in meanwhile.

The per resume language was the deciding call. A resume is a document with a reader who is often not its author, so its language is a property of the document, not of whoever is looking. Storing it on the row also removes the hardest part of Option 3: the print page, the DOCX route and the share page all read the row already, so none of them needs the reader's locale. The cost is one enum field with a read time default, no backfill and no index, which is about as cheap as a schema change gets. Import detection rides on the call the import already makes, so a French CV imported from the English UI comes out French at no extra cost. The same reasoning splits the AI tools: text that lands in the document follows the document, feedback shown in the panel follows the UI.

Claude drafts the es, fr and ro text with an owner spot check rather than a service: at four locales and about 550 keys, a service adds an account and a sync step without solving a problem the project has. The risk is phrasing quality, so every slice PR carries a key table for review, Romanian first, and the copy check makes sure nothing ships untranslated. Emails use the request's cookie rather than a stored user locale, because each email is sent while handling that user's own request; a stored locale would only matter for emails sent later from a job, which this app does not send.

## Inventory of hardcoded English (2026-12-24)

Grep based scan with sampling, not an AST count; treat the numbers as about plus or minus 30%. 226 source files under `src/` (tests and `src/app/dev` excluded), 18 use next-intl.

| Area                                                                                                              | Files | About | Examples                                                                                              |
| ----------------------------------------------------------------------------------------------------------------- | ----- | ----- | ----------------------------------------------------------------------------------------------------- |
| Builder (`src/components/builder`)                                                                                | 43    | 120   | "Bullet list", "Link type", "Insert example", "Highlight color", "Full name", "Upload photo"          |
| Resume document text (`resume-preview.tsx`, `cover-letter-preview.tsx`, `render-docx.ts`, `template-metadata.ts`) | 4     | 60    | "Your name", "Untitled role", "Date of birth", "Marital status", DOCX headings "Experience", "Skills" |
| Page titles (`metadata` in `src/app/**/page.tsx`)                                                                 | 14    | 17    | "Builder", "Create your resume", "Sign in", "My resumes"                                              |
| Emails (`src/lib/email.ts`)                                                                                       | 1     | 20    | "Verify your Jovra account", "Sign in to Jovra", "Your Jovra password was changed"                    |
| Cover letter                                                                                                      | 4     | 15    | editor labels, "Cover letter"                                                                         |
| Marketing and home                                                                                                | 4     | 15    | "Free resume & cover letter builder", "Build a resume worth sharing."                                 |
| Toasts (`use-autosave.ts`, `use-export-download.ts`)                                                              | 2     | 12    | "SAVING…", "SAVED", "COULDN'T SAVE", "UPDATED ELSEWHERE"                                              |
| Auth pages                                                                                                        | 7     | 12    | "Create your account", "Reset your password"                                                          |
| Layout, nav, UI primitives                                                                                        | 16    | 12    | "Close", "Loading", "Toggle theme"                                                                    |
| Dashboard                                                                                                         | 2     | 10    | import dialog copy                                                                                    |
| Onboarding                                                                                                        | 1     | 10    | "Prefill your resume with data from your social profile."                                             |
| Share page                                                                                                        | 3     | 8     | "Resume not found"                                                                                    |
| Other `.ts` reaching users                                                                                        | 4     | 8     | "Present" (in `format.ts` and `render-docx.ts`), "Section", "Untitled"                                |
| Error and not found pages                                                                                         | 2     | 5     | "Back home", "This page didn't make the cut", "Try again"                                             |
| Account                                                                                                           | 1     | 3     | "Account"                                                                                             |

Already fine: action errors in `src/app/actions/resume.ts` and `auth.ts` (spec 0011), import checks returning keys (`check-file.ts`), and the builder's section titles in the form column (`getBuilderLabels`). The route handler error bodies under `src/app/api/**` were not scanned in full; the guard covers any that are `.tsx`, and `/develop` checks the rest in slice 4.
