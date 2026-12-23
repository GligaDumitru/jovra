<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Stack

- **Language / Runtime**: TypeScript, Node 24 (CI)
- **Framework**: Next.js 16.4 App Router (`cacheComponents` on), React 19.3
- **Key dependencies**: Mongoose 9 (MongoDB Atlas), Auth.js v5 beta, next-intl (en/es/fr/ro), Tailwind 4 + shadcn on Base UI, Zod 4, AI SDK 7 via Vercel AI Gateway, Puppeteer for PDF
- **Package manager**: pnpm 10

## Build approach

Tracer Bullet: each audit section runs end to end (find, fix, verify, test, merge) before the next one starts. See `docs/scope/scope.md`.

## Commands

```bash
pnpm install
pnpm dev
pnpm build
pnpm test            # vitest (unit + component)
pnpm test:e2e        # playwright, see e2e/AGENTS.md
pnpm lint && pnpm format:check && pnpm knip
```

## Rules

- Server only modules import "server-only"; read app config (secrets, URLs, keys) only through `src/lib/env.ts` (Zod validated), not raw `process.env`.
- Mutations are Server Actions in `src/app/actions/`; business logic lives in `src/lib/<area>/service.ts`; Mongoose models in `src/models/`.
- Validate input with the Zod schemas in `src/lib/validations/`; run user HTML through `src/lib/sanitize-html.ts` before storing.
- Stored HTML is cleaned again on every read: a loader in `src/lib/resume/service.ts` that returns resume HTML goes through `sanitizeStoredResume`. HTML fields are capped at `HTML_FIELD_MAX` (20,000) on the server only; `pnpm db:stored-html` (add `--apply` to clean) scans the database (spec 0004).
- Uploads (photo, dashboard import, homepage CV) share one cap, `UPLOAD_MAX_BYTES` (4,000,000) in `src/lib/validations/upload.ts`, and their messages come from the `Uploads` namespace. An imported file goes through `checkImportFile` (`src/lib/import/check-file.ts`: real bytes, the bounded `inspectDocx` zip reader, text limits) before any parser, model call or account claim (spec 0005).
- Every model call (spec 0007) takes its timeout, token cap and `maxRetries: 0` from `src/lib/ai/limits.ts`, is charged first through `chargeAi` (`src/lib/ai/charge.ts`; builder tools on `ai`/`ai-ip`, the signed in import on `upload`), wraps user text in `wrapUntrusted` (`src/lib/ai/prompt.ts`), sends no contact details, and logs failures only through `classifyAiError`. Model output is untrusted: HTML is cleaned on the server, a bullet comes back as plain text.
- Previews render stored HTML through `cleanHtml` / `<CleanHtml>` (DOMPurify in the browser, a pass through on the server). It and `sanitize-html.ts` read one allowlist in `src/lib/html-allowlist.ts`; `clean-html.parity.test.ts` keeps them in step, so change the allowlist there, not in either cleaner.
- Every resume link goes through `safeLinkUrl` (`src/lib/validations/resume.ts`), on import, on every read and in the `db:stored-html` scan. A photo blob is deleted only when no resume row still holds its pathname; `pnpm blob:orphans` (report only, `--apply` to delete) sweeps unused ones daily from `.github/workflows/blob-orphans.yml`. It reads its own two variables, the one script exempt from the `env.ts` rule.
- Build every absolute link and print page URL with `appUrl()` (`src/lib/app-url.ts`), never `env.APP_URL`: a preview uses its own `VERCEL_URL`, production keeps `APP_URL`. `app-url.guard.test.ts` fails on a new `env.APP_URL` read (spec 0008).
- No route handler under `src/app/api` exports `POST`, `PUT`, `PATCH` or `DELETE` except Auth.js; `src/app/api/route-methods.test.ts` enforces it, so a mutation is a Server Action. `callerIp()` reads `x-real-ip` first (spec 0008).
- A Mongoose query sent before `connectToDatabase()` resolves fails at once (`bufferCommands: false`, spec 0009); `src/lib/db.connect-guard.test.ts` checks every query awaits it.
- The share page checks sharing, archive and expiry uncached on every request, then reads through a `"use cache"` read keyed by `updatedAt` (`getSharedResume` in `src/lib/resume/service.ts`); keep the gate outside the cache (spec 0009, AC-7).
- The build loads a server module once for pages and once for route handlers, so module level state is not shared. Keep process wide state on `global`, as `src/lib/db.ts` does.
- Tests sit next to code as `*.test.ts(x)`; node env by default, add `// @vitest-environment jsdom` for components. Coverage gate 90/85.
- Every user facing string goes in `messages/en.json` and the es/fr/ro catalogs; locale comes from the `locale` cookie, not the URL. `catalog-parity.test.ts` checks every key and placeholder in each catalog.
- A Server Action `error` result is catalog text loaded with `getTranslations` inside its error path (never at module load, never inside a `try` around `signIn`/`redirect`); a service refusal is shown by its `code`, not its English `error`. `error-literal.guard.test.ts` fails on a hardcoded message in the action files. Action tests mock translations with `enTranslations` (`src/lib/test/translations.ts`), the real English catalog (spec 0011).
- Resume service callers learn who is calling through `resolveIdentity()`; `readAnonId()` is the one read of the anon draft cookie (`service.anon-cookie.guard.test.ts`). Every resume save action goes through `saveParsed` in `src/app/actions/resume.ts`. `pnpm db:resume-indexes` reports four collections (`resumes`, `exportleases`, `deletedresumeentries`, `ratelimits`); `--apply` builds only the named managed indexes (spec 0011).
- A user facing Zod message in `src/lib/validations/` is a `Validation` key from `validationMessage` (`textMax:<max>` carries its number), shown through `fieldError` (`src/lib/i18n/field-error.ts`), never English; `field-error.test.ts` checks every emitted key is in `messages/en.json` (spec 0012).
- Builder inputs bound with `register` carry `defaultValue` from the saved values, so the server HTML shows them; `ReadyFieldset` (`useHydrated`) keeps the header and forms disabled until startup, then sets `data-builder-ready`. List forms share `useEntryList` and `RemovedEntryRow`. `vitest.setup.ts` stubs `IntersectionObserver` as always on screen, so a test of the lazy dashboard card installs its own (spec 0012).
- UI tokens and type follow `docs/design-system.md`; resume documents stay paper white regardless of theme.
- Pre commit runs lint-staged (eslint --fix, prettier). CI runs lint, format check, `pnpm audit --prod`, tests, build, e2e.

## Context files

- [src/lib/pdf/AGENTS.md](src/lib/pdf/AGENTS.md): PDF export through headless Chromium, print pages, SSRF allowlist, deploy bundling gotchas
- [src/lib/auth/AGENTS.md](src/lib/auth/AGENTS.md): Auth.js providers, `requireUser` as the real check, anon draft visitors, token hashing
- [e2e/AGENTS.md](e2e/AGENTS.md): Playwright against a production build, separate e2e database, per spec test users

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
