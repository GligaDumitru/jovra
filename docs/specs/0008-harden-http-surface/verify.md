# 0008. Verify steps

Owner steps, in order. Each line names the acceptance criterion it proves.

- [x] Vercel project, Settings, Deployment Protection: turn on Protection Bypass for Automation (before the PR preview is built). Done 2026-12-17 by the owner: a secret has to be added and designated as `VERCEL_AUTOMATION_BYPASS_SECRET`, and the preview rebuilt after that. The first preview, built with no secret, failed fast with `render_bypass_missing`, which also proved AC-6 live → AC-5, AC-6, AC-10
- [x] PR preview: export a resume with a photo. The PDF has the photo (passed 2026-12-17 on `jovra-det6hztx8-…vercel.app`) → AC-4, AC-5, AC-10
- [x] PR preview: request a magic link. The email link starts with the preview's deployment host, and it signs you in there (passed 2026-12-17: link on `jovra-9zap22r7j-…vercel.app`, the deployment host, not the branch alias, as the spec expects; signed in there) → AC-4, AC-10
- [x] PR preview runtime logs: no `render_bypass_missing`, no `ip_missing` (passed 2026-12-17: only a `sign_in` line, no warnings or errors) → AC-3, AC-6, AC-10
- [x] PR preview: `curl -sI <preview>/api/users/me` (with the bypass header) returns 404 (passed 2026-12-17: 404 on `jovra-det6hztx8-…vercel.app`, checked by the owner) → AC-1
- [x] After merge, production: a magic link email starts with `APP_URL` (passed 2026-12-17, checked by the owner) → AC-4, AC-10
- [x] Production: `curl -sI https://jovra.gligadumitru.com/` shows `cross-origin-resource-policy: same-origin` and HSTS without `preload` (passed 2026-12-17: `max-age=63072000; includeSubDomains`) → AC-7
- [x] `pnpm audit --prod --audit-level=moderate`: no known vulnerabilities (passed 2026-12-17 on `main` after #219) → AC-9
- [x] Spec 0006 `verify.md`: the photo export step moved back to the preview (2026-12-17) → AC-10

## Commands (added by /develop, 2026-12-17)

- [x] `pnpm vitest run src/app/api/route-methods.test.ts`: passes, and adding `export async function POST` to any `route.ts` under `src/app/api` makes it fail with the 400 and cross site advice (passes 2026-12-17; the guard's own cases, including `export *` and every route file extension, are unit tested) → AC-1, AC-2
- [x] `curl -s -o /dev/null -w "%{http_code}" -X PATCH localhost:3000/api/users/me` returns 404 (checked on production instead, 2026-12-17: 404) → AC-1
- [x] `pnpm knip`: no new findings (its 35 existing findings are all in untouched files, the same list before and after this build) (2026-12-17: the same 35 on 9d30b4a and after #219) → AC-1
- [x] `pnpm vitest run src/lib/rate-limit.test.ts`: `x-real-ip` wins over `x-forwarded-for`; `ip_missing` logs only with `env.VERCEL` set → AC-3
- [x] `pnpm vitest run src/lib/app-url.test.ts src/lib/app-url.guard.test.ts`: preview gives the preview host, production with `VERCEL_URL` still gives `APP_URL`, preview without `VERCEL_URL` gives `APP_URL`, no `env.APP_URL` read outside `env.ts` and `app-url.ts` → AC-4
- [x] `pnpm vitest run src/lib/pdf/render-pdf.test.ts src/lib/pdf/export-guard.test.ts`: bypass sent to the app's own origin on a preview (with and without a cookie), never to the blob host, never outside a preview, never logged; a preview without the secret throws before Chromium launches, logs `render_bypass_missing`, and maps to `export_failed` 500 with the charge kept → AC-5, AC-6
- [x] `pnpm test:e2e e2e/security-headers.spec.ts`: `/`, `/api/auth/session` and `/print/resume` carry the full header set, HSTS without `preload`, CORP `same-origin`, `script-src` exactly `'self' 'unsafe-inline'` (passed in the #219 CI `e2e` job) → AC-7
- [x] CI on the PR: `changes`, `build`, `e2e` and `visual` all pass with `permissions: contents: read` (passed 2026-12-17 on #219) → AC-8
- [x] `pnpm vitest run --coverage` at or above 90/85, `pnpm test:e2e` all green (2026-12-17 on `main` after #219: 2,631 unit tests, 95.73 lines, 91.18 branches; e2e green in the #219 CI) → AC-10
- [x] `pnpm baseline:compare`: only the four bundle rows fail, the same DOMPurify increase spec 0007 recorded and the owner accepted on 2026-12-17 (recorded in the #219 PR body) → AC-10

## Value sourcing checks

- [x] `callerIp()`: send only `x-forwarded-for: 1.2.3.4` next to a platform `x-real-ip`; the rate limit key uses `x-real-ip` (covered by `rate-limit.test.ts`; preview logs had no `ip_missing`) → AC-3
- [x] `appUrl()`: on the PR preview, a verify, reset and magic link email all start with `https://<VERCEL_URL>`; in production, with `VERCEL_URL` also set, they start with `APP_URL` (magic link checked on both by the owner, 2026-12-17; verify and reset share `appUrl()` and its unit tests) → AC-4
- [ ] `metadataBase`: on the PR preview, `og:image` in the page source names the preview host; in production, `APP_URL` → AC-4 (production half passed 2026-12-17: `og:image` is on `jovra.gligadumitru.com`; the preview half was not checked)
- [x] Bypass header: on the PR preview, an export with a photo shows the photo and the runtime logs have no `export_request_blocked`; that the header never reaches the blob host is proven by the `render-pdf.test.ts` leak case → AC-5
