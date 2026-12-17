# Review, feat/security-http-surface, 2026-12-17

**Reviewed by**: review subagent (author on a different model)
**Scope**: 33 files, branch vs main
**Verdict**: Approve with nits

## Summary

The change deletes the unused PATCH and GET /api/users/me route, adds a guard test for write routes, reads the caller IP from x-real-ip first, adds one appUrl() helper so previews name themselves, sends Vercel's bypass header only to the app's own origin during PDF export, and tightens headers and the CI token. It matches spec 0008 closely. I found no blockers or majors. The remaining points are small edge cases and test reach.

## Minor

### 🟡 Write route guard only scans files named route.ts, `src/app/api/route-methods.test.ts:35`

**Problem**: routeFiles() matches only `route.ts`. A route written as `route.tsx`, `route.js` or `route.mjs` would never be scanned. The export detection also misses `export * from "./handlers"` and `export default`.
**Why it matters**: The test exists so a forgotten write route cannot slip in. A different extension is an easy way past it, though unlikely in a TypeScript repo.
**Suggested fix**: Match `route.(ts|tsx|js|jsx|mjs)`, and add a case for `export *` re-exports, or fail on any route file that uses it.

### 🟡 Bypass secret can go to the APP_URL origin when VERCEL_URL is missing, `src/lib/pdf/render-pdf.ts:172`

**Problem**: The preview check only needs VERCEL_ENV to be preview and the secret to be set. If VERCEL_URL were ever absent, appUrl() falls back to APP_URL, so the print origin is production and the secret would be sent there.
**Why it matters**: Vercel always sets VERCEL_URL, so this is unlikely. The secret only reaches the app's own domain, and it is the same project. It breaks the stated invariant that the secret goes only to the deployment's own origin.
**Suggested fix**: Also refuse (or skip the header) when the print origin is not the VERCEL_URL host. A one line check and one test would pin it.

## Nits

- ⚪ `src/lib/rate-limit.ts:158`, ip_missing can log several lines per request. The spec accepts this, so only note it if log volume ever matters.
- ⚪ `e2e/fixtures/render-lockdown.ts:96`, the new required `logFormat` is a dummy value here; a comment saying so would help the next reader.

## Strengths

- Deleting the route removes real attack surface, and the guard test has a pinning case so the Auth.js allowlist entry cannot pass by accident, plus a stale entry check.
- The bypass header is built per request from one header set, never depends on a cookie, never goes to the blob host, and is not sent outside a preview.
- appUrl() keeps production on APP_URL, and a second guard test fails any new `env.APP_URL` read.
- env.ts validates VERCEL_URL as a bare host, so a bad value fails at boot.
- Fail fast on a missing preview secret happens before Chromium launches, with a log line that carries no secret or URL.
- Rate limit and render tests cover the spoofing, fallback and Vercel only logging cases.

## Test coverage

Good. appUrl, callerIp (x-real-ip wins, fallback, ip_missing only on Vercel), renderPdf bypass conditions, the write route guard and the full header set on a page, an API route and the print page are all covered. The e2e header spec pins `script-src` exactly. Nothing new is untested that matters. The only gap is the VERCEL_URL missing case noted above.
