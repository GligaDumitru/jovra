# Jovra — Project Overview

> Status key used throughout this documentation set: **[Verified]** — confirmed by direct code reading; **[Partial]** — present in code but with a gap, inconsistency, or incomplete coverage; **[Unverified]** — inferred or not independently confirmed from source alone.

## 1. Purpose

Jovra is a web application for building, customizing, and exporting resumes (CVs) and matching cover letters. It targets both:

- **Signed-in users**, who manage a dashboard of multiple resumes.
- **Anonymous visitors**, who can start building a resume immediately (an anonymous draft identified by a cookie) before ever creating an account, and who can later claim that draft by signing up.

The product also supports importing an existing resume (PDF or DOCX) and using AI to extract its content into Jovra's structured format, plus several AI-assisted authoring tools (bullet rewriting, resume critique, job-description keyword matching, AI-generated cover letters).

## 2. Main Features (summary — see `functionalities.md` for full detail and evidence)

| Feature                                                                                                         | Status     |
| --------------------------------------------------------------------------------------------------------------- | ---------- |
| Multi-resume dashboard (create, duplicate, rename, soft-delete/restore)                                         | [Verified] |
| Resume builder: personal details, employment, education, skills, languages, links, custom sections              | [Verified] |
| 16 selectable resume templates with independent accent-color, text, and layout customization                    | [Verified] |
| Autosave with debouncing and multi-tab conflict detection                                                       | [Verified] |
| Per-field undo-delete (5s client window + 24h durable server trash)                                             | [Verified] |
| Photo upload with client-side cropping                                                                          | [Verified] |
| Rich-text section descriptions (TipTap editor) with server-side HTML sanitization                               | [Verified] |
| Cover letter builder (shares the resume's data model and autosave machinery)                                    | [Verified] |
| Public resume sharing via a revocable link                                                                      | [Verified] |
| PDF export (every template)                                                                                     | [Verified] |
| DOCX export (1 of 16 templates only — intentional, documented limitation)                                       | [Partial]  |
| AI-powered resume import from an uploaded PDF/DOCX                                                              | [Verified] |
| AI tools: bullet rewriting, resume critique, job-description keyword-gap analysis, AI cover-letter generation   | [Verified] |
| Anonymous-visitor onboarding wizard (template → optional GitHub sign-in → name → contact)                       | [Verified] |
| Email/password + GitHub OAuth + passwordless magic-link authentication                                          | [Verified] |
| Locale-aware default visibility for culturally sensitive personal fields (date of birth, marital status, photo) | [Verified] |
| Internationalized UI (English, Spanish, French, Romanian)                                                       | [Verified] |

## 3. High-Level System Shape

Jovra is a single Next.js 16 (App Router) application — there is no separate backend service. Server-side logic lives in:

- **Server Actions** (`src/app/actions/*.ts`) — the primary mechanism for mutations (saving resume sections, auth flows, AI calls, photo upload).
- **Route Handlers** (`src/app/api/**/route.ts`) — used specifically where a file response is needed (PDF/DOCX export, NextAuth's own endpoint, a couple of REST-style profile endpoints).
- **MongoDB** (via Mongoose) is the sole datastore.
- **Puppeteer** (headless Chrome) renders PDFs by screenshotting the application's own live preview pages, rather than generating HTML separately.
- **Vercel AI Gateway** (via the Vercel AI SDK, `ai` package) provides the AI features, using a single hardcoded model (`google/gemini-2.5-flash`).

The system is designed for deployment on Vercel specifically — several code paths branch on `process.env.VERCEL` (e.g., which Chromium binary Puppeteer uses), and Vercel-specific products (Blob storage, Analytics, Speed Insights, AI Gateway's OIDC auth) are used directly.

See `architecture.md` for the full structural breakdown, `technologies.md` for the technology stack, and `evidence.md` for a consolidated, file-by-file citation index.

## 4. Scope Note

This documentation set is generated entirely from static code reading (no database records were accessed, no credentials or environment-variable values are reproduced anywhere in these files). It describes the application as implemented at the time of writing and does not evaluate production behavior, performance, or user-facing outcomes.
