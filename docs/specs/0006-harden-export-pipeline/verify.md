# Verify: Security, export pipeline · spec 0006 · updated 2026-12-16

_Steps derived from spec 0006 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [x] Builder, signed in, Export PDF, Export DOCX, and the cover letter Export PDF: each downloads as before → AC-12
- [x] Builder, signed out (anon draft), Export PDF: downloads → AC-2
- [x] Builder, click Export PDF, then at once the cover letter Export PDF in another tab: the second shows the "already running" message; once the first finishes, it works → AC-4, AC-9
- [x] Switch the language to Español (then Français, Română) and repeat the step above: the message is in that language → AC-9
- [x] From a page on another origin, open `/api/resumes/export` as a link (top level navigation): 403, and the next export from the builder still has its full budget → AC-1, AC-3
- [x] Open `/api/resumes/export` directly in the address bar: the PDF downloads (`Sec-Fetch-Site: none`) → AC-1
- [x] Vercel preview, export a resume with a photo: the PDF has the photo (passed on the spec 0008 PR preview on 2026-12-17, with the automation bypass) → AC-12

## Commands

- [x] `curl -H "Sec-Fetch-Site: cross-site" <app>/api/resumes/export` → 403 `{"error":"cross_site"}` → AC-1
- [x] Server log during the steps above shows `export_refused` with reasons `cross_site` and `already_running`, and no URL paths → AC-8
- [x] `pnpm db:resume-indexes` lists `expires_ttl` on `exportleases` as a change; after `--apply` it is live → AC-4, AC-12
- [x] `pnpm test` → guard, lease, deadline, cookie, hook and DOCX tests pass → AC-1 to AC-11
- [x] `pnpm test:e2e` (use `--workers=1` if flaky) → export, cross site, anonymous budget and concurrency specs pass → AC-12
- [ ] `pnpm baseline:compare` → no visual change, export time not slower → AC-12

## Value sourcing checks

- [x] The browser's cookies: log the header `renderCookieHeader` returns for a signed in export with extra cookies set → only the session, anon and locale cookies → AC-6
- [x] The lease length equals `maxDuration`: `EXPORT_LEASE_MS` is 60,000 and both PDF routes export `maxDuration = 60` → AC-4, AC-5
- [x] The wait time in the "too many" message comes from `Retry-After` → AC-9

## Added by /develop · 2026-12-16

- [x] `pnpm test:e2e e2e/render-lockdown.spec.ts` → a hostile page still exports: the dialog is dismissed, no WebSocket or worker can be created, nothing reaches the socket server, and the popup is closed → AC-7
- [x] `pnpm test:e2e e2e/export-guard.spec.ts` → cross site 403 with no charge, `none` downloads, anonymous 429 with `Retry-After`, a live lease gives 409 with a refund, an expired lease is taken over, two exports at once give 200 and 409 → AC-1, AC-2, AC-3, AC-4
- [x] Builder in Română, start two PDF exports at once → the toast title is "EXPORT EȘUAT" and the message says an export is already running → AC-9
- [x] `pnpm test src/lib/i18n/format.test.ts` → `formatPlural` matches next-intl for every catalog's `tooMany`, 1 to 60 minutes → AC-9

Two mechanisms changed during the build, now recorded in AC-7, AC-9 and `rationale.md`: the export messages reach `useExportDownload` as a prop from `getExportMessages()` (no `NextIntlClientProvider` in this app) and the one plural is formatted by `formatPlural`; WebSockets are stopped by an init script that removes `WebSocket`, `WebTransport`, `Worker`, `SharedWorker` and `EventSource`, because `Network.setBlockedURLs` did not block a socket in Chromium.

## Added by /develop · 2026-12-16 (task 4b and close out)

- [x] `pnpm test:e2e e2e/render-lockdown.spec.ts` → the hostile page also reports `rtc` and `serviceWorker` as `blocked`: no WebRTC peer connection and no service worker registration (the init script now also removes `WebSocketStream`, `RTCPeerConnection`, `webkitRTCPeerConnection` and `navigator.serviceWorker`) → AC-7
- [x] The "Vercel preview, export a resume with a photo" step above: run it on production for now. The preview's `APP_URL` is the production domain, so a preview export opens production's print page with a session production does not accept, and ends as `export_failed` / `timeout`. Passed on production on 2026-12-16 after #209 merged. Move it back to the preview once section 8 fixes the preview `APP_URL`. Moved back: section 8 (spec 0008) fixed it, and the step passed on the preview on 2026-12-17 → AC-12

## Review follow ups · verified 2026-12-16

- [x] `pnpm test` → 2350 pass → AC-3, AC-13, AC-14, AC-15
- [x] `pnpm test:e2e e2e/render-lockdown.spec.ts e2e/export-guard.spec.ts --workers=1` → 6 pass: popups send nothing, a missing resume is charged → AC-13, AC-14
- [x] Three anonymous callers export at once on a production build → two PDFs and one 503 `busy`, not charged, lease released, next export works, `export_refused` `busy` in the server log → AC-3, AC-8, AC-15
- [x] Builder shows the busy message on a 503 (response faked in the browser) → AC-15
- [x] Production export of a resume with a photo, no popup blocker warning (owner). Runtime logs were empty, so `export_failed` could not be checked there → AC-13, AC-15
