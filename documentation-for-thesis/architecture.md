# Architecture

> Status key: **[Verified]** / **[Partial]** / **[Unverified]** — see `overview.md`.

## 1. System Shape

Jovra is a monolithic Next.js 16 application using the App Router. There is no separate backend service and no microservices — the frontend, server logic, and data-access layer all live in one codebase and one deployment unit. [Verified]

- **Rendering strategy**: Next.js's Partial Prerendering / "Cache Components" mode is enabled (`cacheComponents: true`, `next.config.ts:12`). Static UI shells render instantly while session- or parameter-dependent content streams in behind `<Suspense>` boundaries, visible on essentially every page (`src/app/builder/[resumeId]/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/login/page.tsx`, etc.). [Verified]
- **Server/Client split**: a classic React Server Component pattern — thin, `async` Server Component `page.tsx` files fetch data directly (via Mongoose service functions) and pass fully-resolved props into `"use client"` shell components that own all interactivity. Example: `src/app/builder/[resumeId]/page.tsx` fetches the resume and renders `<BuilderShell>`, where `src/components/builder/builder-shell.tsx` (marked `"use client"`) contains the drag-and-drop, forms, and autosave logic. [Verified]
- **Database access**: MongoDB via Mongoose, through a single cached connection (`src/lib/db.ts`) shared across the app. See `database.md`.
- **Deployment target**: Vercel. Confirmed by direct, non-generic evidence: `@vercel/analytics`/`@vercel/speed-insights` mounted in the root layout (`src/app/layout.tsx`), `@vercel/blob` used for photo storage (`src/app/actions/photo.ts`), Puppeteer's Chromium binary selection branching on `process.env.VERCEL` (`src/lib/pdf/render-pdf.ts:10`), and AI Gateway authentication via `VERCEL_OIDC_TOKEN` (`src/lib/ai/client.ts`). [Verified]

## 2. Route Map

No route groups, parallel routes (`@slot`), or intercepting routes exist. Dynamic segments: `[resumeId]`, `[shareId]`, and the NextAuth catch-all `[...nextauth]`. [Verified]

| Path                                                                                        | Type             | Purpose                                                                |
| ------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------- |
| `/`                                                                                         | Page             | Marketing landing page, anonymous CV upload entry                      |
| `/login`, `/register`, `/forgot-password`, `/reset-password`                                | Pages            | Authentication flows                                                   |
| `/link-account`                                                                             | Page             | GitHub-account-linking interstitial                                    |
| `/account`                                                                                  | Page (protected) | Profile settings                                                       |
| `/dashboard`                                                                                | Page (protected) | Resume list/management                                                 |
| `/builder`                                                                                  | Page             | Redirects to the active/default resume                                 |
| `/builder/new`, `/builder/new/finish`                                                       | Pages            | Anonymous-visitor onboarding wizard and its completion step            |
| `/builder/[resumeId]`                                                                       | Page             | Main resume editor                                                     |
| `/builder/[resumeId]/cover-letter`, `/builder/cover-letter`                                 | Pages            | Cover letter editor                                                    |
| `/print/resume`, `/print/cover-letter`                                                      | Pages            | Headless render targets for Puppeteer PDF export (not user-facing)     |
| `/r/[shareId]`                                                                              | Page             | Public shared-resume viewer, unauthenticated                           |
| `/dev/margins-panel`                                                                        | Page             | Internal design-review page, excluded from production via `notFound()` |
| `/api/auth/[...nextauth]`                                                                   | Route Handler    | NextAuth core endpoint                                                 |
| `/api/auth/login-link`, `/verify-email`, `/register`, `/forgot-password`, `/reset-password` | Route Handlers   | Auth-related endpoints                                                 |
| `/api/users/me`                                                                             | Route Handler    | Authenticated profile read/update                                      |
| `/api/resumes/export`, `/export-cover-letter`, `/export-docx`                               | Route Handlers   | File-streaming PDF/DOCX export endpoints                               |

