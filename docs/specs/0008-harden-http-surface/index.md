# 0008. Harden the HTTP surface, config and dependencies

**Date**: 2026-12-17
**Status**: In Progress

## Summary

This closes audit section 8. It removes the one JSON route that nothing calls (`PATCH /api/users/me`), which closes H-4 and H-5, and adds a test so a new unguarded write route cannot slip in. It makes the caller address read match what Vercel guarantees and logs it when the address is missing (H-8). On a preview deployment, the app now uses that deployment's own address for email links and the PDF print page. Headless Chromium gets past preview protection with Vercel's automation bypass header. Two small header changes, a read only CI token, and fuller header tests finish the section.

## Requirements

**User stories**:

- As the owner, I want every write route to refuse bad JSON and cross site calls, so no forgotten endpoint is a way in.
- As the owner, I want rate limits keyed on an address the client cannot choose, and to hear about it if the address ever goes missing.
- As the owner testing a pull request, I want sign in links and PDF export on a preview to use that preview, so I can check a change before it reaches production.

**Acceptance criteria**:

- **AC-1**: `src/app/api/users/me/route.ts` is deleted. `GET` and `PATCH /api/users/me` return 404. The comments that name the route (`src/lib/validations/auth.ts` above `updateUserSchema`, `src/app/actions/auth.ts` above the account update action) are updated to name only the account action. `getProfile` and `updateProfile` stay (the account page and action use them). `pnpm knip` is clean. Closes H-4 and H-5.
- **AC-2**: A unit test, `src/app/api/route-methods.test.ts`, finds every `route.ts` under `src/app/api` and fails when one exports `POST`, `PUT`, `PATCH` or `DELETE` and is not on its allowlist. It reads each file's source and matches both export forms: `export (async )?function (POST|PUT|PATCH|DELETE)` and a `const` export that names one of them, including the destructured re-export Auth.js uses (`export const { GET, POST } = handlers`). A pinning case proves the Auth.js file is detected, so its allowlist entry can never pass by accident. The allowlist holds only `auth/[...nextauth]` (Auth.js runs its own CSRF check). The failure message says that a new write route needs a `try/catch` around `request.json()` that answers 400, plus the `isCrossSiteRequest` check from `src/lib/pdf/export-guard.ts`, and then an allowlist entry with a one line reason.
- **AC-3**: `callerIp()` in `src/lib/rate-limit.ts` reads `x-real-ip` first, then the leftmost `x-forwarded-for` entry, else returns `"unknown"`. The comment above it says why both are trusted: Vercel sets them and overwrites any value the client sent. When it returns `"unknown"` and `env.VERCEL` is set, it logs `{ event: "ip_missing" }` through `logSecurityEvent` (a new member of `SecurityEvent`). Off Vercel (local runs, e2e) it logs nothing. `callerIp()` runs several times in one request (consume, refund, peek, the email source), so one request can log several lines; that is accepted, because on Vercel the event should never fire at all, and a per request dedupe is not worth building. The shared `ip:unknown` key stays (it fails closed), and `chargeAi` keeps skipping the address charge on `"unknown"` (spec 0007, AC-2). Tests in `src/lib/rate-limit.test.ts`: the existing leftmost `x-forwarded-for` test stays as the "no `x-real-ip`" case; new cases cover `x-real-ip` winning over `x-forwarded-for`, and the `"unknown"` fallback logging only with `env.VERCEL` mocked (spy on `logSecurityEvent`). The e2e suite sends only `x-forwarded-for`, so it still keys on that. Closes H-8.
- **AC-4**: A new `appUrl()` in `src/lib/app-url.ts` (`server-only`) returns `https://${env.VERCEL_URL}` when `env.VERCEL_ENV === "preview"` and `VERCEL_URL` is set, and `env.APP_URL` in every other case (production, development, CI, e2e). `env.ts` gains optional `VERCEL_ENV` (`"production" | "preview" | "development"`) and `VERCEL_URL`, validated as a bare host with the same kind of pattern `BLOB_PUBLIC_HOSTNAME` uses (`^[a-z0-9.-]+$`, no scheme, no slash), so a malformed value fails at boot instead of crashing `new URL()` in `layout.tsx`. Every current `env.APP_URL` read (8 in all) switches to `appUrl()`: the four links in `src/lib/auth/service.ts` (verify, reset, password changed, magic link), the GitHub linked mail in `src/lib/auth/github.ts`, both print URLs in `src/app/api/resumes/export/route.ts` and `export-cover-letter/route.ts`, and `metadataBase` in `src/app/layout.tsx`. The `EMAIL_TRANSPORT=noop` guard in `env.ts` keeps reading `APP_URL`. Tests: preview gives the preview host; production with `VERCEL_URL` set still gives `APP_URL`; preview without `VERCEL_URL` gives `APP_URL`. `metadataBase` is computed at module load; Vercel provides `VERCEL_ENV` and `VERCEL_URL` at build time too, so a preview build gets the preview host, and a build without them (CI `next build`) gets `APP_URL`. A guard test, `src/lib/app-url.guard.test.ts`, reads every `src/**/*.{ts,tsx}` file and fails on a match of `env\.APP_URL` outside `env.ts`, `app-url.ts` and `*.test.*` files (tests mock `env` with `APP_URL`; comments that say `APP_URL` without `env.` do not match).
- **AC-5**: On a preview (`env.VERCEL_ENV === "preview"`), when `env.VERCEL_AUTOMATION_BYPASS_SECRET` is set, `render-pdf.ts` adds `x-vercel-protection-bypass: <secret>` to every request that `isSameOriginRequest` matches. The request handler builds one header object for a same origin request: it adds the cookie when `cookieHeader` is set and the bypass when on a preview with the secret, each on its own, and calls `request.continue({ headers })` once if either was added (plain `request.continue()` otherwise). So the bypass never depends on a cookie being present. It never sends the header to the blob host or any other origin, never sends it outside a preview, and never logs the secret. `env.ts` gains `VERCEL_AUTOMATION_BYPASS_SECRET` as optional. Tests pin all four conditions, plus the bypass sent on a same origin request with no cookie.
- **AC-6**: On a preview with no bypass secret, the export fails fast. At the top of `renderPdf`, before Chromium launches, it logs `{ event: "render_bypass_missing", format }` (a new `SecurityEvent` member; `format` is the `ExportLogFormat` the other export events carry; no URL) and throws `RenderBypassMissingError`. `runExport` maps it like any render error: `export_failed` with `reason: "error"` and `error: "RenderBypassMissingError"`, a 500, charge kept, lease and render slot released. Otherwise the SSO login page would load with a 401, and the export would only fail at the selector wait or the 45 second deadline. No other page or route checks the secret, and the preview boots normally.
- **AC-7**: Headers in `next.config.ts`: `Cross-Origin-Resource-Policy: same-origin` is added to the site wide set, and HSTS becomes `max-age=63072000; includeSubDomains` (no `preload`). The CSP is unchanged, and it has no `report-uri` or `report-to`. `e2e/security-headers.spec.ts` asserts the full site wide set (CSP, HSTS without `preload`, nosniff, `X-Frame-Options`, Referrer-Policy, Permissions-Policy, COOP, CORP) on `/`, on one `/api/` response (`GET /api/auth/session`, which charges no budget), and on `/print/resume`. It checks headers only, not status, on those two: signed out, `/print/resume` answers 404 (no resume, `notFound()`) and the session endpoint answers 200 with `null`, and both still carry the headers. It splits the CSP on `;`, finds the `script-src` directive, and asserts its trimmed value is exactly `script-src 'self' 'unsafe-inline'`, so a change to that accepted risk (spec 0004) fails the test on purpose. The builder still logs no CSP violation (existing test).
- **AC-8**: `.github/workflows/ci.yml` has a top level `permissions: contents: read`, and every job (`changes`, `build`, `e2e`, `visual`) still passes on the pull request.
- **AC-9**: `pnpm audit --prod --audit-level=moderate` reports no known vulnerabilities at close out (it did on 2026-12-17). The CI step and Dependabot stay as they are.
- **AC-10**: Close out. Full unit and e2e suites pass, coverage stays at or above the gate, and `pnpm baseline:compare` and the visual job show no change. The owner turns on Protection Bypass for Automation in the Vercel project (Settings, Deployment Protection) before the PR preview is built. Then, on the PR preview: (a) a resume export with a photo produces a PDF with the photo (the spec 0006 `verify.md` step moves back to the preview); (b) a magic link email points at the preview host and signs in there; (c) the runtime logs show no `render_bypass_missing`. Production still sends links that start with `APP_URL`.

