# 0006. Rationale: harden the export pipeline

## Context

PDF export launches a headless Chromium on the server, which loads this app's own print page (`/print/resume` or `/print/cover-letter`) with the caller's cookies and prints it. DOCX export is built in process with the `docx` library. Both are reachable by anonymous visitors through the anon draft cookie. Each Chromium is seconds of CPU and a few hundred MB of memory on a Vercel function, so this is the most expensive thing an anonymous caller can trigger.

Specs 0002 to 0005 already put an hourly budget on export (`export`, 30 per hour per caller), a request allowlist on the browser (own origin plus the Blob host), per request cookies on same origin requests only, and step timeouts. This section checks what is left.

### Findings (read from the code on 2026-12-16)

| #   | Finding                                                                                                                                                                                                   | Where                                              | Severity        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------- |
| F1  | No limit on exports running at once: one caller can start all 30 hourly exports in parallel, 30 Chromium processes.                                                                                       | `export/route.ts`, `rate-limit.ts`                 | High            |
| F2  | No overall deadline: browser launch is unbounded, the steps add up to about 60 seconds, `browser.close()` is unbounded, routes set no `maxDuration` (platform default 300 s).                             | `render-pdf.ts`                                    | Medium          |
| F3  | Export is a GET with Lax cookies, so another site can open it in a user's browser: it spends their budget and sets their export stamp.                                                                    | all three routes                                   | Medium          |
| F4  | The budget is charged before any check: a 404 still costs one export. DOCX (cheap) shares the Chromium budget.                                                                                            | all three routes                                   | Low             |
| F5  | The whole `Cookie` header is forwarded to the print page (same origin only). Any cookie added later rides along.                                                                                          | `export/route.ts`, `render-pdf.ts`                 | Low             |
| F6  | Request interception does not cover new targets (popups), WebSockets or service workers; dialogs and downloads are not refused. Content is sanitized and same origin, so this is depth, not an open hole. | `render-pdf.ts`                                    | Low             |
| F7  | A render error is an unlogged 500; the blocked request log prints the full URL.                                                                                                                           | `render-pdf.ts`, routes                            | Low             |
| F8  | Every failure shows one toast with a hardcoded English title; the cover letter message is hardcoded English.                                                                                              | `use-export-download.ts`, `cover-letter-shell.tsx` | Low (i18n rule) |
| F9  | Print pages have no `noindex`. They render only the caller's own data, so nothing leaks.                                                                                                                  | `src/app/print/*`                                  | Info            |
| F10 | DOCX: text is escaped by the library, links already pass `safeLinkUrl`, the HTML regex is linear on capped fields, filename is ASCII only. No issue found.                                                | `render-docx.ts`                                   | None            |

Confirmed fine: the allowlist (unit tested, plus the photo SSRF e2e), cookies only to the own origin, ownership through `getActiveResume`, `resumeId` parsed as an ObjectId, render origin from `env.APP_URL` and not the `Host` header.

## Options considered

### Concurrency (F1)

- **One lease per caller in MongoDB (chosen)**: atomic upsert on the caller key. Pros: stops fan out from one caller, uses the store the limiter already uses, survives across instances. Cons: one more collection; two quick clicks get a refusal.
- **Per caller plus a global cap**: also limits exports site wide. Pros: bounds the total. Cons: can refuse real users at peak, needs tuning against unknown traffic, and Vercel already scales instances per request.
- **No in flight cap**: Pros: nothing to build. Cons: leaves F1 open.

### Cross site (F3)

- **`Sec-Fetch-Site` check (chosen)**: Pros: no client change, all current browsers send it, cannot be set by a page. Cons: a missing header must pass, so it does not stop scripts (which carry no victim cookies anyway).
- **POST plus `Origin` check**: Pros: the classic pattern. Cons: changes the download flow and overlaps section 8's H-5.
- **Defer to section 8**: Cons: leaves a known, cheap fix open.

### Deadline (F2)

45 seconds total with a 60 second route was chosen over 30/40 (risk on Chromium cold start) and 90/120 (holds a stuck function longer). Real exports finish in a few seconds.

### Charging (F4)

Refund when no file was made was chosen. Refunding failed renders too would let a caller who can make renders fail get unlimited Chromium time. Charging everything (as today) punishes 404s. Amended on 2026-12-16 (AC-14): a 404 for a resume that does not exist is charged again, see "Review follow ups" below; the other refusals stay refunded.

### Cookies (F5)

An allowlist (session, anon draft, locale) was chosen over the whole header: least data in the browser, and a new cookie must be added on purpose.

### Lease store

A new `ExportLease` model was chosen over rows in `ratelimits`: the rate limit rows are counters with count based helpers, and a lease with a token is a different shape.

### Changes found during the build (2026-12-16)

Two mechanisms in the first draft did not hold in this codebase. Both were decided by the engineer during `/develop` and are recorded here; the behavior each AC asks for is unchanged.

