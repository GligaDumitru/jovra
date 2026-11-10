# Functionalities and Business Logic

> Status key: **[Verified]** / **[Partial]** / **[Unverified]** — see `overview.md`. No TODO/FIXME markers or stub implementations were found anywhere in the source during this review; every feature below traces from UI component through a Server Action through Zod validation to a Mongoose persistence call.

## 1. Dashboard

- **Listing**: shows every non-archived resume owned by the signed-in user, each rendered as a live scaled-down preview (not a static thumbnail image), sorted by most recently updated. [Verified]
- **Create / Duplicate / Rename**: duplication deep-copies a resume but strips identity-specific fields (`_id`, `shareId`, `sharingEnabled`, timestamps) so a copy never inherits the original's public share link. [Verified]
- **Soft-delete / Restore**: archiving sets a timestamp rather than deleting; a "Recently deleted" panel lazily loads archived resumes only when opened; archived resumes are permanently purged after 30 days via a database TTL index. [Verified]
- **Import entry point**: a dedicated dialog for uploading an existing PDF/DOCX resume (see §6). [Verified]

## 2. Resume Builder

### Sections

Personal details, employment, education, skills, languages, links, and custom sections are each implemented as an independent form component with its own Zod validation schema and its own Server Action. Section order (including custom sections) is itself persisted and user-reorderable. [Verified]

### Autosave

Every form uses a shared debounced autosave hook (800ms delay, content-based change detection, skips the initial render). Saves report their own success/failure via toast notification. A multi-tab/multi-device conflict is detected by comparing an `updatedAt` timestamp passed with each save against the database value at write time — on mismatch, the write still proceeds but the user is warned the resume was "updated elsewhere." [Verified]

### Undo-delete

Two layers: a 5-second client-side undo window after removing any array entry, and — once that window expires — a durable, 24-hour server-side "recently deleted" trash backed by a dedicated tombstone collection, independent of the client session. [Verified]

### Reordering and Collapsing

Drag-and-drop reordering (via `@dnd-kit`) for both sections and employment/education entries, with a tap-based up/down fallback on touch devices. Collapsed sections un-render their form (not just CSS-hide it) since every field already pushes its value to state on change, so no in-progress typing is lost on collapse. [Verified]

### Photo Upload

