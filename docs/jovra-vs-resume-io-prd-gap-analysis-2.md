# Jovra vs. `claude-resume-io-prd.md` — Gap Analysis (2026-08-28, re-run)

Re-run against the full PRD (not the backlog) after Epic 1 (shared render engine) shipped. Previous gap analysis (same day, earlier) fed the backlog whose Epics 1/2/4/8 are now shipped (PRs #32, #33); this pass checks what's left, section by section, against the PRD itself rather than the backlog derived from it.

## Headline

The PRD's single most-emphasized architectural risk (§13.2, §18.3) — preview/export render drift — is now **closed**: `ResumePreview`/`CoverLetterPreview` are the one render path for both live preview and PDF export (Epic 1, PR #33).

Everything else below is **scope**, not accident: Jovra is a deliberate single-resume, no-payment, no-account-tier portfolio piece (documented in memory, `docs/REBUILD_BACKLOG.md`). The PRD models a monetized multi-document SaaS product. Most gaps below trace to that one scope line, not to something missed.

## 1–2. Vision & journeys

- Vision (§1.1–1.2, "confidence machine," 15-minutes-to-trusted-document) — served: template-first flow, live preview, one autosaved document.
- **Journey A (zero→export)** — matches except no paywall interstitial (§2.2 step 8) and no plain-text fallback format (§3.10.3) — Jovra's export is unconditionally free PDF, so the paywall step is simply absent rather than skipped-for-a-reason.
- **Journey B (duplicate & tailor per application)** — **not possible.** One resume per account (`Resume` model has no way to have two). This is the single largest structural gap vs. the PRD, and it's the PRD's own headline rationale for "documents are independent snapshots, not a shared profile" (§5.1, §18.2) — Jovra has neither problem _or_ the feature, since there's only ever one document.
- **Journey C (cover letter from resume)** — present and correctly one-time/non-syncing (matches §2.4, §5.8 — verified via `coverLetter` embedded in the same doc, generated once via `generateCoverLetterAction`, no live binding).
- **Journey D (template switch preserves data)** — present. `templateId` swap re-renders the same underlying fields; nothing in the schema is deleted on switch. Photo-slot-style field hiding (§2.5 step 3) is moot — no template has a photo slot.
- **Journey E (abandon & resume)** — present via autosave + anon-draft cookie claiming.
- **Journey F (mobile)** — not verified this pass; builder is responsive Tailwind but no dedicated touch-drag-fallback audit done specifically against this PRD's phrasing (up/down buttons do exist as a keyboard/non-drag fallback for entries, from PR #32).

## 3. Builder flows

- Wizard (§3.3) — **not a wizard.** Single split-pane page, all sections visible/scrollable, no step gate on first creation. Deliberate (documented in memory: "not a wizard, specifically so live-preview-while-typing works").
- **Links section (§3.3 item 6) — missing entirely.** PRD wants a repeatable `LinkEntry[]` (LinkedIn + generic portfolio links, each with a type). Jovra has one flat `website` string on `PersonalDetails`. No LinkedIn-specific field/icon.
- Repeatable-entry CRUD (§3.4) — add/edit/reorder/delete present for employment/education/skills/custom sections. Delete has an undo toast (§3.4, PR #32) but it's **client-side only, in-memory, 5s** (`use-undoable-remove.ts`) — not a server-recoverable soft-delete with a retention window (§5.10, §17.6). Closing the tab inside the 5s window loses the undo option with no server-side recovery path.
- Live preview + pagination (§3.5) — live preview present, debounced autosave present (800ms). **No pagination/auto-fit engine at all** (see §5.6/§17.1 below) — confirmed via `template-styles.ts`: fixed font-sizes/spacing per template, zero dynamic compression logic. PDF pagination is just Puppeteer/Chrome's native multi-page flow — content overflow correctly never truncates (accidentally satisfies half of §5.5), but nothing tightens spacing first.
- Template/style switching (§3.6) — template swap yes; independent style sub-controls (accent color/font/spacing density, §3.6 para 2) — **not present**. Each template is a fixed, non-customizable variant.
- Cover letter flow (§3.7) — present, matches template-matching-by-family loosely (formal/modern only, not inherited accent color from the resume template).
- AI/content-assist flow (§3.8) — **partially different feature, not the PRD's design.** PRD wants a _static/lightly-personalized phrase library_ filterable by job title, insert-and-edit (§8.5's whole psychological case rests on _recognition beats recall_ — editing a pre-written example). Jovra instead has an LLM rewrite-your-own-bullet action (`rewriteBulletAction`) — genuinely useful, but doesn't solve the _blank-page_ case the PRD is specifically targeting (there's nothing to rewrite if the field is empty). No phrase library exists.
- Autosave/versioning (§3.9) — present, matches closely (debounced, optimistic UI implied by instant local field update, "Saved" indicator per section).
- Export/download (§3.10) — present minus paywall/entitlement gate and format selection (PDF only, no DOCX, no plain-text fallback).
- Dashboard (§3.11) — **does not exist.** No document list, no thumbnails, no rename/duplicate/delete-a-document actions — there's nothing to list since there's only one document per account.
- Account/auth (§3.12) — **different mechanism, same intent.** PRD wants magic-link-only, deferred to last possible moment. Jovra uses email+password (bcrypt) + GitHub OAuth, both available immediately, plus a genuinely deferred-identity path via the anon-draft cookie (build fully, claim on signup) — arguably satisfies the _progressive registration_ psychology (§8.7) via a different mechanism, but not the specific "no password ever" promise.
- Localization (§3.13) — **not present.** No `locale` field on the document, no country-of-target inference, no visibility toggles for photo/DOB/marital-status (there's no photo/DOB/marital-status field at all — see §6.1/§9 below).

## 4. State machines

None of §4's five state machines are implemented as explicit state:

- **Document lifecycle** (§4.1) — no `status` field, no `Created→InProgress→Complete→Exported→Stale→Archived→Purged` — the resume just exists and gets edited; "complete" is never computed.
- **Section-level states** (§4.2) — no explicit `Hidden/Empty/PartiallyFilled/Valid/Invalid` per section (sections are conditionally rendered based on content presence, which is a much looser version of the same idea).
- **Entry states** (§4.3) — the undo-toast mechanism is a rough analogue of `Saved↔PendingDelete↔Deleted`, but there's no `Draft(New)`/`Editing(Expanded)` distinction — every entry form is always expanded (no accordion collapse-on-blur pattern from §3.4).
- **Template application state** (§4.4) — no `StyleDefault`/`StyleCustomized` sub-state, since there's no style-customization surface to have a sub-state for.
- **Entitlement state** (§4.5) — doesn't exist; nothing is gated.

None of this is a bug — it's the direct consequence of the scope cuts (no payment, no multi-doc, no style customization), but worth naming explicitly since the PRD treats these as load-bearing architecture, not incidental detail.

## 5. Business rules — rule-by-rule

| #    | Rule                                                              | Jovra status                                                                                                                                                                           |
| ---- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1  | Independent document snapshots                                    | N/A — no multi-document, so no shared-profile risk either                                                                                                                              |
| 5.2  | Free build/preview, paywall gates export fidelity                 | No paywall at all — export is unconditionally free and full-fidelity                                                                                                                   |
| 5.3  | Manual reorder always overrides default sort                      | **Yes** — dnd-kit reorder, keyboard-accessible (PR #32), no auto-re-sort anywhere                                                                                                      |
| 5.4  | Locale-based default visibility (photo/DOB/marital status)        | **No** — none of those fields exist                                                                                                                                                    |
| 5.5  | One-page-fit soft goal, never truncate                            | Half-true: never truncates (Chrome's native pagination), but no active compression                                                                                                     |
| 5.6  | Fixed compression order (line-height→spacing→font-size)           | **Not implemented** — no compression logic exists                                                                                                                                      |
| 5.7  | Template switch preserves unsupported-field data                  | Moot in practice — no template renders a strict subset of fields, so nothing is ever hidden                                                                                            |
| 5.8  | Cover letter is one-time seed, not live sync                      | **Yes**, verified — `generateCoverLetterAction` writes once, no ongoing binding                                                                                                        |
| 5.9  | Skill dedup case-insensitive                                      | **Yes**, but client-side only (`skills-form.tsx`, `.toLowerCase()` compare) — no DB-level unique constraint backing it, unlike the PRD's `UNIQUE (document_id, name_normalized)` (§10) |
| 5.10 | Deletion always soft first, with undo                             | Entry-level yes (5s, client-side only, no server recovery past that window); document-level N/A (no document delete surface)                                                           |
| 5.11 | Autosave is the only save mechanism                               | **Yes**                                                                                                                                                                                |
| 5.12 | Export renders from server-authoritative state, never client-only | **Yes**, and now doubly true post-Epic-1 — Puppeteer navigates to a real server-rendered page rather than any client-supplied HTML                                                     |

## 6. Edge cases by section

- **Personal details** (§6.1): no last-name-optional handling needed (single `fullName` string, no split first/last — sidesteps the whole edge case). No photo, so no photo-related edge cases apply. Non-Latin script / RTL — not verified, no explicit `dir="auto"` handling found.
- **Summary** (§6.2): blank renders blank (conditional section rendering) — matches. No character-count warning UI, just a hard `max(2000)` Zod cap (blocking, not advisory — PRD wants this warning-only, §7 table).
- **Employment** (§6.3): current-role toggle exists and matches PRD's toggle pattern exactly. Overlapping dates allowed (no cross-entry validation) — matches. Future start dates allowed — matches (no upper-bound check found). Free-text company field — matches ("Self-employed" etc. works fine, no entity validation).
- **Education** (§6.4): **no current/in-progress toggle** — schema has no `current` boolean for education entries at all (confirmed in both `Resume.ts` and `validations/resume.ts`), unlike employment. A student can't mark "Expected 2027" the way an employee can mark "Present." Real, concrete gap. GPA/grading — no dedicated field either way (folded into free-text `description`), so the "free text, not constrained numeric" requirement is trivially satisfied by omission.
- **Skills** (§6.5): dedup yes; no proficiency/rating UI at all (this actually matches the PRD's own recommended trade-off in §18.7 — "plain tags, no bars" — by coincidence rather than by reading that section). No large-list (50+) compact-wrap handling verified.
- **Links** (§6.6): moot — no Links section exists to have edge cases in. The one `website` field does auto-prefix `https://` (matches §6.6's specific rule, just for one field instead of a list).
- **Photo** (§6.7): moot — no photo feature.
- **Custom sections** (§6.8): empty-label-hides-section — not explicitly verified but plausible given conditional rendering pattern; duplicate section types allowed (no uniqueness constraint in schema) — matches.
- **Pagination edge cases** (§6.9): word-break/overflow-wrap for long tokens — not verified in `template-styles.ts` (no `overflow-wrap`/`word-break` rules found in the file). Multi-page allowed — yes, by default browser PDF pagination.
- **Multi-language/multi-script** (§6.10): no font-stack fallback verification done, no RTL support found.
- **Export & payment** (§6.11): payment-related edge case N/A (no payment). Two-tabs-editing-same-doc stale-write race — not specifically handled (autosave is last-write-wins per section save, no `updatedAt` conflict check found) — real, if narrow, gap.

## 7. Validation rules

PRD's core principle — **advisory-first, blocking-rare, block only what breaks rendering** — is _mostly_ honored but Jovra is a bit stricter than the PRD recommends in one place: character-length caps (`max(2000)` on summary/descriptions, `max(120)` on names, etc.) are **hard Zod validation errors (blocking)**, where the PRD explicitly wants these as **warning-only with a live counter** (§7 table, "Bullet/summary character length... Warning only"). A user who pastes a long paragraph into Summary gets a blocking Zod error, not a soft nudge. Everything else lines up: email format blocking-if-present, URL auto-prefix + no reachability check, date-range blocking exactly matches, skill non-empty/dedup blocking matches, HTML/script sanitization present (`sanitize-html`, applied to cover-letter body) — though sanitization in Jovra is scoped to the one rich-text field (cover letter body via Tiptap), not "all free-text fields" as the PRD's FR-18 specifies; plain resume text fields are just React-escaped, not separately sanitized (fine for XSS since React auto-escapes on render — the PRD's stricter blanket rule is arguably belt-and-suspenders on top of that, not a real gap).

## 8. UX/psychology

Most of §8's mechanisms are either present or moot-by-scope:

- Template gallery before content (§8.1) — present.
- Step wizard (§8.2) — **not present** (single-page, deliberate — see §3 above); Zeigarnik/foot-in-the-door argument doesn't apply to a non-wizard.
- Live WYSIWYG (§8.3) — present, and now genuinely WYSIWYG post-Epic-1 (same components, not just visually similar).
- Paywall psychology (§8.4) — N/A, no paywall.
- Phrase library (§8.5) — **not present** (AI rewrite is a different mechanism, doesn't solve blank-page-with-nothing-to-rewrite).
- Autosave indicator (§8.6) — present, per-section "Saved" labels.
- Magic-link auth (§8.7) — different mechanism (password+OAuth+anon-draft), see §3.12 above.
- Locale-aware defaults (§8.8) — N/A, no locale-sensitive fields exist.
- One-page auto-compression (§8.9) — **not present**, see §5.6.

## 9–10. Domain model & schema

Confirmed via `src/models/Resume.ts` and `src/lib/validations/resume.ts`:

- Single `Document`-equivalent (`Resume`) per user/anon-draft, no `Account`-owns-many-`Document`s aggregate — by design.
- No `PhotoAsset`, no `Locale` value object, no `LinksSection`/`LinkEntry`, no `CoverLetterLink` (cover letter is embedded in the same doc rather than its own linked document — simpler, but means a cover letter can't outlive/detach from its resume the way the PRD's model allows).
- No `TemplateSelection` value object beyond a bare `templateId` string enum — no accent color/font pairing/spacing density fields anywhere in the schema.
- `SkillEntry` has no `ProficiencyLevel`.
- Schema is a single embedded-subdocument model (Mongo, one collection) rather than the PRD's normalized-relational-with-`sort_order`-per-row design (§10) — array order _is_ sort order here, which is simpler and fine for Mongo but means no independent per-row soft-delete (`deleted_at`) at the DB level; the "soft delete" that exists is purely a client-side timer before the array write ever happens.
- No `document_events` table / append-only event log — no domain-event catalog (§12) exists beyond Vercel Analytics' page-view-level tracking, which is a different (and much shallower) layer.
- No `entitlements` table — matches the no-payment scope.
- `status` is not derived/cached anywhere (§10's "why status is derived" doesn't apply — there's no status field at all).

## 11–12. State machines & event flows (formal)

Not implemented as formal transition tables anywhere in code — covered qualitatively in §4 above. No event-sourcing/audit trail.

## 13. Architecture — shared render path

**This is the one section where Jovra now matches the PRD closely, and it's the section the PRD calls out as the single most important constraint in the whole system (§13.2).** `PaginationLayoutEngine`-equivalent doesn't formally exist as a named service, but the _substance_ of §13.2's requirement — preview and export must share one code path, not two independently-evolving renderers — is satisfied: `ResumePreview`/`CoverLetterPreview` React components render identically in the browser (live preview) and via Puppeteer navigating to `src/app/print/*` Server Component pages (export). No `PaginationLayoutEngine` domain service exists because there's no pagination/compression logic to share (§5.6 gap above) — the shared _rendering_ is real; shared _pagination logic_ is moot because pagination logic doesn't exist yet.

Service boundaries (§13.5) — Jovra is a single Next.js monolith (Builder API + Rendering + Content-Assist all live in the same app/`actions/*`), not separated deployable services. Reasonable for this project's scale; would need real separation only if the PRD's SaaS-scale NFRs (§16.6, horizontal worker scaling) ever became real requirements.

## 14–16. User stories, FRs, NFRs

Spot-checking the highest-signal acceptance criteria:

- "Reloading after 'Saved' shows no data loss" (§14, Trusting the tool epic) — holds, verified functionally via the E2E suite and the autosave debounce design.
- "Exported PDF visually identical to last-viewed preview" (§14, Exporting epic; FR-11) — **now genuinely true post-Epic-1**, stronger than before (same component tree, not just same intent).
- "Switching templates round-trips with zero data loss" (§14, Switching templates epic; FR-20) — holds, since no template hides any field (nothing to lose).
- FR-2 (section list) — missing `Links` as its own repeatable section (folded into one `website` string).
- FR-8 (auto-compress pagination) — **not met**.
- FR-9 (phrase library) — **not met** (different AI mechanism).
- FR-10/FR-11 (entitlement gate + parity) — parity met, gate N/A.
- FR-15 (locale-driven field visibility) — **not met**, no locale concept.
- FR-19 (photo upload) — **not met**, no photo feature.
- NFR 16.3 (encryption at rest for PII) — not verified this pass; MongoDB Atlas's own at-rest encryption likely covers storage-layer encryption by default, but no field-level encryption exists in the app layer — worth a dedicated look if this ever matters beyond a portfolio piece.
- NFR 16.4 (accessibility, keyboard-operable drag) — top-level section reorder has a keyboard path (PR #32); individual entry reorder uses up/down buttons (also keyboard-operable) — this NFR is substantially met.
- NFR 16.5 (i18n, RTL) — not met, not attempted.

## 17. Hidden business rules

- 17.1 (auto-shrink algorithm) — not implemented (see §5.6).
- 17.2 (debounced batched autosave) — implemented (800ms debounce, confirmed in `use-autosave.ts`).
- 17.3 (free vs. gated templates as a strategy lever) — N/A, all three templates are free.
- 17.4 (invisible locale-based field defaults) — N/A, no such fields.
- 17.5 (silent skill dedup) — **implemented correctly**, matches the PRD's exact intent (no error message, just silently ignored — confirmed in `skills-form.tsx`'s comment, which independently arrived at the same reasoning as this PRD section).
- 17.6 (soft-delete retention as invisible insurance) — **not implemented** the way the PRD means it (see §5.10 above — no server-side recovery window past the 5s client toast).
- 17.7 (export always re-renders server-authoritative state) — **implemented**, and now more robustly true post-Epic-1.
- 17.8 (phrase library graceful fallback) — N/A, no phrase library.
- 17.9 (cover-letter snapshot enables safe divergence) — **implemented**, matches.

## 18. Trade-offs

Jovra's actual trade-offs mostly _agree_ with the PRD's reasoning where the feature exists, and simply _don't face_ the trade-off where the feature was cut entirely (no paywall means no §18.5-style validation-strictness tension around monetization pressure; no multi-document means §18.2's shared-profile-vs-independent-snapshots debate never comes up). The one place Jovra's own choice runs slightly _against_ the PRD's explicit recommendation is §18.5 (validation strictness) — Jovra's hard character-length caps are stricter than the PRD's "advisory-first" position, as noted in §7 above.

## What this means for a next backlog (not decided here, just surfaced)

Ranked by how load-bearing the PRD considers each gap (not by build effort):

1. **Education "current/in-progress" toggle** — small, concrete, matches an existing pattern (employment already has it) — cheapest real gap to close.
2. **Links section as its own repeatable list** (LinkedIn + generic) — currently a single string; PRD treats this as a first-class, common-enough field to deserve its own icon/type.
3. **Soft validation for length caps** — swap blocking Zod max-length errors for warning-only UI on the free-text fields, matching §7's explicit "advisory-first" principle this project otherwise already follows for every other validation rule.
4. **Server-recoverable soft-delete window** — extend the existing 5s client-side undo into an actual short server-side recovery window past that, closing the real (if narrow) data-loss gap in §5.10/§17.6.
5. **One-page auto-compression** — the largest, most architecturally novel gap (§5.5/§5.6/§17.1) — no small version of this exists; would need real design work (compression order, step sizes) before implementation.
6. **Static phrase/example library** — distinct from the existing AI rewrite feature, targets the _blank field_ case specifically.
7. **Multi-document / dashboard** — the single largest scope gap, and the one most explicitly a _deliberate, discussed, memory-documented_ cut, not an oversight — only reconsider if the project's goals change from "portfolio piece" to "real product."
8. Photo upload, locale-aware field defaults, DOCX export, entitlement/paywall — all N/A to current scope, not recommended unless scope itself changes.