## Decision

**Chosen option**: delete the unused route, add a write route guard test, read the caller address the way Vercel guarantees and log when it is missing, use one `appUrl()` that names the preview on a preview, and pass preview protection with Vercel's automation bypass header sent only to the app's own origin.

## Feature design

**Data model**: no change. Nothing is stored. `RateLimit` keys keep their `ip:<address>` shape.

**API surface** (route handlers after this spec):

| Route                                                       | Method     | Auth                   | Cross site check                 | Bad body | Change                                                            |
| ----------------------------------------------------------- | ---------- | ---------------------- | -------------------------------- | -------- | ----------------------------------------------------------------- |
| `/api/users/me`                                             | GET, PATCH | n/a                    | n/a                              | n/a      | deleted, 404 (AC-1)                                               |
| `/api/auth/[...nextauth]`                                   | GET, POST  | Auth.js                | Auth.js CSRF token               | Auth.js  | allowlisted in the guard test (AC-2)                              |
| `/api/auth/login-link`                                      | GET        | none, redirect only    | n/a                              | n/a      | none                                                              |
| `/api/auth/verify-email`                                    | GET        | none, redirect only    | n/a                              | n/a      | none                                                              |
| `/api/resumes/export`, `export-cover-letter`, `export-docx` | GET        | session or anon cookie | `isCrossSiteRequest` (spec 0006) | n/a      | print URL from `appUrl()` (AC-4); bypass header on preview (AC-5) |

