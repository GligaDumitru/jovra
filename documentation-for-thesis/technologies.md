# Technologies and Their Actual Roles

> Status key: **[Verified]** / **[Partial]** / **[Unverified]** — see `overview.md`. "Actual role" means confirmed by grepping for real import/usage sites in the source, not assumed from the package name.

## Frontend

| Technology                     | Actual role                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Next.js 16** (App Router)    | Core framework — routing, Server Components, Server Actions, Partial Prerendering                                                                       |
| **React 19**                   | UI rendering                                                                                                                                            |
| **TypeScript** (strict mode)   | Language for the entire codebase                                                                                                                        |
| **Tailwind CSS v4**            | Styling                                                                                                                                                 |
| **Base UI** (`@base-ui/react`) | Headless primitive components (Select, Checkbox, Dialog, Sheet, Toast, Toggle, Button) styled locally via `class-variance-authority` + `tailwind-merge` |
| **lucide-react**               | Icon set                                                                                                                                                |
| **react-hook-form** + **Zod**  | Form state management and schema validation, used together across essentially every form (auth forms, every builder section form, account settings)     |
| **TipTap** (ProseMirror)       | Rich-text editing for cover-letter body and work/education description fields                                                                           |
| **@dnd-kit**                   | Drag-and-drop for section and entry reordering                                                                                                          |
| **react-easy-crop**            | Client-side photo cropping UI                                                                                                                           |
| **next-intl**                  | Internationalization (cookie-based locale, not URL-prefix routing)                                                                                      |
| **next-themes**                | Light/dark theme switching                                                                                                                              |

## Backend

| Technology                                                                | Actual role                                                                                                                                                       |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Next.js Server Actions / Route Handlers**                               | All server-side logic — there is no separate backend service                                                                                                      |
| **NextAuth v5 (beta)**                                                    | Authentication — GitHub OAuth plus three distinct Credentials providers (password, magic login-link, an internal onboarding-claim provider); JWT session strategy |
| **Mongoose**                                                              | MongoDB ODM — see `database.md`                                                                                                                                   |
| **bcryptjs**                                                              | Password hashing (12 salt rounds)                                                                                                                                 |
| **Puppeteer** (local) / **puppeteer-core + @sparticuz/chromium** (Vercel) | Headless-Chrome PDF generation, branching on the deployment environment                                                                                           |
| **docx** (npm package)                                                    | DOCX file generation — an entirely independent renderer from the HTML/CSS templates, building its own document object model                                       |
| **mammoth**                                                               | Extracts plain text from uploaded `.docx` files for AI-based import                                                                                               |
| **Vercel AI SDK** (`ai` package)                                          | AI feature integration, routed through Vercel AI Gateway                                                                                                          |
| **Resend**                                                                | Transactional email (password reset, email verification, magic login links)                                                                                       |
| **@vercel/blob**                                                          | Photo storage                                                                                                                                                     |
| **sharp**                                                                 | Server-side image processing for uploaded photos                                                                                                                  |
| **sanitize-html**                                                         | XSS protection — strips disallowed tags/attributes from rich-text HTML before it is persisted                                                                     |
| **server-only**                                                           | Build-time guard preventing server-only modules from being bundled into client code                                                                               |

## Database

| Technology   | Actual role                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------- |
| **MongoDB**  | Sole datastore for the entire application — users, resumes, and a deletion-tombstone collection |
| **Mongoose** | Schema definition, validation (partial — see `database.md`), and query layer over MongoDB       |

## Testing and Tooling

| Technology                                                               | Actual role                                                                                                          |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **Vitest**                                                               | Unit/component test runner, with a configured coverage threshold (90% lines/statements, 85% branches, 90% functions) |
| **Testing Library** (`@testing-library/react`, `jest-dom`, `user-event`) | Component testing utilities                                                                                          |
| **Playwright**                                                           | End-to-end testing, run against a production build rather than the dev server                                        |
| **ESLint + Prettier**                                                    | Linting and formatting, enforced via Husky/lint-staged pre-commit hooks                                              |
| **Knip**                                                                 | Dead-code/unused-dependency detection (configured; not independently run as part of this review)                     |

## Deployment / Platform

| Technology                                        | Actual role                                                                                                |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Vercel**                                        | Hosting platform — the application contains multiple Vercel-specific code paths (see `architecture.md` §1) |
| **@vercel/analytics**, **@vercel/speed-insights** | Platform telemetry, mounted in the root layout                                                             |
| **GitHub Actions**                                | CI pipeline (`.github/workflows/ci.yml`) — see `security-and-testing.md` for pipeline detail               |

## Notable Absences

No technology for the following was found in the codebase, confirmed by direct search rather than assumed:

- No dedicated rate-limiting library or middleware.
- No Content-Security-Policy or security-header configuration.
- No global client-side state management library (Redux/Zustand/etc.) — state is handled via local component state and two small React Context providers.
