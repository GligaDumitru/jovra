# 0008. Rationale: harden the HTTP surface, config and dependencies

## Context

Audit section 8 covers what the app exposes over HTTP outside the features already hardened in sections 2 to 7: route handlers, response headers, how the caller's address is read for rate limits, how config reaches the code, CI and dependencies. It carries three open hardening items from the November 2026 audit (H-4, H-5, H-8), plus the preview `APP_URL` gap found in section 6.

The app runs on Vercel (Fluid Compute, Node). Previews have SSO protection on every host except the custom domain (`all_except_custom_domains`), and they share the production database (`jovra_preprod`). The Preview environment's `APP_URL` is the production domain, so every link built from it on a preview (verify, reset, magic link, the PDF print page) points at production. Headless Chromium then opens production's print page with a session production does not accept, and a preview export ends as `export_failed` or a timeout. The section 6 photo export check had to run on production for that reason.

Rate limits in auth, AI, upload and export all key anonymous callers on `callerIp()`. Every refusal past a limit is a cost or abuse ceiling, so the address must be one the client cannot pick, and a missing address must not quietly turn into one budget shared by everyone.

### Findings (read 2026-12-17 from `main` at 9d30b4a)

| #       | Finding                                                                                                          | Where                                                                 | Severity                                             |
| ------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------- |
| H-4     | `request.json()` outside `try`, bad JSON gives 500                                                               | `src/app/api/users/me/route.ts` PATCH                                 | Low                                                  |
| H-5     | Cross site POST reaches a JSON write route                                                                       | same route; the export routes are GET with `isCrossSiteRequest`       | Low (session cookie is `SameSite=Lax`)               |
| (new)   | `/api/users/me` has no caller: the account page saves through a Server Action (`src/app/actions/auth.ts`)        | same route                                                            | Info, the root of H-4 and H-5                        |
| H-8     | `callerIp()` trusts the leftmost `x-forwarded-for`; `"unknown"` shares one bucket                                | `src/lib/rate-limit.ts`                                               | Low on Vercel (the platform overwrites both headers) |
| Preview | Every `env.APP_URL` read names production on a preview (8 reads)                                                 | `src/lib/auth/service.ts`, `github.ts`, both PDF routes, `layout.tsx` | Medium for testing, none for users                   |
| Preview | Headless Chromium cannot pass preview SSO protection once it targets the preview                                 | `src/lib/pdf/render-pdf.ts`                                           | Blocks the preview fix                               |
| Headers | HSTS `preload` on a subdomain does nothing (the preload list takes only registrable domains)                     | `next.config.ts`                                                      | Info                                                 |
| Headers | No `Cross-Origin-Resource-Policy`                                                                                | `next.config.ts`                                                      | Low                                                  |
| Headers | e2e does not check COOP, the exact `script-src`, API routes or print pages                                       | `e2e/security-headers.spec.ts`                                        | Coverage gap                                         |
| CI      | `ci.yml` has no `permissions:`, so its token gets the repository default                                         | `.github/workflows/ci.yml`                                            | Low                                                  |
| Deps    | `pnpm audit --prod` clean; CI gate at moderate; Dependabot weekly (npm) and monthly (actions)                    | `ci.yml`, `.github/dependabot.yml`                                    | Clean                                                |
| Config  | Only `NODE_ENV` is read raw (`src/proxy.ts`, `src/app/dev/margins-panel`); everything else goes through `env.ts` |                                                                       | Clean                                                |
| Headers | `X-Powered-By` is not sent in production (checked live)                                                          |                                                                       | Clean                                                |

## Options considered

### `/api/users/me` (H-4, H-5)

1. **Delete it.** Nothing calls it. Pros: closes both items with less code. Cons: a future client would rebuild it.
2. **Keep and harden it** (try/catch to 400, JSON content type, `isCrossSiteRequest`). Pros: the route stays ready. Cons: it hardens code that has no user and keeps a second write path for the profile next to the Server Action.
3. **Keep GET only.** Pros: removes the risky half. Cons: still unused code.

### Caller address (H-8)

1. **Vercel's headers, log when missing.** `x-real-ip`, then leftmost `x-forwarded-for`; `ip_missing` on Vercel. Pros: matches the platform's guarantee and adds a signal. Cons: still trusts a header off Vercel (local and e2e only).
2. **Same read, refuse when missing.** Pros: strictest. Cons: if the platform ever drops the header, every limited action fails for every user.
3. **Accept as is.** Pros: no change. Cons: no signal if the guarantee breaks, and the comment keeps claiming leftmost is safe without saying why.

### Preview address

1. **`VERCEL_URL` everywhere on a preview.** Pros: one rule; the print page and emails hit the same deployment. Cons: email links name the deployment host, not the branch alias.
2. **Branch URL for emails, `VERCEL_URL` for the print page.** Pros: email links survive later pushes. Cons: two rules, and a link can land on a newer build than the one being tested.
3. **Print page only.** Pros: smallest change. Cons: preview emails keep pointing at production, half the gap stays.

### Passing preview protection

1. **Protection Bypass for Automation header.** Pros: previews stay protected; the secret is managed by Vercel; it is sent only to the app's own origin. Cons: a credential to guard and rotate.
2. **Forward the `_vercel_jwt` cookie.** Pros: no new setting. Cons: puts a Vercel login token into Chromium and widens the render cookie allowlist from spec 0006.
3. **Turn off preview protection.** Pros: simplest. Cons: previews that share the production database become public.

### Headers, CSP reporting, CI, audit

- **CORP `same-origin`** chosen: no cross origin consumer exists. **Drop `preload`**: it promises nothing on a subdomain. **`Cache-Control: no-store` on `/api/*`** not chosen: no JSON read route returns private data after the deletion.
- **CSP reporting** not added: a report endpoint is a new unauthenticated POST taking untrusted JSON, the exact surface this section removes. The e2e violation test already catches a breaking policy.
- **CI**: read only token chosen. Pinning actions to SHAs not chosen; tags are kept and Dependabot updates them monthly.
- **Audit**: the moderate production gate stays. A dev dependency gate would block unrelated PRs on build tool noise.

## Rationale

The cheapest secure route is one that does not exist. `/api/users/me` has had no caller since the account page moved to a Server Action, so deleting it closes H-4 and H-5 with less code than hardening it. The guard test turns the lesson into a rule, because the next JSON write route is where H-4 and H-5 would come back.

For H-8, the real guarantee comes from the platform: Vercel sets `x-real-ip` and `x-forwarded-for` and overwrites what the client sends. Reading `x-real-ip` first makes the code say that out loud. Keeping the shared `unknown` key fails closed (the limit still applies), and refusing outright would turn a platform hiccup into an outage. The log line is what was missing: today the guarantee could break silently.

For previews, one `appUrl()` rule keeps the PDF print page and the emails on the deployment under test, which is the point of a preview. Production never reads `VERCEL_URL`, so the change cannot move a production link. Previews share the production database, so turning protection off was never an option. Between the two ways through it, the bypass header keeps spec 0006's render cookie allowlist exactly as it is and adds only a header that Vercel itself manages.