- **AC-7, WebSockets.** The draft used CDP `Network.setBlockedURLs`. Probed in the installed Chromium (puppeteer 25.19.0), it blocked no socket in any form: `urlPatterns` with and without a port, the older `urls` list, with and without request interception. A socket reached the test server every time. Options: (a) an init script that removes the socket and worker constructors from every frame (chosen); (b) the same plus keeping the CDP call for a future Chrome (rejected: one CDP session per export for no effect today); (c) launch flags that send all other traffic to a dead proxy (stronger, but a larger change with untested risk on the Vercel Chromium build). The init script blocked every case tried: the main page, an iframe, an iframe's own `WebSocket`, a worker from a URL and a worker from a blob. A worker had to go too: with only `WebSocket` removed, a worker still opened a socket.
- **AC-9, client messages.** The draft had the hook call `useTranslations("Export")`. The app has no `NextIntlClientProvider` on purpose, so that call would throw in the real builder. Options: (a) pass the raw messages as a prop, the app's existing pattern (chosen); (b) add a scoped provider, the first in the app (rejected: a new cross cutting pattern for one hook). Formatting the prop with next-intl's `createTranslator` added about 11.6 KB to the builder's JavaScript (+2.47%), over the 2% gate in `pnpm baseline:compare`. A small `formatPlural` for the one plural message brought the growth to about 0.9 KB (+0.19%), and a test pins it to next-intl's output for every catalog.
- **Cross check, same day.** An independent read of these two changes added: WebRTC (`RTCPeerConnection`, `webkitRTCPeerConnection`), `WebSocketStream` and `navigator.serviceWorker` join the removed list (WebRTC traffic also escapes request interception, and bypassing service workers does not stop registering one); and the exact wording of the AC-9 contract (kind to key mapping, the locale source, the plural subset and categories, no literal `#`). A launch flag that sends every other host to a dead proxy was weighed again as the stronger option and left out: it covers everything, but carries untested risk on the Vercel Chromium build, and the print page renders sanitized same origin content.

### Review follow ups (2026-12-16)

A review on a second model ([docs/reviews/2026-12-16-security-export-pipeline.md](../../reviews/2026-12-16-security-export-pipeline.md)) left 7 minor findings. Three were plain defects, fixed in PR #212 (the unlogged 500, the refund window, `VERCEL` and `CI` through `env.ts`). The other four needed a decision, made with the engineer on 2026-12-16.

- **Popups (finding 1).** Probed in local Chromium (puppeteer's own build, 3 runs each). A hostile page called `window.open(url)`, clicked an `<a target="_blank">` from script and submitted a `<form target="_blank">`, all aimed at a second local server.
  - Today's lock (close on `targetcreated`): all 3 requests reached the server every run, query string included. The close comes too late, and the popup's requests are not intercepted.
  - The `--block-new-web-contents` flag: all 3 leaked.
  - `window.open` replaced in the init script: stopped `window.open` only; the link and the form still leaked.
  - Pausing new targets with CDP `Target.setAutoAttach` (`waitForDebuggerOnStart`) on the page session, then closing them: all 3 leaked.
  - Dropping puppeteer's default `--disable-popup-blocking`: 0 requests in every run (chosen). `@sparticuz/chromium`'s own args do not hold the flag; puppeteer adds it.
  - Con: proven in local Chromium only. The Vercel `chrome-headless-shell` cannot run here, so the `targetcreated` close stays as the backup.
- **404 refund (finding 2).** Options: keep refunding, and accept that a caller can loop missing ids with no budget (no Chromium, a few small writes each); or charge a missing resume (chosen). A real user almost never asks for a resume that does not exist, while the DOCX template 404 is a real user's choice and stays refunded. Con: an expired anon draft or a stale tab now costs one unit.
- **Shared anonymous key (finding 5).** Already accepted in AC-2 and Consequences, and H-8 in section 8 owns how the address is read. No change.
- **Chromium across callers (finding 6).** Options: accept and document; a per instance cap of 2 (chosen); a global cap by counting live leases in MongoDB. Fluid Compute sends concurrent requests to one instance, so the real failure is several Chromiums in one instance's memory, which only a per instance cap prevents. A global count adds a query per export and still lets one instance fill up. Con: a third export on a busy instance gets "busy", even from another user.

## Rationale

The cost of export is Chromium time, and the budget alone bounds it per hour, not per moment or per request. The lease and the deadline together bound it per moment (one per caller) and per request (about 50 seconds), which is what F1 and F2 need. Both reuse what the project already runs (MongoDB atomic upserts, as in `rate-limit.ts`) rather than a new queue or store.

The cross site check is the cheapest complete fix for the browser case, the only case where a victim's cookies are involved. The stronger POST change belongs with H-5 in section 8, where every JSON route is decided together.

Anonymous export stays because it is part of the product flow (build before signing up), and this audit does not change what users see. A lower anonymous budget plus the per IP lease is the proportionate answer.

The browser locks and the cookie allowlist are depth: the print page renders sanitized, same origin content, so none of F5 and F6 is exploitable today. They make a future mistake in sanitizing or rendering much harder to turn into an SSRF or a session leak, at a few lines each.