Server Actions keep Next's built in Origin and Host check. `serverActions.allowedOrigins` stays unset.

**Value sourcing**:

| Action         | Value                       | Source                                                                                                                  |
| -------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `callerIp()`   | caller address              | `x-real-ip` header, else leftmost `x-forwarded-for` (both set by Vercel), else `"unknown"`                              |
| `callerIp()`   | whether to log `ip_missing` | `env.VERCEL` (set by the platform)                                                                                      |
| `appUrl()`     | the app's base URL          | `env.VERCEL_ENV` and `env.VERCEL_URL` (Vercel system env vars) on a preview, else `env.APP_URL`                         |
| `renderPdf()`  | bypass header value         | `env.VERCEL_AUTOMATION_BYPASS_SECRET` (a Vercel system env var once the setting is on)                                  |
| `renderPdf()`  | which requests get it       | `isSameOriginRequest(requestUrl, pageOrigin)`, where `pageOrigin` comes from the print URL, which comes from `appUrl()` |
| Email links    | link host                   | `appUrl()` at send time                                                                                                 |
| `metadataBase` | OG and canonical base       | `appUrl()` at module load (the env is fixed per deployment)                                                             |

**Key invariants**:

- Production never builds a URL from `VERCEL_URL`. Only `VERCEL_ENV === "preview"` switches the base.
- The bypass secret leaves the server only as a request header from Chromium to the deployment's own origin.
- No route handler takes a write method without being on the guard test's allowlist with a reason.
- The CSP `script-src` is pinned by a test; changing it is a deliberate spec change.

**Security model**: nothing new is exposed. Deleting `/api/users/me` removes an authenticated surface. The bypass secret lets a request skip SSO protection on previews only, and it lives in Vercel's env alone (never in the repo, never in GitHub). Previews share the production database (`jovra_preprod`), so the preview stays behind SSO: anyone who opens it still needs a Vercel login on the team.

