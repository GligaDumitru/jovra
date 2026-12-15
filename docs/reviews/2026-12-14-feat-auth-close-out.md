# Review, feat/auth-close-out, 2026-12-14

**Reviewed by**: Sonnet 5.5 (author model not stated)
**Scope**: 9 files, branch vs main (merge base 1f0375b)
**Verdict**: Approve with nits

## Summary

Slice 5 adds a `beforeSend` filter (`stripPrivateParams`) that removes `token`, `email` and `name` from the address on every Vercel Analytics and Speed Insights event, wraps both components in one client component, adds two auth tests, and steadies three timing-fragile tests. I traced the installed packages (analytics 2.0.1, speed-insights 2.1.1) and the served scripts: the filter is registered before the scripts run and sees every address they send. One residual path (the `Referer` header on the beacon requests for `/link-account`) is not covered by the filter and I could not confirm whether Vercel stores it.

## Minor

### 🟡 `/link-account?email=` still sends the email in the `Referer` of the analytics requests, `next.config.ts:72`

**Problem**: The body of each event is filtered, but the browser also sends the beacon requests (`/_vercel/insights/view`, `/_vercel/speed-insights/vitals`) same-origin with the site policy `strict-origin-when-cross-origin`, which sends the full URL, query included, as `Referer`. Only `/login-link`, `/reset-password` and `/verify-email` get `no-referrer`. `/link-account` takes `email` in its query and renders for the visitor (`/builder/new/finish` redirects server-side, so it never loads the scripts).
**Why it matters**: If Vercel's ingestion reads or stores the request `Referer`, the filter's guarantee ("never record the email") does not hold for that page. I could not tell from the client code whether it does.
**Suggested fix**: Add `/link-account` to the `no-referrer` list in `next.config.ts` (cheap, and consistent with the other three pages), or strip the `email` param from the address once loaded like `useUrlToken` does.

### 🟡 Filter is a denylist with no guard against new parameter names, `src/lib/analytics-url.ts:4`

**Problem**: Any future query parameter that carries personal data is recorded until someone adds it to `PRIVATE_PARAMS`. Nothing ties the list to the parameters the app really puts in addresses.
**Why it matters**: Silent regression the next time a page gets a new param. Today the full set in `src` is: `token`, `email`, `name` (covered); `template`, `step`, `tab`, `registered`, `reset`, `verified`, `error`, `callbackUrl` (set to a bare pathname by `proxy.ts` and the two redirects, no nested query), and `resumeId` (print and export routes only, never a visited page). I found nothing else.
**Suggested fix**: Optional. Note in the comment that new personal params must be added, or keep as is.

## Nits

- ⚪ `src/lib/analytics-url.ts:11`, the hash fragment is not filtered (both scripts send `location.href` with the hash). No page uses a hash today.
- ⚪ `src/components/vercel-insights.test.tsx:15`, mocks both packages, so it proves the prop is passed but not that the packages apply it before the first event. I verified the ordering from source (see below); a package upgrade could change it. Worth a note, not a test.
- ⚪ `e2e/ai-tools.spec.ts:91`, `getByRole("button", { name: "Analyzing…" })` passes trivially if the button never exists, but the name matches `keyword-gap-panel.tsx:74` (loading label), and the next assertion needs the result text, so the check is intact.

## Strengths

- Filter registers before any event: in both packages the `beforeSend` call is queued on `window.va` / `window.si` before the script tag is appended, and the scripts replay that queue before the first pageview (analytics) or before any vital is flushed (speed-insights applies it at flush). So an event queued earlier cannot skip it.
- Both scripts treat `null` as "drop" (`!1===h||null===h` in analytics, `.filter(t=>null!==t)` in speed-insights), so the contract the code relies on is real.
- Other fields are safe: analytics `route`/`path` come from `usePathname` (no query), referrer is sent only when external (`v.includes(location.host)` excludes the app's own pages) and the token pages send no referrer; speed-insights vitals carry `href`, `route`, and an element selector, no query. No custom `track()` calls exist in `src`.
- Dropping an unreadable address loses nothing real: both scripts build the address from `location.href` / `new URL(...)`, always absolute, so `new URL` cannot throw on legitimate events. Failing closed is the right default.
- Moving both components into one client component does not change rendering: they were already client components rendered directly from the server layout, each still wraps itself in its own `Suspense` for `useSearchParams`, and `analytics-url.ts` has no server-only code, so nothing crosses the server/client boundary.
- The new auth tests do bite. Removing the `UserModel.exists` recheck or swallowing its error makes the first one fail (it expects a rejection and no refunds). Replacing `user.provedAt ?? Date.now()` with `Date.now()` makes the second fail (it uses a date 250 ms in the past), and the `not.toHaveProperty("provedAt")` assertion guards against spreading the user into the token.
- Steadied tests still check the same things: the 121-character test still blurs and expects the 120-character message (paste fires the same change), the language test only widens one timeout, and the e2e swap narrows a strict-mode clash caused by the screen reader status text.

## Test coverage

Good for the new logic. `analytics-url.test.ts` covers each token page, email plus name with other params kept, repeated values, the untouched-identity case and the unreadable-address drop; `vercel-insights.test.tsx` covers wiring into both components. Untested: hash fragments and differently cased names (neither is used by the app).

What I ran: `npx tsc --noEmit` (clean) and `npx vitest run` on `analytics-url.test.ts`, `vercel-insights.test.tsx`, `auth.test.ts` (65 passed). What I could not do (told not to): build, e2e, `visual`, `pnpm baseline:compare`, `pnpm knip`, so AC-19's full-suite part and the cacheComponents build behaviour are unconfirmed here. AC-15's token-stripping and `no-referrer` parts were already in place (`use-url-token.ts`, `next.config.ts:74`) and are not changed by this diff.
