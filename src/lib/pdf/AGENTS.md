# PDF export and preview

## Overview

Turns a resume or cover letter into a PDF, and keeps the in app preview paged the same way. Export launches a headless Chromium that loads a real page of this app (`src/app/print/*`), so the preview and the PDF share one render path.

## Key files

| File                                                                    | Owns                                                                                      |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `render-pdf.ts`                                                         | Launches Chromium, navigates to the print page, calls `pdf()`; every wait is time bounded |
| `allowed-render-request.ts`                                             | Request allowlist during export: only this app's origin and the Vercel Blob host          |
| `page-dimensions.ts`                                                    | Page size constants (A4 / Letter widths in px) shared by preview and export               |
| `template-styles.ts`                                                    | Per template styling used by both preview and print                                       |
| `use-paged-preview.ts`, `use-one-page-fit.ts`, `use-container-scale.ts` | Client hooks that page and scale the live preview                                         |
| `src/app/print/resume/page.tsx`, `src/app/print/cover-letter/page.tsx`  | The pages Chromium renders                                                                |
| `src/app/api/resumes/export*/route.ts`                                  | Export endpoints (PDF, cover letter PDF, DOCX)                                            |

## Conventions

- On Vercel (`process.env.VERCEL` set) use `@sparticuz/chromium` with `puppeteer-core`; anywhere else use full `puppeteer`. Gate on `VERCEL`, not `NODE_ENV`.
- Cookies are attached per request, only for same origin requests (`isSameOriginRequest`), never as a blanket header.
- Every new subresource the print page may load must pass `isAllowedRenderRequest`. Treat any URL a document can carry as a possible SSRF.
- Keep pure logic (allowlist, dimensions) out of `render-pdf.ts` so it stays unit testable without a browser; `render-pdf.ts` itself is excluded from coverage and covered by e2e.

## Gotchas

- Chromium bundling only breaks in a real production deploy, never locally. Keep `serverExternalPackages` and `outputFileTracingIncludes` in `next.config.ts` in sync when adding an export route.
- Export is reachable by anonymous visitors (anon draft cookie), so keep navigation and `pdf()` timeouts bounded.
- The document itself is always paper white and never follows the app theme (see `docs/design-system.md`).

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
