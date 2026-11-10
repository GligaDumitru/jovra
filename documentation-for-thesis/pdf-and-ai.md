# PDF Generation and AI Integrations

> Status key: **[Verified]** / **[Partial]** / **[Unverified]** — see `overview.md`.

## Part 1: PDF/DOCX Generation Pipeline

### 1.1 Rendering Approach

PDF export does **not** generate HTML on the server and feed it to Puppeteer. Instead, Puppeteer navigates to a real, live page of the running application (`/print/resume` or `/print/cover-letter`) and screenshots it with `page.pdf()`. This reuses the exact same React component and CSS that render the interactive builder preview, so the exported PDF and the on-screen preview cannot visually drift apart. [Verified]

### 1.2 Browser Launch

The headless browser is launched differently depending on environment, branching specifically on the `VERCEL` environment variable (not `NODE_ENV`, because `NODE_ENV` is `"production"` locally too):

- **On Vercel**: `puppeteer-core` with the `@sparticuz/chromium` binary (a Chromium build compatible with serverless/Lambda environments).
- **Elsewhere (local development, CI)**: the full `puppeteer` package, which bundles its own Chromium.

[Verified]

### 1.3 Export Flow

1. A user clicks an export button → a `GET` request to one of three Route Handlers (`/api/resumes/export`, `/export-cover-letter`, `/export-docx`).
2. For PDF routes: the resume/cover-letter is resolved via the same ownership-scoped data-access function used throughout the app (no separate auth check in the route itself — authorization is implicit in how the resume is looked up). The caller's session cookie is forwarded to the headless browser so the print page resolves the identical document.
3. Puppeteer sets its viewport to the exact pixel width used everywhere else in the app for that page format (A4 or Letter), so page-count/pagination stays consistent between the on-screen preview and the final PDF.
4. Print-only CSS overrides are injected (white background, app header hidden, padding adjusted since margins are instead handled natively by Puppeteer's own page-margin option).
5. Before capturing, Puppeteer waits for a specific DOM signal confirming the page's "fit content to one page" logic (see 1.4) has finished settling, so the PDF never captures a pre-compression flash of layout.
6. The resulting PDF is streamed back as a file download; a "last exported" timestamp is recorded on the resume afterward, best-effort (a failure here does not block the download).

[Verified]

### 1.4 Supporting Mechanisms

- **One-page auto-fit** (`src/lib/pdf/use-one-page-fit.ts`): progressively tightens line-height, then spacing, then font size across up to 3 compression levels to try to fit content on a single page, re-measuring after each step. It never truncates content — if content still overflows at maximum compression, it simply flows onto a second page. [Verified]
- **Multi-page preview pagination** (`src/lib/pdf/use-paged-preview.ts`): an in-browser-only feature (not used during actual PDF export) that lets a user page through a multi-page resume in the interactive preview, using native CSS multi-column layout so the browser itself handles page-breaking. [Verified]
- **Shared template CSS** (`src/lib/pdf/template-styles.ts`): a single large module holding one CSS string per template, scoped at render time so multiple previews on one page (e.g., a template gallery) never leak styles into each other. This same CSS is what both the live preview and the Puppeteer-rendered print page use. [Verified]
- **Page dimension constants** (`src/lib/pdf/page-dimensions.ts`): a single source of truth for A4/Letter pixel dimensions at 96 DPI, used consistently by the builder preview, the share page, and the export pipeline specifically to prevent page-count drift between them. [Verified]

### 1.5 DOCX Export

DOCX generation is a completely separate, independent code path from the PDF pipeline — it does not reuse the HTML/CSS templates at all. It uses the `docx` npm package to build a Word document object model directly (headings, paragraphs, text runs), with its own (intentionally reduced-fidelity) HTML-to-DOCX conversion for rich-text description fields — structure such as paragraphs and bullet lists is preserved, but inline formatting like bold/italic/links is not. [Verified]

**DOCX export is available for only 1 of the application's 16 resume templates** (the simplest, single-column one). This is an explicit allowlist, not a bug — the code's own comments describe this as a deliberate choice, reasoning that an unreliable auto-generated DOCX for a complex layout would be worse than honestly not offering the option for that template. [Partial — intentionally scoped, confirmed by source comments]

## Part 2: AI Integration

### 2.1 Provider and Model

AI features are implemented using the Vercel AI SDK (`ai` package), routed through the **Vercel AI Gateway** rather than calling a model provider directly. A single hardcoded model is used across every AI feature: `google/gemini-2.5-flash`, chosen specifically because it runs under the Gateway's free-tier budget without requiring a paid API key. Authentication to the Gateway uses Vercel's own OIDC token mechanism automatically in production (no manual key management needed on Vercel), with an optional API-key environment variable as a fallback for non-Vercel environments. [Verified — variable names only; no values reproduced]

### 2.2 AI-Powered Features

All AI calls first check whether AI is configured (i.e., whether a usable credential is present) and return a clear "not configured" message rather than attempting and failing a live call if not.

| Feature                              | Mechanism                                | Output                                                                                                                                   |
| ------------------------------------ | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Bullet rewrite                       | Text generation                          | A single rewritten bullet string                                                                                                         |
| Resume critique                      | Structured generation (schema-validated) | Clarity/impact/length scores (1–10) with feedback, plus up to 5 suggestions                                                              |
| Job-description keyword-gap analysis | Structured generation                    | Matched and missing keywords (capped at 20 each)                                                                                         |
| Cover-letter generation              | Text generation                          | HTML cover-letter body, grounded in the resume's actual content, explicitly instructed not to invent experience; optional tone selection |

[Verified]

### 2.3 Resume Import / Extraction

When a user uploads an existing resume for AI-assisted import:

- **PDF files** are sent to the model directly as a file attachment — no server-side text extraction.
- **DOCX files** have their text extracted first (via the `mammoth` library) and that plain text is sent to the model instead, since the AI Gateway path used here does not support DOCX as a native file attachment type.
- A detailed system prompt instructs the model to: never invent or embellish data that isn't present in the source document; normalize dates to a consistent format; detect and flag ongoing roles; classify links by domain (e.g., LinkedIn vs. a personal portfolio site); keep skills and languages in strictly separate lists; route any other real content (certifications, projects, awards) into appropriately labeled custom sections rather than discarding it; and, if the document contains no extractable resume content at all, return everything empty rather than guessing.
- A second set of prompt rules governs description-field formatting specifically: preserve bulleted/numbered lists and basic inline emphasis as real HTML, restricted to an explicit small whitelist of tags, with no markdown output.
- The model's output is validated against a dedicated Zod schema (structurally similar to, but intentionally looser than, the schema used for manually entered resume data) before being persisted. Extracted content passes through the same HTML sanitization as manually typed content, since an uploaded document could in principle contain adversarial text aimed at the model, same as any other untrusted input.

[Verified]

### 2.4 Controls and Limitations

- A maximum upload size (10 MB) and a strict file-type check (PDF or DOCX; legacy `.doc` is explicitly rejected with its own message) are both enforced **before** any AI call is made, specifically so a malformed upload fails with a clear, specific error rather than an unrelated AI-configuration error. [Verified]
- **No rate-limiting of any kind was found** around any AI call site in the codebase — this is an explicit, confirmed absence, not an area left unexamined. [Verified — absence confirmed by exhaustive search]
- Cost control is informal: the free-tier model choice, the upload size cap, and schema-level array-length caps (e.g., maximum 20 keywords) are the only mechanisms bounding AI usage cost; there is no explicit per-user quota or budget-tracking mechanism in the application code. [Partial]
- Error handling is uniform and shallow across all AI call sites: errors are logged server-side and a generic, user-facing error message is returned. No retry logic or backoff was found. [Verified]