## 3. Server-Side Logic: Actions vs. Route Handlers

Mutations are handled almost entirely through **Next.js Server Actions** (`"use server"` files under `src/app/actions/`), not a REST API:

| File                               | Responsibility                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| `src/app/actions/resume.ts`        | All resume section saves, sharing, duplication, archive/restore, undo-delete  |
| `src/app/actions/auth.ts`          | Login, registration, password reset, magic link, GitHub linking, account name |
| `src/app/actions/ai.ts`            | AI tools (bullet rewrite, critique, keyword-gap, cover-letter generation)     |
| `src/app/actions/resume-import.ts` | PDF/DOCX import and the anonymous "Upload my CV" flow                         |
| `src/app/actions/photo.ts`         | Photo upload/removal                                                          |
| `src/app/actions/locale.ts`        | Locale preference cookie                                                      |

Route Handlers (`route.ts`) are used specifically where the response must be a non-HTML file stream or where NextAuth requires them: PDF/DOCX export, the NextAuth catch-all, and two profile endpoints. [Verified]

## 4. State Management

There is no global client-side state store (no Redux/Zustand/Jotai). State is managed as:

- **Local component state** per form, synchronized to the server through dedicated Server Actions.
- **Two small React Context providers**, scoped to the builder tree (`src/components/builder/builder-shell.tsx`):
  - `ResumeIdProvider` (`src/lib/resume/resume-id-context.tsx`) — exposes the current resume ID to nested forms.
  - `ResumeUpdatedAtProvider` (`src/lib/resume/resume-updated-at-context.tsx`) — a shared `useRef` holding the resume's `updatedAt` timestamp, used for optimistic-concurrency conflict detection across many independent autosave instances without causing cross-component re-renders.
- A shared `useAutosave<T>` hook (`src/lib/resume/use-autosave.ts`), used independently by every section form and by `BuilderShell` itself. It debounces writes by 800ms, compares values by content (not reference), and surfaces save status via toast notifications, including a distinct warning when a write conflicts with a change made elsewhere (stale-write detection). [Verified]

## 5. Internationalization

`next-intl` is used, but locale routing is **cookie-based, not URL-prefix-based** — there is no `[locale]` route segment anywhere in `src/app`. The locale is read server-side from a cookie (`src/i18n/request.ts`), defaulting to English, and changed via a Server Action that writes the cookie and relies on the client calling `router.refresh()`. Four locales are supported: English, Spanish, French, Romanian (`messages/{en,es,fr,ro}.json`). [Verified]

## 6. Request Gating (`src/proxy.ts`)

Next.js 16 renamed the `middleware.ts` convention to `proxy.ts`; this file is the application's middleware. Its role is intentionally limited to two concerns, both described in the source as "optimistic" (non-authoritative):

1. Redirecting unauthenticated visitors away from `/dashboard` and `/account` before the page even renders — the real, authoritative check still happens inside each Server Action/Route Handler via `requireUser()`.
2. Issuing a long-lived (180-day), `httpOnly` anonymous-draft identity cookie on a signed-out visitor's first `/builder` visit, so an anonymous resume draft has a stable identity before any autosave write occurs. [Verified]

## 7. Known Architectural Caveats

- No CSP or standard security headers (`X-Frame-Options`, `Strict-Transport-Security`, etc.) are configured anywhere in `next.config.ts` or `src/proxy.ts`. [Verified — absence confirmed by full file reads; see `security-and-testing.md`]
- `templateId` has two independently maintained definitions that have drifted: the Mongoose schema enum lists 5 values, while the Zod/application-layer enum lists 16. This does not currently break anything because Mongoose's validators are not enforced on the save path that writes `templateId`, but it is a real inconsistency between the persistence-layer schema and the application's actual template catalog. [Partial — see `database.md` and `evidence.md`]