**Configuration required** (all set by the platform; nothing is typed in by hand):

- `VERCEL_ENV`, `VERCEL_URL`: Vercel system env vars, read through `env.ts`, optional.
- `VERCEL_AUTOMATION_BYPASS_SECRET`: appears once the owner turns on Protection Bypass for Automation. Optional in `env.ts`. Owner action in AC-10.

**Critical test scenarios**:

- Happy path: on a preview, export with a photo renders through the preview's own print page with the bypass header, verifies **AC-4**, **AC-5**, **AC-10**.
- Failure: preview without the secret, export fails fast (no Chromium launch) as `export_failed` and logs `render_bypass_missing`, verifies **AC-6**.
- Spoofing: a client sending `x-forwarded-for: 1.2.3.4` next to the platform's `x-real-ip` is keyed on `x-real-ip`, verifies **AC-3**.
- Leak: the bypass header never reaches the blob host and never appears in production, verifies **AC-5**.
- Regression guard: adding a `POST` export to a new `route.ts` fails `route-methods.test.ts`, verifies **AC-2**.
- Production: with `VERCEL_ENV=production` and `VERCEL_URL` set, links still start with `APP_URL`, verifies **AC-4**.

## Build plan

Tracer Bullet: the preview thread goes first because it is the only change that touches a live user flow. It is then proven on the real PR preview before the smaller pieces ride along.

1. Preview thread end to end: `env.ts` fields (`VERCEL_ENV`, `VERCEL_URL`, `VERCEL_AUTOMATION_BYPASS_SECRET`), `appUrl()` with its tests, both print URLs switched, the bypass header and `render_bypass_missing` in `render-pdf.ts` with tests. Satisfies **AC-4**, **AC-5**, **AC-6**.
2. Remaining `APP_URL` reads: the email links, the GitHub mail, `metadataBase`, plus the `env.APP_URL` guard test. Satisfies **AC-4**.
3. Remove `/api/users/me`, update the two comments, add `route-methods.test.ts`, run knip. Satisfies **AC-1**, **AC-2**.
4. `callerIp()` read order, the `ip_missing` event and its tests, the comment rewrite. Satisfies **AC-3**.
5. Headers: CORP added, `preload` dropped, e2e header spec widened to `/api/` and `/print/resume` with the pinned `script-src`. Satisfies **AC-7**.
6. CI read only token. Satisfies **AC-8**.
7. Close out: owner turns on the automation bypass, full suites, baseline compare, `pnpm audit --prod`, the preview checks in `verify.md`, and the spec 0006 photo export step moved back to the preview. Satisfies **AC-9**, **AC-10**.

## Consequences

**Positive**:

- No JSON write route is left, and the guard test keeps it that way.
- Previews become a real test bed for sign in mail and PDF export.
- A platform change that drops the client address shows up as a log line instead of silent shared budgets.

**Negative / tradeoffs**:

- A preview magic link opens the deployment URL (`VERCEL_URL`), not the branch alias the tester started on. The tester signs in on a second host and needs Vercel SSO there too.
- Every push makes a new `VERCEL_URL`, so a preview email link points at the deployment that sent it, not the newest one.
- The bypass secret is a credential: anyone who holds it can reach every preview. It is rotated in the Vercel dashboard if it leaks.
- CORP `same-origin` stops any other site from embedding this app's images or files. Nothing does today; a future email image or embed widget would need an exception.
- Dropping `preload` means the domain can never go on the browser preload list from this header. It could not before either, since it is a subdomain.

**Neutral**:

- The `ip:unknown` shared bucket stays on purpose (fail closed). The new log is the only change in behavior.
- `pnpm audit` and Dependabot need no change. Today's clean result is the record.

## Follow-up

- [ ] Move the spec 0006 `verify.md` photo export step back to the preview at close out (AC-10).
- [ ] GitHub sign in still cannot be tested on previews (its callback address is not registered). Out of scope; test it on localhost.
- [ ] If CSP reporting is ever wanted, it needs its own route designed with the AC-2 guard (size cap, rate limit, log only).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