Client-side cropping (fixed 1:1 aspect ratio, since every template's avatar slot is circular) before upload. The server validates file type and size, reprocesses the image, and stores it via Vercel Blob storage. Photo writes happen immediately (not through the debounced autosave path) specifically so the database is never left pointing at a half-uploaded file. [Verified]

### Rich-Text Descriptions

Employment, education, custom-section, and cover-letter description fields use a TipTap-based rich-text editor. Every server-side write path sanitizes the resulting HTML before persisting (see `security-and-testing.md`), so sanitization happens once, at write time, not on every render. [Verified]

### AI Tools (in-builder)

Three AI-assisted tools, each gated on AI being configured and each unit-tested:

- **Bullet rewrite** — rewrites a single weak bullet point into a stronger, quantified version.
- **Resume critique** — scores clarity, impact, and length (1–10 each) with written feedback and up to 5 improvement suggestions.
- **Job-description keyword-gap analysis** — compares a pasted job description against the resume and returns matched/missing keywords.
  [Verified]

## 3. Template System

16 resume templates exist, each with its own CSS implementation shared between the live preview and the PDF export. Per-template metadata declares: column layout (1 or 2), ATS-friendliness (templates with sidebars or decorative/overlapping elements are flagged as not ATS-friendly, since those layouts can disrupt how automated parsers read content order), and whether DOCX export is supported. Template-filter chips in the UI (All / Two-column / ATS-friendly / DOCX-capable) are driven directly by this metadata. [Verified]

**DOCX export is supported for only 1 of the 16 templates** (the simplest, single-column one). This is an explicit, documented design decision — the project's own code comments state that an unreliable auto-generated DOCX for a complex layout is considered worse than not offering the option — not an oversight or incomplete feature. [Partial — intentionally limited scope, confirmed by source comments]

The Customize tab has three independent sub-panels: Template & Colors (template choice + accent color, 6 curated presets or a custom hex value), Text (font family from a curated list, line-height, discrete font-size steps), and Layout (page format, date format, page margins, internal spacing controls). Every text/layout field defaults to `null`, meaning "use this template's own built-in value," and is independently overridable. [Verified]

## 4. Cover Letter

Not a standalone feature — it is modeled and implemented as part of the same resume document and reuses the resume's autosave machinery, context providers, and conflict-detection mechanism. It supports only 2 templates (vs. 16 for resumes) and is always rendered at A4 size with no page-format control. Its one distinct capability is AI generation: given a pasted job description and an optional tone (direct / warm / formal / brief), the system drafts a cover letter grounded in the resume's actual content, explicitly instructed not to invent experience the candidate doesn't have. [Verified]

## 5. Sharing

Enabling sharing on a resume generates a random, URL-safe share identifier that is **kept stable** across future enable/disable toggles — disabling sharing does not invalidate the identifier, it only flips a visibility flag, so a previously distributed link can be safely re-enabled later without breaking. The public share page exposes the full visual resume (content and styling) but nothing about account identity, is excluded from search-engine indexing, and 404s if sharing is disabled or the resume is archived. A duplicated resume never inherits its source's sharing state. [Verified]

## 6. Import (PDF/DOCX → AI Extraction)

Two entry points share one extraction pipeline:

- **Dashboard import** (signed-in users).
- **Anonymous homepage upload** — additionally requires an email; if that email already has an account, the upload is rejected with a message directing the user to a magic sign-in link (the uploaded file is never processed in that case); if the email is new, an account is created and signed in automatically before import proceeds.

Both validate file type (PDF or DOCX; legacy `.doc` is explicitly rejected with its own message) and a shared maximum file size before any AI call is made. PDF files are sent to the AI model directly as a file attachment; DOCX files have their text extracted first and sent as plain text. The extraction prompt instructs the model to never invent missing information, normalize dates to a consistent format, classify links by domain, keep skills and languages as separate lists, and route anything that doesn't fit a known section into appropriately labeled custom sections. Imported content goes through the same HTML sanitization as manually typed content. [Verified]

## 7. Onboarding (Anonymous-Visitor Wizard)

A four-step wizard (template → optional GitHub sign-in → name → contact) for a visitor who hasn't yet created an account, reusing the same template picker and resume-preview components as the in-builder customize panel. The chosen template survives a GitHub OAuth redirect round-trip via a query parameter. The flow's contact step either creates a brand-new resume directly (if the visitor arrived via GitHub and is already signed in) or claims the visitor's email, creates an account, signs them in, and then creates the resume. This is distinct from the simpler "no account at all" anonymous-draft mechanism (a middleware-issued cookie), which lets a visitor start editing a resume without going through this wizard at all. [Verified]

## 8. Export

Three export options exist, each triggered from a visible button and backed by a dedicated endpoint:

- **Resume PDF** — available for every template.
- **Resume DOCX** — available for one template only (see §3).
- **Cover letter PDF**.

Each export call also records a "last exported" timestamp on the resume, surfaced in the dashboard. Technical rendering detail (the Puppeteer/DOCX pipeline) is covered in `pdf-and-ai.md`. [Verified]

## 9. Account and Authentication-Adjacent Features

- **Profile**: signed-in users can edit their display name; email and verification status are shown read-only.
- **GitHub account linking**: if a visitor signs in with GitHub using an email that already has a password-based account, the system does not silently merge the accounts — it requires the user to confirm their existing password before linking the GitHub identity, or directs them to the passwordless magic-link path if the existing account has no password. [Verified]

## 10. Locale-Aware Visibility Defaults

For three personal-data fields with real cultural variance in CV norms — date of birth, marital status, and photo — the system computes a suggested default visibility based on the resume's selected target-hiring locale (distinct from the candidate's own nationality). Only four locales (Germany, Austria, Switzerland, France) default these fields to visible, reflecting markets where they are customary on a CV; every other locale defaults to hidden. This is explicitly a one-time suggested default, not an enforced rule — each field remains independently overridable per resume, and the default is never silently re-applied to a resume that already has saved data. The rationale given directly in the source code is an asymmetric-risk argument: a wrongly hidden field costs nothing, while a wrongly visible field in a locale where it's not customary (or legally sensitive) carries real harm. [Verified]
