# Jovra — resume.io PRD Feature Backlog

Source: `docs/jovra-vs-resume-io-prd-gap-analysis-2.md` (gap analysis of `claude-resume-io-prd.md` re-run after Epic 1 shared-render-engine shipped, PR #33). This backlog turns that analysis's ranked punch list into buildable epics. Distinct from `docs/REBUILD_BACKLOG.md` (the original rebuild plan, epics 0–10, already shipped) — don't confuse the two numbering schemes.

Ranking below is by how load-bearing the PRD considers the gap, not by build effort — see the gap analysis doc for the full reasoning behind each line.

## Sizing key

S = under a day, M = 1–3 days, L = 3+ days / needs its own breakdown when started.

## Decisions made during analysis

- Most gaps below trace to one deliberate scope line already on record (memory, `docs/REBUILD_BACKLOG.md`): Jovra is a single-resume, no-payment, no-account-tier portfolio piece; the PRD models a monetized multi-document SaaS product. Epics 6–7 exist to name that gap explicitly, not to schedule building it.
- Epics 1–5 are the real, in-scope gaps — concrete, don't require a scope change, agreed worth closing.

---

## Epic 1 — Education/employment parity (PRD §6.4, FR-17)

- [x] S — Add a "current/in-progress" toggle to Education entries, mirroring Employment's existing `current` boolean — schema (`Resume.ts`), validation (`validations/resume.ts`), and the education form all need the field; Employment's implementation is the reference pattern.

## Epic 2 — Links as a first-class section (PRD §3.3 item 6, §6.6, FR-2)

- [x] M — Replace the single `personalDetails.website` string with a repeatable `LinkEntry[]` (label, url, type: `linkedin | portfolio | other`), keeping the existing auto-`https://`-prefix rule per entry.
- [x] S — LinkedIn gets a first-class field/icon per the PRD's rationale (common enough to deserve one); everything else falls under a generic "Website/Portfolio" type.
- [x] S — Migrate existing `personalDetails.website` values into the new structure on read (no destructive schema migration needed — Mongo, additive field).

## Epic 3 — Advisory-first validation (PRD §7 table, §18.5)

- [x] M — Convert hard Zod `max()` blocking errors on free-text fields (summary, descriptions, bullet-equivalents) to warning-only UI with a live character counter, matching the PRD's explicit "block only what breaks rendering, warn on everything else" rule — this project already follows that principle for every _other_ validation rule (email format, date ranges, skill dedup); length caps are the one place it doesn't yet.
- [x] S — Keep genuinely blocking rules blocking: email format-if-present, date-range ordering, skill non-empty/dedup — no change there.

## Epic 4 — Durable soft-delete for entry removal (PRD §5.10, §17.6)

- [x] M — Extend the existing 5s client-side undo (`use-undoable-remove.ts`) into an actual server-recoverable window: persist a removed entry (or the pre-delete document snapshot) briefly server-side instead of purely in-memory, so closing the tab inside the undo window doesn't silently lose the recovery option.
- [x] S — Decide and document the actual retention window (PRD doesn't mandate a number — "some additional window," §17.6) and where it's enforced (TTL index vs. scheduled cleanup). **Decided: 24 hours, enforced by a MongoDB TTL index** on a new `DeletedResumeEntry` collection (`deletedAt` + `expireAfterSeconds`) — no cron job needed, documents self-purge.

## Epic 5 — One-page auto-compression engine (PRD §5.5, §5.6, §17.1) — largest, novel

- [x] L — Design the compression algorithm: fixed priority order per the PRD (line-height → paragraph/section spacing → font-size, in that order) before allowing a page break, tuned per template. **Scoped to `ResumePreview` only, not `CoverLetterPreview`** — the PRD's own framing (§5.5/§5.6/§17.1) is specifically a resume-formatting best practice, not something cover letters need the same way.
- [x] M — Implement as logic shared between the live preview (client-side CSS/layout) and the PDF export render path — both already go through the same `ResumePreview` component post-Epic-1, so this hooks into that shared path (`useOnePageFit`) rather than diverging it again. A `data-fit-ready` DOM signal lets Puppeteer wait for the measurement pass to settle before calling `page.pdf()`.
- [x] S — Non-blocking "your resume is now 2 pages" indicator once content exceeds the compression budget, per §6.9 — never truncate content to force a fit. Surfaced via an `onFitChange` callback prop so it only renders in the interactive builder, never leaking into the exported PDF, public share page, or template-picker thumbnails (all of which render the same `ResumePreview` component).

## Epic 6 — Static phrase/example library (PRD §3.8, §8.5, §17.8) — distinct from existing AI rewrite

- [x] M — Build a small phrase/example bank (bullet points, summary lines) filterable by the job title entered in Personal Details, with graceful fallback to generic examples for unmatched titles (§17.8) — insert-and-edit, never auto-applied. Implemented in `src/lib/resume/phrase-library.ts`: keyword-based categorization (engineering/design/management/sales/marketing/education/healthcare/generic) against the entry's own Title (employment) or Headline (summary), first matching category wins.
- [x] S — Wire an "insert example" affordance into the relevant fields (summary, employment bullets), separate from and complementary to the existing `rewriteBulletAction` (which requires text to already exist — this targets the blank-field case specifically). Added to `personal-details-form.tsx` (Summary) and `employment-form.tsx` (per-entry Description, cycles through the category's examples on repeated clicks); verified in Chrome against the local dev server.

---

## Out of scope unless the project's goals change (not scheduled)

These require a real scope change (single-resume portfolio piece → monetized multi-document product) before they're worth building — flagged here so they're not silently forgotten, not because they're queued.

- **Multi-document / dashboard** (PRD §3.11, §5.1, §18.2) — largest gap overall; requires an `Account`-owns-many-`Document`s model, duplicate/rename/delete-a-document UI, and revisits the "documents are independent snapshots" rule that only matters once there's more than one document.
- **Photo upload** (PRD §6.1, §6.7, FR-19) — no `PhotoAsset` model, no crop/moderation pipeline.
- **Locale-aware field visibility** (PRD §3.13, §5.4, §8.8, FR-15) — photo/DOB/marital-status fields don't exist, so there's nothing to default the visibility of yet.
- **DOCX export** (PRD §3.10, §13.3, §18.6) — PDF-only today; would need a per-template `supports_docx_export` capability flag and a separate `Document + Template → DOCX` transform.
- **Entitlement/paywall system** (PRD §4.5, §9.4, entire monetization model) — Jovra is unconditionally free; introducing this is a business-model decision, not an engineering gap.
- **Style customization within a template** (accent color/font pairing/spacing density, PRD §3.6, §9.2 `TemplateSelection`) — templates are fixed variants today.
- **Formal state machines** (document lifecycle, section/entry states, PRD §4, §11) — mostly implicit in current code (conditional rendering, form state) rather than explicit; only worth formalizing if the multi-document epic above is ever built, since that's where "Complete/Exported/Stale" actually starts mattering.
