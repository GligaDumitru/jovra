# End to end tests (Playwright)

## Overview

Playwright specs that drive a real production build of the app against a real MongoDB. They own the coverage that unit tests skip on purpose: page and route wiring, PDF export, security headers, rate limits.

## Key files

| File                      | Owns                                                     |
| ------------------------- | -------------------------------------------------------- |
| `../playwright.config.ts` | Projects, web server, env passed to the app              |
| `env.ts`                  | Port (3100), base URL, e2e Mongo URI, seeded test users  |
| `global-setup.ts`         | Resets and seeds the e2e database before each run        |
| `mongo-uri.ts`            | Derives a `jovra_e2e` database URI from the main one     |
| `run-filtered-server.mjs` | Runs `next start` and filters known, expected error logs |
| `fixtures/`               | Shared test fixtures                                     |

## Commands

```bash
pnpm test:e2e      # builds, starts on port 3100, runs all specs
pnpm test:e2e:ui   # Playwright UI mode
```

## Conventions

- `*.mobile.spec.ts` runs only in the `mobile` project (Pixel 7, Chromium); every other spec runs only on desktop Chromium.
- Each spec file that mutates resume data uses its own seeded account from `env.ts`, so parallel runs never share a document.
- A spec that interacts with the builder or cover letter waits for `[data-builder-ready]` first, not `networkidle`: the form stays disabled until startup ends (spec 0012, AC-6).
- Tests always run against `pnpm build` + `next start`, never `next dev`: past production only bugs (Chromium bundling, jsdom under Turbopack) only showed up in a real build.

## Gotchas

- `github-sign-in.spec.ts` starts its own server on port 3101, on the same build, with GitHub replaced by `fixtures/github-stub.mjs`.
- Specs about account state use `fixtures/accounts.ts`, which makes a new account per test straight in the e2e database.
- Locally the config loads `.env.local` itself and prefers `E2E_MONGODB_URI`; it never uses the main app database. CI uses a `mongo:8` service container on `ubuntu-22.04` (newer kernels stop mongod from starting).
- The web server runs with `EMAIL_TRANSPORT=noop` so specs do not spend real Resend quota; `src/lib/env.ts` refuses `noop` outside localhost.
- A local server is reused when already running (`reuseExistingServer`), so rebuild after code changes.
- A spec that runs a node script (like `stored-html-script.spec.ts`) passes it `serverEnv` from `server-env.ts`: CI has no `.env.local`, so the script would miss variables such as `APP_URL`.
- One account may hold only one PDF export at a time (spec 0006), so specs that export PDFs as the same user run `serial`, or a parallel one gets 409. `export-guard.spec.ts` gives each test its own anon id and address so budgets and leases never collide.
- `run-filtered-server.mjs` passes output on block by block (at each blank line), so a one line log such as a security event shows only when a later block arrives or the server exits. Start `next start` yourself to watch those lines live.
- The photo test uploads to the production Blob store but records the photo only in `jovra_e2e`, so the daily orphan sweep deletes any photo a run leaves behind after 24 hours.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
