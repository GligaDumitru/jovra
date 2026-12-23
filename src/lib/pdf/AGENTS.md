# PDF export and preview

## Overview

Turns a resume or cover letter into a PDF, and keeps the in app preview paged the same way. Export launches a headless Chromium that loads a real page of this app (`src/app/print/*`), so the preview and the PDF share one render path.

## Key files

| File                                                                    | Owns                                                                                                                                                                              |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `render-pdf.ts`                                                         | Launches Chromium, navigates to the print page, calls `pdf()`; every wait is time bounded                                                                                         |
| `allowed-render-request.ts`                                             | Request allowlist during export: only this app's origin and the Vercel Blob host                                                                                                  |
| `page-dimensions.ts`                                                    | Page size constants (A4 / Letter widths in px) shared by preview and export                                                                                                       |
| `template-styles.ts`                                                    | Per template styling used by both preview and print                                                                                                                               |
| `use-paged-preview.ts`, `use-one-page-fit.ts`, `use-container-scale.ts` | Client hooks that page and scale the live preview                                                                                                                                 |
| `src/app/print/resume/page.tsx`, `src/app/print/cover-letter/page.tsx`  | The pages Chromium renders                                                                                                                                                        |
| `src/app/api/resumes/export*/route.ts`                                  | Export endpoints (PDF, cover letter PDF, DOCX)                                                                                                                                    |
| `export-guard.ts`                                                       | `runExport`: the one order every export route follows (same site check, budget, lookup, lease, render) and the refunds                                                            |
| `export-lease.ts`, `src/models/ExportLease.ts`                          | One PDF export at a time per caller: a Mongo lease, 60 s, freed by token or by the `expires_ttl` index                                                                            |
| `render-slots.ts`                                                       | At most `MAX_RENDERS_PER_INSTANCE` (2) PDF renders per server instance, kept on `global`; a full instance answers 503 `busy`                                                      |
| `render-deadline.ts`                                                    | `withRenderDeadline`: one 45 s ceiling over the whole render; at the deadline it closes the context, and kills the browser only when that close hangs or the context never opened |
| `warm-browser.ts`                                                       | `acquireBrowser`: one Chromium per instance on `globalThis.__jovraWarmBrowser`, single flight launch, retired after 50 renders, closed after 5 idle minutes                       |
| `browser-close.ts`                                                      | `closeWithin` (a close bounded at 5 s) and `killProcess` (SIGKILL), shared by the deadline and the warm browser                                                                   |
| `render-cookies.ts`                                                     | `renderCookieHeader`: only the session, anon draft and locale cookies reach Chromium                                                                                              |

## Conventions

- On Vercel (`env.VERCEL` set, read through `src/lib/env.ts`) use `@sparticuz/chromium` with `puppeteer-core`; anywhere else use full `puppeteer`. Gate on `VERCEL`, not `NODE_ENV`.
- Cookies are attached per request, only for same origin requests (`isSameOriginRequest`), never as a blanket header.
- Every new subresource the print page may load must pass `isAllowedRenderRequest`. Treat any URL a document can carry as a possible SSRF.
- A new export route goes through `runExport` (`export-guard.ts`) and supplies only its lookup and render. Every refusal after the charge refunds it, except where the lookup returns `refund: false` (a resume that does not exist, so guessing ids is not free); a render that fails or times out keeps the charge. PDF routes take the lease and then a render slot, DOCX takes neither.
- Keep `EXPORT_LEASE_MS` equal to the PDF routes' `maxDuration` (60) and above the render deadline plus the close bound (45 s + 5 s).
- On a preview, `renderPdf` sends `x-vercel-protection-bypass` only to the print page's own deployment origin (`https://${VERCEL_URL}`), never to the blob host, and never logs it. A preview without `VERCEL_AUTOMATION_BYPASS_SECRET` throws `RenderBypassMissingError` before Chromium launches (spec 0008).
- Pass the user's cookies through `renderCookieHeader` before `renderPdf`, so Chromium never sees cookies the print page does not read.
- Export error toasts use the `Export` namespace, loaded by `getExportMessages()` (`src/lib/i18n/export-messages.ts`) and passed to `useExportDownload` as a prop; this app has no `NextIntlClientProvider`. A new key goes in `EXPORT_MESSAGE_KEYS` and all four catalogs.
- `template-styles.bytes.test.ts` pins a sha256 of every template's final CSS. A tidy of `template-styles.ts` must leave every hash alone; a real restyle updates its hash on purpose, together with the visual suite (spec 0012, AC-5).
- Keep pure logic (allowlist, dimensions) out of `render-pdf.ts` so it stays unit testable without a browser; `render-pdf.ts` itself is excluded from coverage and covered by e2e.

## Gotchas

- On Vercel, `render-pdf.ts` drops `--single-process` from `@sparticuz/chromium`'s flags: with it, a second browser context closes its page at once, and every export opens its own context (spec 0009, AC-8).
- Chromium bundling only breaks in a real production deploy, never locally. Keep `serverExternalPackages` and `outputFileTracingIncludes` in `next.config.ts` in sync when adding an export route.
- Export is reachable by anonymous visitors (anon draft cookie), so keep navigation and `pdf()` timeouts bounded.
- `Network.setBlockedURLs` and request interception do not stop WebSockets. `render-pdf.ts` removes `WebSocket`, workers, WebRTC, `EventSource` and service worker registration with an init script in every frame; `e2e/render-lockdown.spec.ts` proves it against a hostile page.
- The `exportleases` TTL index is not built by `autoIndex`: `pnpm db:resume-indexes` lists it, `--apply` builds it.
- The document itself is always paper white and never follows the app theme (see `docs/design-system.md`).

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
