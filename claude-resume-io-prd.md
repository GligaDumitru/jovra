# Resume.io Core Builder — Rebuild Specification

### Product Requirements Document & Software Design Specification

**Scope:** Resume builder and cover letter builder only. Premium paywalls are modeled only as an entitlement boundary (what gets locked/unlocked), never as a pricing or billing system. Coaching, courses, marketing pages, and AI upsells are excluded except where AI content assistance is inseparable from writing a resume or cover letter (e.g., phrase suggestions, bullet generation, resume-to-cover-letter generation).

**Premise:** Resume.io disappeared overnight. This document gives a new engineering and product team everything needed to rebuild the core builder from a blank repository: why it works the way it does, not just what it looks like.

**Grounded in:** publicly observable product behavior (resume.io's own help center and template/marketing pages) plus standard practice for ATS-facing document builders, reconstructed and extended with the reasoning a product team would actually have used. Where the original implementation is not publicly knowable (e.g., exact schema, exact algorithm constants), this document specifies the _design a competent team would choose_ and states the reasoning, flagged as such.

---

## Table of Contents

1. Product Vision and Business Goals
2. Complete User Journeys
3. Every Builder Flow
4. Every State Transition
5. Business Rules
6. Edge Cases by Section
7. Validation Rules
8. UX Decisions and Psychological Rationale
9. Internal Domain Model
10. Recommended Database Entities
11. State Machines
12. Event Flows
13. Architecture: Separating Data from Rendering
14. User Stories
15. Functional Requirements
16. Non-Functional Requirements
17. Hidden Business Rules Users Never Notice
18. Trade-offs and Alternative Design Decisions
19. Feature Rationale Ledger (Problem / Why / What-If-Absent, at a glance)

---

## 1. Product Vision and Business Goals

### 1.1 Vision statement

_"Anyone should be able to turn a messy work history into a document a recruiter trusts in under fifteen minutes, without knowing anything about design, typography, or what an ATS is."_

The product is not "a document editor." It is a **confidence machine**: it takes an anxious, self-doubting job seeker and outputs an artifact that looks like it was made by a professional, because looking professional is itself the product. The resume's content is the user's; the credibility signal is the product's.

### 1.2 The actual job-to-be-done

Users don't want "a resume." They want:

- To stop looking at a blank page and start feeling in-motion on their job search.
- To not embarrass themselves with a document that looks homemade next to a candidate who paid a designer.
- To pass an ATS parser they don't understand and can't test against.
- To finish tonight, not next weekend.

Every builder decision downstream (wizard steps, templates-first flow, phrase libraries, one-page auto-fit) is in service of these four things, not of "flexibility" or "power," which is what a naive spec would optimize for.

### 1.3 Primary business goals

| Goal                                                            | Why it matters                                                                                                   | How the builder serves it                                                                                                                      |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Convert free users to paid export**                           | Export (PDF/DOCX) is the moment of real value delivery; it's the natural, non-manipulative place to meter        | Users can build and fully preview a resume for free; the paywall sits at the export/download action, after emotional investment, not before it |
| **Minimize time-to-first-value**                                | Job seekers are impatient and often mid-panic (recently laid off, deadline tonight); slow onboarding = lost user | Magic-link auth (no password), template-first flow, guided wizard with pre-filled example content                                              |
| **Maximize completion rate**                                    | An abandoned half-filled resume converts to nothing and never gets exported                                      | Step-by-step wizard instead of one long form; progress indicator; autosave so nothing is lost                                                  |
| **Build a repeat-use habit across a job search (weeks/months)** | A job search isn't a single session; users return to tailor per application                                      | Dashboard of saved/duplicable documents; per-document independence so tailoring one doesn't corrupt others                                     |
| **Produce output that survives ATS parsing**                    | If the resume never reaches a human, the whole product fails its core promise                                    | Constrained, semi-fixed section schema and templates (not freeform design) so text stays machine-readable regardless of visual theme           |
| **Make the visual result look "worth paying for"**              | The entire monetization strategy rests on the export being visibly better than what the user could make in Word  | Professional-grade templates, live WYSIWYG preview, auto-fit-to-one-page layout engine                                                         |

### 1.4 Anti-goals (explicitly out of scope for the builder)

- Full creative-design freedom (Canva-style free-form canvas). This would break ATS parseability and blow up support/QA surface area.
- A single unified "career profile" that silently propagates edits across all of a user's documents. Real users apply to different roles with deliberately different framings; silent propagation would be a footgun, not a feature (see §18.4).
- Job-description-specific AI tailoring as a _builder_ feature — that is a separate, adjacent product surface (explicitly excluded per scope).

### 1.5 Success metrics the builder should be instrumented for

- **Wizard completion rate** (started → reached final step)
- **Time to first export attempt**
- **Section fill rate** (which sections users skip — signals confusing UX or genuinely optional content)
- **Template switch count per document** (high churn = template gallery isn't converging users fast enough)
- **Autosave failure rate** (silent data loss is the single worst failure mode this product can have)
- **Export success rate** (attempted → PDF actually renders and downloads)
- **Return-edit rate** (does a user come back and duplicate/tailor a resume for a second application — the real habit signal)
- **One-page-fit intervention rate** (how often the auto-shrink algorithm has to compress content — a proxy for whether the default template density is right)

---

## 2. Complete User Journeys

### 2.1 Personas

- **P1 — First-timer:** Little to no resume, anxious, needs the most hand-holding and example content.
- **P2 — Updater:** Has an old resume (possibly imported/pasted), needs to refresh and reformat.
- **P3 — Active applicant:** Applying to many roles in parallel, needs to tailor and duplicate quickly.
- **P4 — Cover-letter-only user:** Already has a resume elsewhere, just needs a matching cover letter fast.
- **P5 — Mobile user:** Editing from a phone between commitments, often just fixing one field or checking the preview.
- **P6 — Non-native English / non-US-format user:** Needs different section conventions (photo, date-of-birth, marital status norms differ by country).

### 2.2 Journey A — First-time user, zero to exported PDF

1. Lands on marketing page or search result for "[job title] resume template."
2. Sees template gallery filtered by the job title/industry context (reduces the paradox-of-choice — see §8).
3. Picks a template → prompted to sign in via magic link (email only, no password) _after_ showing enough value to justify the friction (template preview), not before.
4. Enters the step wizard: Personal Details → Summary → Employment History → Education → Skills → (optional) Links/Custom Sections → Finalize/Preview.
5. At each step, sees a live-rendering preview of the actual template on the right/bottom of the screen, updating on every keystroke (debounced).
6. Hits a blank-page moment on Summary or first bullet → opens the built-in phrase/example library, inserts and edits an example rather than starting from nothing.
7. Reaches Finalize step → full-document preview, pagination shown, one-page-fit warning if content overflows.
8. Clicks Download → **paywall interstitial** appears (this is the first hard stop in the entire flow).
9. Subscribes (out of scope) or exports the free-tier format (plain text) as a fallback.
10. Downloads PDF. Document is saved to the dashboard automatically; no explicit "save" action ever required.

**Failure branches:** user abandons at any step → draft persists silently (autosave) → re-entry via dashboard or a re-engagement email picks up exactly where they left off, defaulting back into the wizard step where they stopped, not step 1.

### 2.3 Journey B — Returning user tailoring for a new application

1. Logs in (magic link) → dashboard shows existing documents with name, last-edited date, and a thumbnail preview.
2. Duplicates an existing resume (does **not** edit the original in place) → gives the new copy a distinguishing internal name (defaults to "[Original name] copy" or the new target company/role, auto-suggested).
3. Edits Summary and Skills to match the new target role; reorders or trims Employment History bullets.
4. Re-exports. Original resume is untouched and still exportable as-is.

This journey is why documents are **independent snapshots, not views over one shared profile** (see §5.1, §18.4) — tailoring must never risk corrupting a resume already in play with another employer.

### 2.4 Journey C — Cover letter generated from an existing resume

1. From the dashboard or from inside a finished resume, user selects "Create matching cover letter."
2. System pre-fills applicant name/contact from the resume; user adds recipient company + hiring manager name (or leaves "Hiring Manager" as a safe default).
3. System offers to auto-draft body content from resume content (experience highlights → cover letter paragraphs) as a **one-time generation**, not a live sync — user edits freely afterward without fear of being overwritten.
4. Template defaults to the **visually matching cover letter template** for the source resume's chosen template family (same accent color, font, header style) so the two documents look like a set when submitted together.
5. User edits, previews, exports (same paywall gate).

### 2.5 Journey D — Template switch mid-edit

1. Mid-wizard, user opens template gallery and picks a different template.
2. All entered content is preserved and re-flowed into the new template's layout; only presentation (columns, fonts, iconography, section order defaults) changes.
3. If the new template supports fewer optional fields (e.g., no photo slot), that data is retained internally but hidden, not deleted — switching back restores it.

### 2.6 Journey E — Abandonment and resume

1. User closes the tab mid-Employment-History entry.
2. Autosave has already persisted every completed field (debounced ~1–2s of inactivity).
3. Days later, user clicks an email link ("Your resume is 60% done") or revisits the dashboard.
4. Builder reopens at the last active step with all data intact, including the in-progress (uncommitted-looking) entry.

### 2.7 Journey F — Mobile-constrained editing

1. User opens the dashboard on a phone to fix a typo or check how the PDF looks before an interview.
2. Wizard collapses to single-column: form fields stacked above a collapsible/tappable live preview (full split-screen WYSIWYG is not viable on small viewports).
3. Heavy interactions (drag-to-reorder, template gallery grid) get touch-adapted equivalents (up/down buttons as a fallback to drag handles; swipeable template carousel).
4. Export still works, opening the platform's native share/download sheet.

---

## 3. Every Builder Flow

### 3.1 Entry flow

Landing/search → (optional) job-title or industry selection → **template gallery**, pre-filtered by that context. The gallery is the true entry point of the builder, not a bare "create resume" button — it front-loads the aesthetic decision so it never has to interrupt the content-writing flow later.

### 3.2 Template selection flow

- Grid of template thumbnails, filterable by style family (Modern, Creative, Professional, Simple, ATS-friendly).
- Hover/tap → larger preview.
- Select → creates a new Document bound to that Template (see §9) and enters the wizard.
- Can be re-entered at any later time from within the builder without losing content (§2.5).

### 3.3 Resume builder step (wizard) flow

Canonical step order, each a distinct route/state:

1. **Personal Details** — name, target job title, email, phone, city/region, optional photo, optional summary teaser.
2. **Professional Summary** — 2–4 sentence pitch.
3. **Employment History** — repeatable entries (see §3.4).
4. **Education** — repeatable entries.
5. **Skills** — tag/rating list.
6. **Links** — LinkedIn/portfolio URLs (optional).
7. **Additional/Custom Sections** — references, languages, certifications, awards, publications, volunteering, or a fully custom-labeled section.
8. **Finalize/Preview** — full-page WYSIWYG, pagination check, download CTA.

Users can jump non-linearly via a persistent left-hand step navigator (this is not a strict linear wizard after the first pass — linearity is only enforced on the _first_ document creation to establish momentum; see §8.2) plus **section visibility toggles** so unused sections (e.g., References) don't clutter the flow.

### 3.4 Section-level CRUD flow (repeatable sections: Employment History, Education, Custom)

- **Add entry:** "+ Add [experience/education/…]" appends a new, blank, expanded entry form at the top or bottom (top for experience, to reinforce reverse-chronological convention) of the list.
- **Edit entry:** click-to-expand accordion; collapses to a one-line summary (role @ company, dates) when not focused, so long histories stay scannable.
- **Reorder entries:** drag handle (three-dot grip) on the left of each collapsed row; manual reorder always overrides any default chronological sort — the system suggests order, it never silently re-sorts a user's explicit arrangement.
- **Delete entry:** trash icon → soft-delete with an "Undo" toast (few-second window) before hard removal from the working document.
- **Per-bullet content:** each experience entry has its own repeatable bullet-point list with the same add/reorder/delete micro-pattern, and an inline "insert example bullet" affordance pulling from the phrase library scoped to that job title.

### 3.5 Live preview & pagination flow

- Every field commits to local state on change (not on blur) and re-renders the preview pane with a short debounce (~150–300ms) to avoid layout thrash on every keystroke.
- Preview is paginated exactly as the export will be (WYSIWYG parity is a hard requirement — see §13).
- When content would overflow the template's one-page target, the **layout engine** progressively tightens (line-height → margins → font size, in that priority order) before allowing a second page (see §5.6, §17.1).

### 3.6 Template/style switching flow

- Independent of content: switching template re-applies layout/typography rules to the same underlying document JSON.
- Style sub-controls (accent color, font pairing, spacing density) are adjustable **within** a template without triggering a full template switch, and persist per-document (a user's chosen palette isn't reset if they nudge spacing).

### 3.7 Cover letter flow

- **New standalone:** blank cover letter, freeform body text box, template gallery filtered to cover-letter-matching designs.
- **Generated from resume:** one-time content draft assembled from the resume's summary/top experience bullets, inserted into the body text box as fully editable plain text — never regenerated automatically after the user starts editing.
- Recipient block: company name, hiring manager name (optional; defaults to a safe generic salutation if omitted), date.
- Same template-matching, live-preview, and export mechanics as the resume flow.

### 3.8 AI/content assist flow (in-scope: resume & cover letter content only)

- **Phrase/example library:** static or lightly-personalized bank of pre-written bullet points and summary lines, filterable by the job title entered in Personal Details. Insert-and-edit, never auto-applied.
- **Bullet rewrite assist:** takes a user-drafted bullet and offers a rewritten version emphasizing action verbs/metrics; user accepts, edits, or discards. Never silently overwrites.
- **Resume → cover letter draft generation:** described in §3.7 — one-time, editable, not "smart" beyond template substitution of resume facts into letter-shaped prose.

### 3.9 Save/autosave & versioning flow

- No explicit save button anywhere in the builder. Every discrete change (field blur, entry reorder, template switch) triggers a debounced autosave call.
- Optimistic UI: the field visually accepts the change instantly; the network write happens in the background, with a small persistent "Saved"/"Saving…"/"Offline — retrying" indicator so users trust that nothing is lost (this indicator exists specifically to counter anxiety, see §8.6).
- No user-facing version history in the core builder (out of scope for a v1 rebuild) — "undo" is limited to the soft-delete toast (§3.4) and browser-level undo within a text field.

### 3.10 Export/download flow

1. User clicks Download (from Finalize step or dashboard).
2. Entitlement check: does this account have export access?
   - **No →** paywall interstitial (subscription flow, out of scope) _or_ the free-tier plain-text export path.
   - **Yes →** proceed.
3. Format selection (PDF default; DOCX where the template supports it — some richly-styled templates are PDF-only because DOCX can't reliably reproduce their layout, see §18.6).
4. Export job renders server-side from the same document JSON + template definition that produced the on-screen preview (§13), guaranteeing pixel parity.
5. File streams to the browser as a download; the event is logged (§12) and the document's "last exported" timestamp updates for dashboard sorting.

### 3.11 Document management / dashboard flow

- List of all documents (resumes and cover letters together or filterable), each with thumbnail, name, type, last-edited date, last-exported date.
- Actions per document: Edit, Duplicate, Rename, Delete (soft-delete with recovery window), Download, "Create matching cover letter" (resumes only) / "Attach to resume" (cover letters only).

### 3.12 Account/auth flow

- Email-only entry point (magic link) — no password creation step, no account-detail form, deferred entirely until the user needs something that requires persistent identity (saving past step 1, or exporting).
- This is **progressive registration**: identity is captured at the last possible moment that still lets the product function, to keep the top of the funnel as wide as possible (see §8.7).

### 3.13 Language/localization flow

- Resume document language is a property of the document (not just the UI language) — a user can build a resume in German while browsing the product in English.
- Country-of-target inference (from chosen language, or explicit selector) toggles the _default visibility_ of culturally-variable fields: photo, date of birth, marital status, nationality — visible by default for markets where norm-compliant (e.g., much of continental Europe) and hidden by default for markets where inclusion creates legal/discrimination risk for the candidate (notably the US) — see §5.4, §17.4.

---

## 4. Every State Transition

### 4.1 Document lifecycle (top-level state machine)

| State                                 | Meaning                                                 | Entry trigger                            | Exit transitions                                                                         |
| ------------------------------------- | ------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `Created`                             | Template chosen, document row exists, zero content      | Template selected                        | → `InProgress` (first field saved)                                                       |
| `InProgress`                          | At least one field filled, required sections incomplete | Any field save                           | → `Complete` (all required sections valid) · → `Archived` (user deletes)                 |
| `Complete`                            | All required sections pass validation, ready to export  | Last required field becomes valid        | → `Exported` (successful download) · → `InProgress` (user edits again — re-entrant)      |
| `Exported`                            | At least one successful export has occurred             | Export job succeeds                      | → `InProgress` (further edits — state regresses, `hasUnexportedChanges` flag turns true) |
| `Stale` _(flag, not exclusive state)_ | Document has edits since its last export                | Any edit after `Exported`                | Cleared when a new export succeeds                                                       |
| `Archived` (soft-deleted)             | Hidden from dashboard, recoverable                      | Delete action                            | → `InProgress`/`Complete` (restore) · → `Purged` (retention window elapses)              |
| `Purged`                              | Hard-deleted, unrecoverable                             | Retention window elapses (e.g., 30 days) | — (terminal)                                                                             |

Note: `Complete` is a computed status (derived from section validity), not a manually-set flag — the system should never ask "are you done?"; it should know.

### 4.2 Section-level states (per section instance within a document)

`Hidden` (toggled off, e.g. user disabled References) → `Empty` (visible, no data) → `PartiallyFilled` (some but not all required fields) → `Valid` (passes validation) ⇄ `Invalid` (was valid, edit broke a required field, e.g. cleared a date).

### 4.3 Repeatable entry states (Experience/Education/Custom entries)

`Draft(New)` (just added, expanded, unsaved) → `Saved(Collapsed)` → `Editing(Expanded)` (re-opened) → `Saved(Collapsed)` (blur/close) → `PendingDelete` (trash clicked, undo toast showing) → `Deleted` (undo window expires) — with `PendingDelete → Saved(Collapsed)` if Undo is clicked.

### 4.4 Template application state

`Browsing` (gallery open, no commitment) → `Previewing` (hover/tap shows larger preview, non-destructive) → `Applied` (selected; document's `templateId` updates, content re-flows) → back to `Browsing` any time from within the builder.

Sub-state per applied template: `StyleDefault` → `StyleCustomized` (accent color/font/spacing changed from the template's defaults) — customizations persist independently of future template switches only insofar as the new template supports an equivalent control (see §5.7).

### 4.5 Entitlement / export-gating state

`Free` → (export attempted) → `PaywallShown` → `CheckoutInProgress` (out of scope) → `Entitled` → `Exported`. A user who is `Entitled` skips `PaywallShown` on all future export attempts for the life of their entitlement. This state machine is intentionally the _only_ place billing logic touches the builder — the builder only ever asks "is this account entitled to export in format X, yes/no."

### 4.6 Cover letter ↔ resume linkage state

`Standalone` (created from scratch, no source resume) — `GeneratedFrom(resumeId)` (content seeded once from a resume) — both are terminal linkage states; there is deliberately **no** `SyncedWith(resumeId)` live-binding state, because live sync would mean an unrelated later edit to the resume silently rewrites a cover letter the user may have already submitted (see §18.4 for the rejected alternative and why).

### 4.7 Master transition diagram (textual)

```
Document:  Created -> InProgress -> Complete -> Exported <-> InProgress(stale)
                          |                                        |
                          v                                        v
                       Archived  ------------------------------> Purged

Section:   Hidden -> Empty -> PartiallyFilled -> Valid <-> Invalid

Entry:     New -> Saved <-> Editing ; Saved -> PendingDelete -> Deleted (or -> Saved via Undo)

Template:  Browsing <-> Previewing -> Applied(StyleDefault -> StyleCustomized)

Export:    Free -> PaywallShown -> Checkout -> Entitled -> Exported
```

---

## 5. Business Rules

1. **5.1 Documents are independent snapshots, not views over a shared profile.** Duplicating a resume copies its data; there is no live link back to the original, and no single "master profile" silently feeds every document. _Rationale:_ job seekers deliberately present themselves differently per role; a shared-profile model would mean an edit made for Job A silently mutates the resume already submitted for Job B.
2. **5.2 Free tier permits unlimited creation and editing; the paywall gates export fidelity, not access to the builder.** Free users can always fully build and preview a document and export a bare plain-text version; premium unlocks PDF/DOCX, additional templates, duplication limits beyond a small free cap, and shareable tracked links.
3. **5.3 Manual ordering always wins over suggested/default ordering.** The system defaults new entries to reverse-chronological position but never auto-re-sorts a list the user has manually reordered.
4. **5.4 Culturally-sensitive personal fields default their visibility by target locale, not globally.** Photo/DOB/marital status default _visible_ for locales where expected (e.g., DACH region) and default _hidden_ for locales where their presence creates legal/bias risk for the candidate (e.g., US/UK/Canada) — user can always override the default explicitly.
5. **5.5 One-page-fit is a soft system goal enforced by the layout engine, not a hard user-facing rule.** The system will automatically compress spacing/type size before allowing overflow to a second page, and will allow a second (or later) page rather than truncating content — content is never silently deleted to make something fit.
6. **5.6 The layout engine's compression order is fixed:** line-height → paragraph/section spacing → font size — in that order — before page-break is allowed, because this order preserves _readability_ longest (shrinking text first is the change a reader notices fastest and penalizes credibility most).
7. **5.7 Template switching preserves all entered data even for fields the new template doesn't render** (e.g., photo on a photo-less template) — the field is hidden, not deleted, and reappears if the user switches to a template that supports it again.
8. **5.8 A cover letter generated from a resume is a one-time content seed, never a live sync**, so a later resume edit can never silently alter a cover letter already sent/downloaded.
9. **5.9 Skill/tag entries are deduplicated case-insensitively** on add (adding "JavaScript" when "javascript" already exists is treated as a duplicate and rejected/merged) to keep the rendered list clean and avoid look-alike duplicate rows that read as careless to a recruiter.
10. **5.10 Deletion is always soft first.** Every destructive action (entry delete, document delete) has an undo window before permanent removal, because irrecoverable data loss in a job-search tool (often written under time pressure, late at night) is a trust-ending event.
11. **5.11 Autosave is the only save mechanism; there is no unsaved-changes-lost state reachable in normal use.** Any interaction that changes data must be persisted (or queued for retry while offline) without a user-initiated save step.
12. **5.12 Export always renders from the server-authoritative document + template pairing, never from client-only state**, so what downloads is guaranteed identical to what passed validation and what was last auto-saved.

---

## 6. Edge Cases by Section

### 6.1 Personal Details

- No last name provided (some cultures use single names) → last name treated as optional, not required.
- Extremely long name/title strings → layout engine truncates or wraps per template rules, never overflows the header box.
- Non-Latin scripts (Arabic, CJK, Cyrillic) → font stack must include fallback glyphs per template; RTL scripts (Arabic/Hebrew) need mirrored header layout, not just font support.
- Missing/never-uploaded photo on a template that expects one → template falls back to a placeholder silhouette or gracefully collapses the photo slot rather than leaving a broken image icon.
- Photo uploaded with extreme aspect ratio or huge file size → client-side crop-to-template-aspect + server-side re-compress/resize before storage.

### 6.2 Professional Summary

- Left empty → section is allowed to render blank/omitted rather than showing placeholder lorem-ipsum-like text in the export (a common competitor bug).
- Drastically over length (pasted paragraph instead of a pitch) → soft character-count warning, not a hard block, since some templates/roles legitimately want more.
- Pasted content containing rich formatting (from Word) → sanitized to plain text on paste to avoid broken inline styles bleeding into the template's typography.

### 6.3 Employment History

- Current/ongoing role → explicit "I currently work here" toggle sets end date to a rendered "Present" rather than requiring a real date the user has to remember to update.
- Overlapping date ranges across entries (freelance + full-time simultaneously) → allowed; no cross-entry date validation, because it's a legitimate real-world scenario.
- Future start date (upcoming job) → allowed with no warning; users sometimes build a resume for a role they've already accepted, or model a "starting" date deliberately.
- Self-employment / no company name → "Company" field accepts free text ("Self-employed," "Independent Contractor") rather than requiring a registered entity name.
- Long employment gaps → no system-level flag or shaming UI; gap handling is a content/coaching concern, not a builder validation concern.
- Single-day or very short roles → dates allowed to be identical (start = end).

### 6.4 Education

- No formal education entered → section can be fully hidden without blocking export; nothing in the builder requires a degree to exist.
- In-progress degree → "Expected [date]" pattern via the same current-role toggle pattern as employment.
- Non-standard grading (percentage, honours classification, no GPA at all) → GPA field is free text/optional, not a constrained numeric-only field, to support international grading systems.
- Multiple credentials at the same institution → each is its own entry; no forced grouping.

### 6.5 Skills

- Zero skills → allowed; section hides.
- Very large skill list (50+) → layout engine wraps into multi-column/compact chip rendering rather than pushing everything onto extra pages; a soft warning suggests trimming to the most relevant ones.
- Duplicate/near-duplicate entries → deduplicated per §5.9.
- Skill "level" indicator (e.g., a dot/bar rating) → optional per template; some templates render skills as plain tags only, since self-rated proficiency bars are a known point of recruiter skepticism (flagged as a UX trade-off in §18.7).

### 6.6 Links

- Malformed URL → auto-prefix `https://` if the scheme is missing rather than hard-rejecting; no live reachability check (the system cannot and should not try to "browse" the user's LinkedIn to confirm it's real).
- Non-LinkedIn professional links (GitHub, portfolio, Behance) → generic "Website/Portfolio" link type alongside a first-class LinkedIn field, since LinkedIn is common enough to deserve its own icon/field.

### 6.7 Photo

- Inappropriate/offensive uploaded image → the builder has no automated moderation; this is a real operational risk flagged for the trust & safety backlog (see §16.7), not solved by the core builder spec.

### 6.8 Custom Sections

- Empty custom section label → section is not rendered until both a label and at least one entry exist.
- Duplicate section types added twice (two "Certifications" sections) → allowed; no uniqueness constraint on section type, since users may legitimately want two visually separated groups.
- Excessive number of custom sections → pushes the document past the one-page compression budget into additional pages (§5.5/5.6), which is the intended escape valve rather than a hard cap on section count.

### 6.9 Template & Pagination

- Content overflows even after full compression → allow a second page (and a third, etc.) rather than truncate; show a persistent (non-blocking) "your resume is now 2 pages" indicator, since 1-page is a strong best practice but not a hard rule for senior/academic resumes.
- CJK or very long unbroken tokens (URLs, long compound words) → template CSS must permit word-break/overflow-wrap so a single field can't blow out a fixed-width column.
- Mixed left-to-right and right-to-left content in the same document (e.g., an Arabic name plus English work history) → per-field directionality (`dir="auto"`) rather than a single whole-document direction flag.

### 6.10 Multi-language / Multi-script

- Diacritics and accented characters → full Unicode support end-to-end (input, storage, PDF font embedding) — a resume with "É" rendering as "?" in the exported PDF is a catastrophic failure for a document whose entire purpose is a first impression.
- Font glyph coverage gaps → template font stacks need verified fallback fonts per supported language, checked at design time, not left to the renderer to silently substitute a mismatched system font.

### 6.11 Export & Payment

- User completes payment but the export job fails mid-render → entitlement is already granted (billing succeeded), so the export must be automatically retried/re-queued rather than requiring the user to pay again or manually retry into a void.
- Two browser tabs editing the same document → last-write-wins per field-level autosave call is acceptable for a single-user document editor (no real-time collaboration requirement), but the client should detect a stale local copy (e.g., via a version/updatedAt check) and warn before an overwrite that would lose the other tab's changes.

---

## 7. Validation Rules

Validation in this product must be **advisory-first, blocking-rare**. A resume builder that blocks a user from finishing because of a formatting nit is actively harmful — it's competing with the user simply giving up on their job search that night. The rule of thumb: **block only what would break rendering or export; warn (never block) everything that's merely bad practice.**

| Field / Section                            | Rule                                                                              | Enforcement level                                                                                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email                                      | Standard email regex                                                              | Blocking (only if provided — field itself is optional at the section level, required only at export time if the template renders a contact block) |
| Phone                                      | Loose pattern (digits, spaces, `+`, `-`, `()`); no hard country-format validation | Warning only                                                                                                                                      |
| URL (Links section)                        | Auto-prefix scheme if missing; basic shape check                                  | Warning only                                                                                                                                      |
| Date ranges                                | `startDate <= endDate` unless "Present" toggle is on                              | Blocking (prevents nonsensical rendered output like "2020–2018")                                                                                  |
| Required identity fields for export (name) | At least a first name must exist                                                  | Blocking at export time only, never mid-edit                                                                                                      |
| Bullet/summary character length            | Soft max tuned per field (e.g., ~200 chars/bullet, ~500 chars/summary)            | Warning only, with live counter                                                                                                                   |
| Image upload                               | Max file size (e.g., 10MB pre-compression), allowed types (JPEG/PNG/WebP)         | Blocking (technical constraint, not a content judgment)                                                                                           |
| Skill tag                                  | Non-empty, deduplicated case-insensitively, max length (e.g., 40 chars)           | Blocking on empty/duplicate, otherwise none                                                                                                       |
| Custom section label                       | Non-empty if the section has any entries                                          | Blocking only at the point the section would render with no title                                                                                 |
| Rich text paste                            | Stripped to plain text / limited markup (bold/italic only) on paste               | Silent sanitation, not a user-facing error                                                                                                        |
| All free-text fields                       | HTML/script tag stripping                                                         | Silent sanitation (security, not content validation — see §16.6)                                                                                  |

**Why advisory-first:** the product's competitive alternative is Microsoft Word, which never blocks anything. Any validation strict enough to feel like "fighting the software" pushes the user back to a blank Word document, which is the exact failure this product exists to prevent.

---

## 8. UX Decisions and Psychological Rationale

Each decision below is stated as: **What we did → What problem it solves → Why it works psychologically → What breaks if we removed it.**

### 8.1 Template gallery before content entry

**What:** users pick a visual template before writing a single word.
**Problem solved:** decision paralysis and blank-page anxiety are two separate problems; solving them one at a time is easier than solving both simultaneously.
**Why it works:** an aesthetic choice is low-stakes and fast (30 seconds), and making it first gives the user a visible, finished-looking "container" to fill — this is the **IKEA effect** in reverse: seeing a professional shell primes the user to believe their content will look professional too, lowering the activation energy to start writing.
**If removed:** users would face an empty content form with no visual payoff, correlating strongly with higher early-funnel drop-off (this is the same reason page builders and slide tools lead with template pickers, not blank canvases).

### 8.2 Step-by-step wizard (not one long form) — but escapable after first pass

**Problem solved:** cognitive overload from seeing every field a resume could ever need at once.
**Why it works:** each step is a small, completable unit — this creates repeated small "commitment and consistency" moments (each completed step makes finishing the next one more likely, per Cialdini's foot-in-the-door principle), and a visible progress indicator triggers the **Zeigarnik effect** — people remember and feel pulled back to unfinished tasks, which is exactly the psychological hook that drives users to reopen an abandoned draft.
**Why it's escapable later:** once a document exists, forcing strict linearity again would annoy a user who just wants to fix one date; only _first-time_ creation benefits from forced sequence, because that's the only moment momentum needs engineering.
**If removed:** a single giant form measurably increases abandonment in every comparable product category (checkout flows, onboarding flows) — same mechanism applies here.

### 8.3 Live WYSIWYG preview

**Problem solved:** users can't visualize "will this look good?" from a form; uncertainty about the end result is a major source of hesitation to keep entering data.
**Why it works:** instant visual feedback closes the loop between effort and reward on every keystroke — a micro dose of the IKEA effect delivered continuously, and it lets non-designers self-correct (shortening a bullet because they can _see_ it's crowding the page) without needing a rule explained to them.
**If removed:** users would only discover layout problems at export/PDF time, at which point fixing them means backtracking through already-"finished" steps — a much higher-friction correction loop that damages trust in the tool.

### 8.4 Paywall placed at export, after full document completion

**Problem solved:** monetizing without destroying top-of-funnel trial volume.
**Why it works:** by the time a user hits Download, they've invested 10–15 minutes and have an emotionally-valued, finished-looking artifact on screen — **loss aversion** and **sunk cost** make the prospect of walking away (and losing that polished result) feel worse than the prospect of paying. This is standard, ethically-defensible freemium design as long as the free tier still lets the user leave with _something_ (plain text export) — a pure "pay before you can see anything" wall would instead trigger reactance and mass abandonment before value is ever demonstrated.
**If removed (paywall moved earlier):** conversion would likely drop sharply, because the product would be asking for payment before proving it's worth it — violating basic reciprocity norms.

### 8.5 Example/phrase library inline in the writing flow

**Problem solved:** "blank page syndrome," especially acute for first-time resume writers who don't know how to describe their own work in achievement language.
**Why it works:** editing an example is cognitively easier than generating from nothing (recognition is easier than recall), and seeing well-written examples calibrates the user's sense of the expected tone/format — a form of **social proof** ("this is what good looks like") delivered contextually instead of as a separate tutorial nobody reads.
**If removed:** users regress to generic, weak bullet points ("Responsible for…") or abandon the field/section entirely, directly undermining the product's core value proposition (a resume that reads as competent).

### 8.6 Persistent autosave indicator, no manual save button

**Problem solved:** anxiety about data loss, especially for a document being written under emotional/time pressure.
**Why it works:** removing the save button removes a decision and a worry simultaneously; the small "Saved" indicator gives a continuous trust signal (similar to why Google Docs shows "All changes saved") — trust in persistence is a precondition for users being willing to keep entering more data.
**If removed:** any perceived risk of losing work (even once) causes users to over-save-and-refresh defensively, or abandon the tool after one bad experience, in a product category where users are already primed to distrust "another job site."

### 8.7 Magic-link (passwordless) authentication, deferred to the last possible moment

**Problem solved:** password creation is one of the highest-friction steps in any signup flow, and asking for it before value is shown maximizes drop-off.
**Why it works:** **progressive registration** — ask for identity only when the product functionally needs it (to persist a document past the session, or to gate export) — matches effort requested to value already received, which respects the user's sense of fairness and reduces the perceived risk of commitment.
**If removed (password-first signup):** top-of-funnel conversion into the builder itself would drop, because a portion of users bounce at any password field before they've seen anything worth the account.

### 8.8 Country-aware default visibility of photo/DOB/marital-status fields

**Problem solved:** protecting users from unknowingly self-sabotaging their candidacy (including a photo where it invites bias, or omitting one where its absence looks odd).
**Why it works:** most users don't know hiring-discrimination norms differ by country; encoding the norm as a smart default (with override always available) protects users **by design** rather than requiring them to have read an article about it first.
**If removed:** users copy conventions from the wrong market (e.g., including a photo on a US-bound resume) and the product silently damages their outcomes without ever being "wrong" in an obvious, complaint-generating way — a quiet but real harm.

### 8.9 One-page-fit auto-compression

**Problem solved:** the well-established recruiter behavior of skimming a resume for 6–10 seconds means density and page count materially affect whether content gets read at all — but almost no user knows how to manually tune line-height/margins/font-size to hit one page.
**Why it works:** encoding a career-coaching best practice as an automatic system behavior means the user benefits from the rule without having to learn it, discover it, or even know it exists — the system, not the user, carries the expertise.
**If removed:** users would ship two-and-a-half-page resumes with huge whitespace gaps or awkward orphaned lines, which reads as carelessness to a recruiter regardless of the content's quality.

---

## 9. Internal Domain Model

Modeled with Domain-Driven Design vocabulary: **aggregates** are consistency boundaries with a single root entity; **entities** have identity and lifecycle; **value objects** are immutable and compared by value; **domain services** hold logic that doesn't naturally belong to one entity.

### 9.1 Bounded contexts

- **Identity Context** — accounts, sessions, magic-link tokens. Deliberately thin; does not know anything about resumes.
- **Builder Context** — the editing domain: Documents, Sections, Entries, Templates-as-selected-by-a-document. This is the heart of the spec.
- **Rendering Context** — turns a Document + Template into pixels (preview) or bytes (PDF/DOCX). Consumes Builder Context data as a read-only contract; never writes back.
- **Entitlement Context** — the minimal billing-adjacent surface the builder needs: "can accountId export documentId in format X?" Everything else about subscriptions/pricing is out of scope.
- **Content-Assist Context** — phrase library, bullet rewriting, resume→cover-letter draft generation. Reads Builder Context data, writes suggestions back as proposals only (never direct mutations).

### 9.2 Aggregates and entities (Builder Context)

- **`Document`** (aggregate root) — polymorphic over `type: Resume | CoverLetter`. Owns its `Sections` and is the sole unit of persistence consistency (a save transaction never spans two documents).
  - `PersonalDetails` (entity, 0..1 per document) — name, targetTitle, contact fields, `PhotoAsset` reference, locale-driven field-visibility flags.
  - `SummaryBlock` (entity, 0..1) — free text + language.
  - `ExperienceSection` (entity) → ordered list of `ExperienceEntry` (entity: company, title, `DateRange`, ordered `Bullet[]`).
  - `EducationSection` (entity) → ordered list of `EducationEntry` (entity: institution, credential, `DateRange`, optional details).
  - `SkillsSection` (entity) → ordered list of `SkillEntry` (value object: name, optional `ProficiencyLevel`).
  - `LinksSection` (entity) → ordered list of `LinkEntry` (value object: label, url, type enum).
  - `CustomSection` (entity, 0..n) → user-defined label + ordered `CustomEntry[]` (flexible key/value + bullet list, for References/Languages/Awards/Publications/anything else).
  - `TemplateSelection` (value object) — `templateId`, `accentColor`, `fontPairingId`, `spacingDensity` — the document's presentation intent, distinct from its content.
  - `CoverLetterLink` (value object, CoverLetter documents only) — `sourceResumeId | null`, `generatedAt | null` — see §4.6, deliberately not a live subscription.
- **`Template`** (separate aggregate root, Rendering Context-owned but referenced by id from Builder) — layout rules, supported fields/section types, style parameters, DOCX-export capability flag.
- **`Account`** (Identity Context aggregate root) — owns many `Document`s by reference (id), not by containment, since account and document have independent lifecycles (a document can outlive a UI session; deletion of an account is a separate concern from deletion of a document).

### 9.3 Value objects worth calling out explicitly

- **`DateRange`** — `{ start: YearMonth, end: YearMonth | null, isPresent: bool }`. Encapsulates the "current role" rule (§6.3) so no other layer re-implements "null end date = ongoing" logic ad hoc.
- **`Locale`** — drives both UI language and the field-visibility defaults described in §5.4; deliberately a property of the _document_, not just the account, because one account may build resumes targeting different countries.
- **`PhotoAsset`** — reference to stored, pre-processed image (cropped to template aspect, size-capped); the domain model never stores raw uploads inline.

### 9.4 Domain services

- **`PaginationLayoutEngine`** — pure function-like service: `(Document, Template) → PaginatedLayout`, implementing the compression order from §5.6. Shared, byte-for-byte, between the live preview renderer and the export renderer (see §13) — this sharing is the single most important architectural constraint in the whole system.
- **`ContentSuggestionService`** — `(jobTitle, sectionType) → Suggestion[]`, backing the phrase library and bullet-rewrite features.
- **`ExportRenderingService`** — `(Document, Template, format) → File`.
- **`EntitlementService`** — `(accountId, documentId, format) → bool`, the sole bridge to billing.

---

## 10. Recommended Database Entities

Design principle: **fixed schema for the semantically-important, ATS-relevant sections (so they stay queryable, validatable, and renderable with confidence); a generic extensible schema for everything else (custom sections)** — a pure fully-generic "everything is a blob" schema would make validation and template rendering guesswork; a pure fully-fixed schema would make the "add a custom section" feature impossible without constant migrations.

```
accounts
  id (pk)
  email (unique)
  created_at

auth_tokens                 -- magic-link tokens
  id (pk)
  account_id (fk -> accounts)
  token_hash
  expires_at
  consumed_at (nullable)

documents
  id (pk)
  account_id (fk -> accounts)
  type                       -- enum: resume | cover_letter
  name                       -- user-facing label, dashboard-visible
  locale
  template_id (fk -> templates)
  accent_color
  font_pairing_id
  spacing_density
  status                     -- derived/cached: in_progress | complete (recomputed, not hand-set)
  source_resume_id (fk -> documents, nullable)   -- cover letters only, §4.6
  generated_from_resume_at (nullable)
  last_exported_at (nullable)
  has_unexported_changes (bool)
  deleted_at (nullable)       -- soft delete
  created_at
  updated_at

personal_details
  id (pk)
  document_id (fk -> documents, unique)   -- 1:1
  first_name
  last_name (nullable)
  target_title
  email (nullable)
  phone (nullable)
  city (nullable)
  region (nullable)
  photo_asset_id (fk -> assets, nullable)
  show_photo (bool)
  date_of_birth (nullable)
  show_date_of_birth (bool)
  marital_status (nullable)
  show_marital_status (bool)

summary_blocks
  id (pk)
  document_id (fk -> documents, unique)
  body_text

experience_entries
  id (pk)
  document_id (fk -> documents)
  sort_order (int)
  company
  title
  start_date
  end_date (nullable)
  is_present (bool)
  deleted_at (nullable)      -- soft delete, §5.10

experience_bullets
  id (pk)
  experience_entry_id (fk -> experience_entries)
  sort_order (int)
  body_text

education_entries
  id (pk)
  document_id (fk -> documents)
  sort_order (int)
  institution
  credential
  start_date
  end_date (nullable)
  is_present (bool)
  details_text (nullable)
  deleted_at (nullable)

skill_entries
  id (pk)
  document_id (fk -> documents)
  sort_order (int)
  name
  name_normalized            -- lowercased, for the dedup rule in §5.9
  proficiency_level (nullable)
  UNIQUE (document_id, name_normalized)

link_entries
  id (pk)
  document_id (fk -> documents)
  sort_order (int)
  label
  url
  link_type                  -- enum: linkedin | portfolio | other

custom_sections
  id (pk)
  document_id (fk -> documents)
  sort_order (int)
  label
  section_kind               -- enum: references | languages | awards | publications | volunteering | custom

custom_entries
  id (pk)
  custom_section_id (fk -> custom_sections)
  sort_order (int)
  primary_text                -- e.g. language name / award title / reference name
  secondary_text (nullable)   -- e.g. proficiency / issuing body / reference contact
  body_text (nullable)        -- freeform detail / bullet-equivalent

templates
  id (pk)
  name
  family                      -- enum: modern | creative | professional | simple | ats_friendly
  supports_photo (bool)
  supports_docx_export (bool)
  layout_definition           -- versioned reference to the rendering-context template package

assets
  id (pk)
  account_id (fk -> accounts)
  kind                        -- enum: photo
  storage_key
  width, height, byte_size
  created_at

document_events                -- append-only, backs §12 event flows + audit/analytics
  id (pk)
  document_id (fk -> documents)
  event_type
  payload (jsonb)
  occurred_at

entitlements
  id (pk)
  account_id (fk -> accounts)
  scope                        -- e.g. export_pdf, export_docx, unlimited_documents
  active (bool)
  -- deliberately no pricing/billing detail here; this table is the entire
  -- surface area the builder needs from the (out-of-scope) billing system
```

**Why entries live in their own tables with `document_id` + `sort_order` rather than a JSON array column on `documents`:** it keeps per-entry soft-delete (§5.10), per-entry validation, and per-bullet reordering all first-class and queryable, and avoids read-modify-write races on a single large JSON blob when two autosave calls land close together for different entries.

**Why `status` on `documents` is derived/cached, not authoritative:** recomputing "is this document complete" from its child rows on every read would be correct but potentially slow at scale; caching it and recomputing on every write to a child table is the standard trade-off, with the child tables remaining the source of truth.

---

## 11. State Machines

Formal transition tables (state, event, guard, resulting state, side effect) for the four machines introduced in §4, written the way an implementing engineer would want them.

### 11.1 Document lifecycle

| Current          | Event                    | Guard                           | Next                     | Side effect                                            |
| ---------------- | ------------------------ | ------------------------------- | ------------------------ | ------------------------------------------------------ |
| Created          | `FieldSaved`             | —                               | InProgress               | none                                                   |
| InProgress       | `FieldSaved`             | all required sections now valid | Complete                 | recompute `status`                                     |
| InProgress       | `FieldSaved`             | still incomplete                | InProgress               | none                                                   |
| Complete         | `FieldSaved`             | breaks a required field         | InProgress               | recompute `status`                                     |
| Complete         | `ExportSucceeded`        | —                               | Exported                 | set `last_exported_at`, clear `has_unexported_changes` |
| Exported         | `FieldSaved`             | any                             | Exported (flagged stale) | set `has_unexported_changes = true`                    |
| any non-terminal | `DeleteRequested`        | —                               | Archived                 | set `deleted_at`                                       |
| Archived         | `RestoreRequested`       | within retention window         | prior state              | clear `deleted_at`                                     |
| Archived         | `RetentionWindowElapsed` | —                               | Purged                   | hard delete cascade                                    |

### 11.2 Export/entitlement

| Current      | Event                              | Guard          | Next         | Side effect                |
| ------------ | ---------------------------------- | -------------- | ------------ | -------------------------- |
| Free         | `ExportRequested(format=pdf/docx)` | not entitled   | PaywallShown | log `paywall_shown` event  |
| Free         | `ExportRequested(format=txt)`      | —              | Exported     | plain-text render, no gate |
| PaywallShown | `CheckoutCompleted`                | (out of scope) | Entitled     | write `entitlements` row   |
| Entitled     | `ExportRequested(any format)`      | —              | Exported     | render + stream file       |

### 11.3 Template application

| Current               | Event                                                   | Guard | Next                     | Side effect                                                                         |
| --------------------- | ------------------------------------------------------- | ----- | ------------------------ | ----------------------------------------------------------------------------------- |
| Applied(templateA)    | `TemplateSelected(templateB)`                           | —     | Applied(templateB)       | re-run `PaginationLayoutEngine`; fields unsupported by B become hidden, not deleted |
| Applied(StyleDefault) | `AccentColorChanged` / `FontChanged` / `SpacingChanged` | —     | Applied(StyleCustomized) | persist per-document style override                                                 |

### 11.4 Cover letter generation

| Current                 | Event                          | Guard                          | Next                    | Side effect                                                 |
| ----------------------- | ------------------------------ | ------------------------------ | ----------------------- | ----------------------------------------------------------- |
| (new document)          | `CreateFromResume(resumeId)`   | resume belongs to same account | GeneratedFrom(resumeId) | one-time content seed write; `generated_from_resume_at` set |
| GeneratedFrom(resumeId) | _(source resume edited later)_ | —                              | **no transition**       | intentionally inert — see §5.8, §18.4                       |

---

## 12. Event Flows

Domain events (append-only, `document_events` table, §10) drive analytics, the "Saved" indicator, and any future features (activity feed, re-engagement emails) without coupling them into the core write path.

### 12.1 Core event catalog

`DocumentCreated`, `TemplateApplied`, `SectionFieldSaved`, `EntryAdded`, `EntryReordered`, `EntrySoftDeleted`, `EntryRestored`, `SuggestionRequested`, `SuggestionAccepted`, `CoverLetterGeneratedFromResume`, `PaywallShown`, `ExportRequested`, `ExportSucceeded`, `ExportFailed`, `DocumentDuplicated`, `DocumentDeleted`, `DocumentRestored`.

### 12.2 Example flow — "Add an experience bullet using the phrase library"

1. Client: user clicks "Insert example" on a bullet field for an entry tagged `title="Retail Sales Associate"`.
2. `SuggestionRequested{documentId, entryId, jobTitle}` fires → `ContentSuggestionService` returns candidates.
3. User picks one, edits it → client commits the field.
4. `SuggestionAccepted{documentId, entryId, suggestionId}` and `SectionFieldSaved{documentId, field="bullet"}` both fire.
5. Autosave persists the bullet row; preview re-renders via the shared `PaginationLayoutEngine` (§9.4).

### 12.3 Example flow — "Export"

1. Client: Download clicked → `ExportRequested{documentId, format}`.
2. `EntitlementService.check(accountId, documentId, format)`.
   - If false → `PaywallShown` event, UI shows interstitial, flow ends here until checkout (out of scope) completes and re-triggers step 1.
3. If true → export job enqueued (async worker, §13.3) with `(documentId, templateId-at-time-of-request, format)`.
4. Worker loads document + template, runs `PaginationLayoutEngine` (same code path as live preview) → renders to PDF/DOCX.
5. On success: `ExportSucceeded` event, `documents.last_exported_at` updated, `has_unexported_changes = false`, file streamed/handed back to client.
6. On failure: `ExportFailed` event with reason, job retried with backoff (entitlement was already granted — §6.11 — so retry is automatic, not user-initiated).

### 12.4 Example flow — "Abandoned draft re-engagement" (adjacent to, not part of, marketing — included because it depends entirely on builder events)

1. `DocumentCreated` fires, no `ExportSucceeded` follows within N days, and the document has `SectionFieldSaved` events (i.e., real effort was invested, not a template preview bounce).
2. A scheduled job reads `document_events` to compute "percent complete" from section validity.
3. Triggers a re-engagement touchpoint referencing that percentage ("Your resume is 60% done") — purely a consumer of builder events, no write path back into the Builder Context.

---

## 13. Architecture: Separating Data from Rendering

### 13.1 The core architectural constraint

**A resume's content and a resume's appearance must be independently variable.** The single biggest thing that makes this product possible (template switching without data loss, PDF and DOCX from one source, ATS-safe plain-text export, live preview that matches the final PDF exactly) is that content is stored as a **renderer-agnostic, structured document** — not as HTML, not as a Word file, not as anything presentation-flavored.

```
 ┌────────────────────┐        ┌──────────────────────┐
 │   Builder Client    │        │   Content-Assist      │
 │ (edit forms, wizard)│───────▶│  (suggestions, one-time│
 │                      │        │   AI drafting)         │
 └─────────┬────────────┘        └──────────────────────┘
           │ writes (autosave)
           ▼
 ┌────────────────────────────┐
 │   Document Store (source    │◀── read-only ──┐
 │   of truth: normalized JSON │                 │
 │   / relational rows, §10)   │                 │
 └─────────┬───────────────────┘                 │
           │ read                                 │
           ▼                                      │
 ┌────────────────────────────┐                  │
 │  PaginationLayoutEngine     │  (shared, pure)  │
 │  (Document + Template →     │──────────────────┘
 │   PaginatedLayout)           │
 └─────────┬───────────────┬───┘
           │               │
           ▼               ▼
 ┌───────────────┐  ┌─────────────────────┐
 │ Live Preview    │  │ Export Renderer       │
 │ (client-side CSS│  │ (server-side headless │
 │  render, fast,  │  │  browser / PDF engine,│
 │  interactive)   │  │  async job, §13.3)     │
 └───────────────┘  └─────────────────────┘
```

### 13.2 Why the layout engine must be _shared_, not duplicated

The single most common architecture bug in this product category is a client-side CSS preview and a server-side PDF renderer that use two different rendering paths — they drift, and the user sees "what you see is _almost_ what you get," which is a trust-destroying surprise at the exact moment (export) when trust matters most. The rebuild must treat `PaginationLayoutEngine` as one deployable unit (e.g., a layout/pagination package compiled to both a browser bundle and a server runtime, or a single server-rendered preview iframe used identically in both contexts) rather than "the frontend team's CSS" and "the backend team's PDF library" evolving independently.

### 13.3 Two render paths, one data contract

- **Interactive preview (synchronous, client-adjacent):** optimized for latency (must feel instant on every keystroke), can tolerate slightly lower fidelity for extreme edge cases (very rare fonts, complex RTL) as long as the common path is pixel-accurate.
- **Export (asynchronous, server-side worker):** optimized for fidelity, not latency (a few seconds is acceptable); runs in a queue so a burst of exports doesn't take down the interactive editing experience; uses a real headless-browser or PDF-composition engine so embedded fonts, exact spacing, and print-color-accuracy are guaranteed.
- **DOCX export** is a separate transform (`Document + Template → DOCX`) rather than "convert the PDF to DOCX," because DOCX is a structurally different, editable format — some visually-rich templates should honestly declare `supports_docx_export = false` (§10, §18.6) rather than produce a broken Word file.

### 13.4 Why templates are data, not code, wherever possible

Templates should be expressed as declarative layout/style definitions (a constrained schema of sections, ordering defaults, typography tokens, color tokens, spacing tokens) rather than one-off React components or PDF-generation scripts per template. This lets:

- Design/content teams add new templates without an engineering release.
- The `PaginationLayoutEngine` reason about _any_ template generically (it needs to know "how much can this template compress," not "special-case template #17").
- Every template guarantee the same content-schema compatibility, so ATS-parseability and export-format-support are properties of the _engine_, not accidents of each template's bespoke code.

### 13.5 Service boundaries (deployable units)

1. **Builder API** — CRUD over documents/sections/entries; owns autosave, validation (§7), and domain events (§12). Synchronous, low-latency.
2. **Rendering Service** — hosts `PaginationLayoutEngine` + template definitions; exposes both a fast preview-render endpoint and an export-job worker. Stateless given `(Document, Template)`.
3. **Content-Assist Service** — phrase library + suggestion/rewrite endpoints; can be swapped or upgraded (e.g., different suggestion model) without touching the Builder API's data model.
4. **Identity/Entitlement Service** — auth (magic link), and the single `canExport(accountId, documentId, format)` check the Builder API calls; deliberately the thinnest, most stable boundary in the system since it's the one billing changes touch.

### 13.6 Why this separation matters concretely

If content and rendering were coupled (e.g., a resume literally stored as "a Word document with placeholders"), then: template switching would require re-authoring content into a new file format (data loss risk, §5.7 would be unimplementable), ATS plain-text export would require reverse-parsing a rich file instead of just serializing the structured fields, and every new template would need custom migration logic for every existing user's data. The separation is what makes §4.4 (non-destructive template switching) and §3.10 (multi-format export) possible at all — it is not an abstract "clean architecture" preference, it is a direct enabler of two headline user-facing features.

---

## 14. User Stories

Grouped by epic; acceptance criteria given for the highest-risk stories (the ones where getting it wrong causes silent data loss or a broken export — the two failure modes this product cannot tolerate).

### Epic: Getting started

- As a first-time user, I want to pick a template before entering any content, so that I immediately see a professional-looking shell I'm filling in rather than a blank form.
- As a user without an account yet, I want to start building without creating a password, so that I can evaluate the product before committing to signing up.
  - _Acceptance:_ a user can complete the entire wizard through Finalize without ever seeing a password field; identity (email via magic link) is requested only when persistence beyond the current session, or export, is needed.

### Epic: Writing content

- As a user unsure how to phrase my experience, I want example bullet points for my job title, so that I don't stare at a blank field.
- As a user with an ongoing job, I want to mark it as current instead of typing an end date, so that my resume automatically shows "Present" and never goes stale.
- As a user with no formal education, I want to hide the Education section entirely, so that its absence doesn't look like an unfinished document.
- As a user reordering my skills, I want to drag them into the order I care about, so that the system never silently overrides my judgment about what's most relevant.

### Epic: Trusting the tool

- As a user editing late at night, I want to see confirmation that my work is saved after every change, so that I never worry about losing my resume.
  - _Acceptance:_ every field-level change results in a persisted write (or a visibly-surfaced retry state) within the autosave debounce window; reloading the page after any successful "Saved" state shows no data loss.
- As a user who accidentally deletes a work experience entry, I want a brief window to undo it, so that a misclick doesn't cost me re-typing several bullet points.

### Epic: Seeing the result

- As a user writing content, I want to see the actual template rendering update as I type, so that I can judge whether my content fits and looks right without waiting until export.
- As a user whose content is too long, I want the system to automatically tighten spacing to fit one page, so that I don't have to understand typography to get a clean result.
  - _Acceptance:_ given content that would overflow a template's one-page target, the system applies compression in the fixed order (§5.6) before allowing a page break, and never truncates or silently deletes content to force a fit.

### Epic: Switching templates

- As a user who doesn't like my current template, I want to switch to a different one without losing anything I've written, so that visual exploration is risk-free.
  - _Acceptance:_ switching `templateId` on a document round-trips through any number of template changes with zero data loss on any content field, including fields the intermediate templates didn't render.

### Epic: Exporting

- As a free user, I want to be able to download at least a plain-text version of my resume, so that the product never leaves me with literally nothing after investing my time.
- As a paying user, I want my PDF to look exactly like the preview I approved, so that I'm not surprised by the document I actually submit to employers.
  - _Acceptance:_ the exported PDF and the last-viewed preview state for the same document+template are visually identical (same pagination, same line breaks) because both are produced by the same `PaginationLayoutEngine` invocation contract (§13.2).
- As a user whose payment succeeded but whose export failed to render, I want the system to retry automatically, so that I don't have to pay twice or contact support for a transient failure.

### Epic: Managing multiple documents

- As an active job seeker, I want to duplicate a resume and tailor the copy for a new application, so that I can customize freely without risking the version I already submitted elsewhere.
- As a user with a finished resume, I want to generate a matching cover letter in one click, so that I don't have to manually re-enter my name and re-choose a visually-consistent design.
  - _Acceptance:_ the generated cover letter's template family/accent color matches the source resume's at generation time, and subsequent edits to either document never propagate to the other (§5.8).

### Epic: Building outside the US/English default

- As a user targeting a market where a photo is customary, I want the photo field visible by default, and as a user targeting a market where it isn't (or is risky), I want it hidden by default — in both cases with the ability to override.
- As a user writing in a right-to-left language, I want my header and section layout to mirror correctly, so my resume doesn't look broken to a native reader.

---

## 15. Functional Requirements

**FR-1** The system shall let a user select a template before or during resume creation, and change it at any later point without data loss.
**FR-2** The system shall provide the following resume sections: Personal Details, Professional Summary, Employment History (repeatable), Education (repeatable), Skills (repeatable), Links (repeatable, optional), and Custom Sections (repeatable, optional, user-labeled).
**FR-3** The system shall support a cover letter document type with: sender details (derived from account/resume where available), recipient details, body text, and a template selection scoped to cover-letter-compatible designs.
**FR-4** The system shall support generating a cover letter's initial body content from an existing resume's data, as a one-time, fully-editable draft with no ongoing link (§5.8).
**FR-5** The system shall allow repeatable-section entries (experience, education, skills, custom, and per-entry bullets) to be added, edited, manually reordered, and deleted, with deletion recoverable via an undo window before permanent removal.
**FR-6** The system shall autosave every committed field-level change without requiring a manual save action, and shall surface save status (saved / saving / retrying) to the user.
**FR-7** The system shall render a live preview reflecting the current document + template + style state, updating on edits within a bounded debounce interval.
**FR-8** The system shall automatically manage pagination: compressing spacing and typography in a fixed priority order before allowing content to flow to an additional page, and never deleting or truncating user content to enforce a page limit.
**FR-9** The system shall provide an example/phrase content library, filterable by the job title entered in Personal Details, insertable into any relevant free-text field without overwriting existing content.
**FR-10** The system shall gate PDF/DOCX export behind an entitlement check, while permitting a plain-text export for non-entitled accounts.
**FR-11** The system shall render exports (PDF, and DOCX where the template supports it) from the same document + template data and the same layout engine used for the live preview, guaranteeing visual parity between preview and export.
**FR-12** The system shall let a user duplicate a document, producing an independent copy with no live link to the source.
**FR-13** The system shall let a user rename, soft-delete, restore (within a retention window), and permanently list/manage all of their documents from a dashboard view.
**FR-14** The system shall support passwordless (magic-link) authentication, deferring identity capture until the point persistence or export is needed.
**FR-15** The system shall associate a locale with each document (independent of the account's UI language) and derive default visibility for culturally-variable personal fields (photo, date of birth, marital status) from that locale, with user override always available.
**FR-16** The system shall deduplicate skill entries within a document case-insensitively.
**FR-17** The system shall support an explicit "current / ongoing" toggle for date ranges in place of requiring an end date.
**FR-18** The system shall sanitize all free-text input against script/markup injection prior to storage and rendering.
**FR-19** The system shall support photo upload with client-side crop-to-template-aspect and server-side size/format normalization, and shall gracefully degrade templates that expect a photo when none is present.
**FR-20** The system shall preserve field values not supported by the currently-applied template (hidden, not deleted) so that switching templates again can restore them.
**FR-21** The system shall emit a structured domain event for every meaningful state transition (§12) to support analytics, re-engagement, and audit without direct coupling to the write path.

---

## 16. Non-Functional Requirements

**16.1 Performance**

- Autosave round-trip (field commit → persisted): target < 500ms p95 under normal load; UI must never block on this (optimistic update).
- Live preview re-render after an edit: target < 200ms p95, achieved via debounced client-side layout computation sharing logic with the server engine (§13.2).
- Export job (request → downloadable file): target < 5s p95 for single-page documents; queued/async so export volume never degrades editing latency for other users.

**16.2 Availability & durability**

- The Builder API and Document Store are the most availability-critical components (an outage here is a total product outage); target high availability (e.g., 99.9%) with the Rendering Service degrading gracefully (preview can fall back to "last known good" render if the layout engine is briefly unavailable, rather than blocking editing).
- No data loss on any successfully-acknowledged autosave write (durable persistence before acknowledging "Saved" to the client) — this is the product's single most important reliability guarantee given the emotional/time stakes of the content (§8.6).

**16.3 Security & privacy**

- Resumes and cover letters are dense PII (name, contact info, address-level location, sometimes DOB/photo/marital status) — encrypt at rest, restrict access strictly to the owning account, and treat photo assets and personal-detail fields as sensitive data requiring the same access controls as the rest of the document.
- All free-text fields sanitized against injection (§7, FR-18) before storage and again at render time (defense in depth), since exported PDFs and shareable preview links are both potential injection surfaces.
- Support data subject rights (export/delete an account's full data, including soft-deleted-but-not-yet-purged documents) given the strongly PII-driven nature of this product (GDPR/CCPA-class obligations).

**16.4 Accessibility**

- Builder UI (forms, wizard navigation, drag-and-drop reordering) must be fully keyboard-operable and screen-reader-compatible, with drag-to-reorder having a non-drag equivalent (move up/down controls) — this is not optional given the userbase includes people navigating a stressful job search who may also rely on assistive technology.
- Sufficient color contrast in both the builder chrome and in the _templates themselves_ (a template that renders unreadable text is a product defect, not just a design preference).

**16.5 Internationalization**

- Full Unicode support end-to-end; verified font glyph coverage and RTL layout support per supported language (§6.10); date and locale-formatting must be presentation-layer concerns only, never baked into stored data (store `YearMonth` value objects, format at render time per locale).

**16.6 Scalability**

- Rendering Service (headless-browser/PDF composition) is the most resource-intensive component; must scale horizontally as a worker pool independent of the Builder API, since export volume spikes (e.g., Monday mornings, post-layoff-news days) shouldn't be capacity-planned against typical editing traffic.

**16.7 Observability & trust & safety**

- Every autosave, export, and template-switch path instrumented (§12) so silent failures (the worst-case failure mode for this product) are detectable before users report them.
- Photo upload requires an operational moderation/reporting path even though it's out of the core builder's functional scope (§6.7) — flagged here as a non-functional/operational requirement a rebuild must not forget, since the core builder spec alone won't catch it.

---

## 17. Hidden Business Rules Users Never Notice

These are the rules that make the product feel effortless _because_ the user never has to think about them. Losing any one of these in a rebuild wouldn't show up as a missing feature — it would show up as the product quietly feeling worse.

**17.1 The one-page auto-shrink algorithm.** Users never see "line-height: 1.15 → 1.05, margin: 24px → 18px, font-size: 11pt → 10.5pt" — they just see their content fit. The specific compression order (§5.6) and its step sizes are effectively an encoded piece of professional resume-formatting expertise that most users don't have and never asked for explicitly.

**17.2 Debounced, batched autosave rather than per-keystroke writes.** Saving on every keystroke would be correct but wasteful and would create write contention; batching on a short idle debounce is invisible to the user (it still _feels_ instant) while dramatically reducing write volume — a rule that exists purely for system health, with zero user-facing surface.

**17.3 Which templates are "free" vs. entitlement-gated is a silent product-strategy lever, not a content distinction.** Users experience this as "some templates have a lock icon," never realizing the split is a deliberately tuned conversion mechanism (enough free templates to make the free tier feel real, not so many that there's no incentive to upgrade) rather than a quality or feature difference.

**17.4 Locale-based default visibility of photo/DOB/marital status (§5.4, §8.8) is invisible by design.** A user targeting the US never sees a photo field appear and get hidden — it simply defaults off, and most users never learn this was a deliberate, locale-aware protective decision rather than "the app just doesn't support photos."

**17.5 Skill deduplication happens silently on entry**, not as a rejected-input error — a user typing "Python" after already having "python" simply never sees a duplicate, with no error message explaining why, because surfacing the mechanism would be more confusing than just doing the right thing quietly.

**17.6 Soft-delete retention windows exist purely as an insurance policy the user is never told about.** The undo toast (§3.4/§5.10) is the only visible layer; the fact that a "deleted" entry or document is actually recoverable for some additional window afterward (support-assisted recovery) is an operational safety net, not a marketed feature.

**17.7 Export always re-renders from server-authoritative state, discarding any client-side-only drift**, so a user who, say, has a stale browser tab open with slightly outdated local state can never accidentally export a version that doesn't match what was actually saved — invisible because the failure mode it prevents is invisible too.

**17.8 The phrase/example library is filtered by job title text-matching, with graceful fallback to generic examples for unmatched/unusual titles** — users never see "no suggestions available" as a dead end; they just see progressively less-specific ones, so the feature never visibly "fails."

**17.9 Cover-letter-from-resume generation is a snapshot precisely so the two documents can diverge safely** (§5.8) — the user never has to understand or manage "sync" as a concept, because the product deliberately never offered it as a concept in the first place.

---

## 18. Trade-offs and Alternative Design Decisions

Each entry: **the choice made → the alternative considered → why the alternative was rejected → the cost the chosen design still pays.**

### 18.1 Semi-fixed section schema vs. fully freeform canvas

**Chosen:** a constrained set of typed sections (§9.2) with template-level presentation freedom.
**Alternative:** a Canva-style freeform canvas where users place arbitrary text/image blocks anywhere.
**Why rejected:** freeform layouts are frequently unparseable by ATS software (text in the wrong reading order, content in images, multi-column layouts that scramble when text-extracted) — directly undermining the product's core promise that the resume will actually reach a human.
**Cost still paid:** power users who want a genuinely unique layout are constrained to what the template system anticipates; the product deliberately trades expressive power for reliability.

### 18.2 Per-document independent content vs. a single shared "career profile"

**Chosen:** every document is an independent snapshot (§5.1).
**Alternative:** one canonical profile (à la LinkedIn) that every resume/cover letter renders a view of.
**Why rejected:** users tailor content per application on purpose; a shared profile means an edit for one application can silently corrupt a document already submitted elsewhere — an unacceptable, hard-to-detect failure mode for something as high-stakes as a submitted application.
**Cost still paid:** re-entering or re-copying shared facts (employer names, dates) across multiple tailored resumes is manual; there's no single place to fix a typo across every document at once. (A reasonable v2 enhancement — explicitly not in this v1 rebuild scope — would be an optional "import from another of your documents" copy-in action, which preserves independence while reducing retyping.)

### 18.3 Client-rendered live preview + separate server export vs. one single render path always

**Chosen:** dual render paths sharing one layout engine (§13.2–13.3).
**Alternative A (single always-server-rendered preview):** every keystroke round-trips to the server for a rendered preview.
**Why rejected:** unacceptable latency for a feature whose entire psychological value (§8.3) depends on feeling instantaneous.
**Alternative B (fully independent client and server renderers):** simplest to build initially.
**Why rejected:** guarantees eventual preview/export drift (§13.2), which breaks user trust at the worst possible moment.
**Cost still paid:** maintaining one shared layout engine deployable to two runtimes (browser + server) is a real, ongoing engineering investment — the "easy" option (two renderers) is cheaper up front and more tempting than it should be.

### 18.4 One-time cover letter generation vs. live sync to source resume

**Chosen:** one-time snapshot (§5.8, §17.9).
**Alternative:** a persistent link where cover letter content stays in sync with its source resume.
**Why rejected:** users often submit a cover letter, then continue tailoring the resume for other applications — live sync would silently mutate a document already sent to an employer, which is worse than the inconvenience of manual re-generation.
**Cost still paid:** if a user significantly rewrites their resume and wants the cover letter to reflect it, they must explicitly regenerate/re-edit — there's no "keep these in sync" convenience mode.

### 18.5 Soft, advisory-first validation vs. strict gating

**Chosen:** block only technical/rendering-breaking issues; warn on everything else (§7).
**Alternative:** strict validation requiring "complete" sections before proceeding (common in some competitor products).
**Why rejected:** the realistic alternative to using this product is a totally unconstrained Word document; any friction stricter than that pushes marginal users away entirely rather than toward better resumes.
**Cost still paid:** some users will export objectively weak resumes (too short, missing a phone number) with no system-level stop — accepted as the right trade for maximizing completion and trust.

### 18.6 Template-declared DOCX support vs. universal DOCX export

**Chosen:** `supports_docx_export` is a per-template flag (§10); visually complex templates may be PDF-only.
**Alternative:** force every template to also produce a DOCX.
**Why rejected:** DOCX's layout model can't faithfully reproduce every possible print-style layout (multi-column sidebars, precise absolute positioning); a broken auto-generated DOCX is worse than honestly not offering one.
**Cost still paid:** users who specifically need an editable Word file are restricted to a subset of templates — an explicit, visible constraint rather than a silently degraded export.

### 18.7 Plain skill tags vs. self-rated proficiency bars

**Chosen:** proficiency indicators are optional per template, not a mandatory data point (§6.5).
**Alternative:** always require/show a self-rated skill level (dots/bars), a common competitor pattern.
**Why rejected:** self-rated proficiency bars are widely viewed skeptically by recruiters (unverifiable, often inflated) and add a data-entry step (rate 1–5 for every skill) with debatable payoff.
**Cost still paid:** templates that do offer the rating UI must handle users who skip it gracefully (partial rating data), and the product forgoes a "visually rich" feature some users expect from competitors.

### 18.8 Passwordless magic-link auth vs. traditional password accounts

**Chosen:** email-only, deferred authentication (§3.12, §8.7).
**Alternative:** standard email+password signup, potentially earlier in the flow (common, "expected" pattern).
**Why rejected:** password creation is consistently one of the highest-drop-off steps in comparable funnels; deferring it (progressive registration) trades a small amount of "account feels standard" familiarity for meaningfully higher completion into the builder.
**Cost still paid:** magic-link flows depend entirely on reliable, fast transactional email delivery — an email deliverability problem becomes a full login-blocking outage, a dependency password-based auth wouldn't have.

---

## 19. Feature Rationale Ledger

A fast-reference table for the "what problem / why this way / what if it didn't exist" answer for every major feature — the same reasoning threaded through §§1–18, compressed for scanning.

| Feature                                 | Problem it solves                                              | Why designed this way                                                                                  | What happens if it doesn't exist                                      |
| --------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Template gallery first                  | Blank-page anxiety + decision paralysis                        | Low-stakes aesthetic choice made early gives a finished-feeling shell to fill (IKEA effect)            | Users face an empty form with no payoff; early drop-off rises         |
| Step wizard w/ progress                 | Cognitive overload from an all-fields-at-once form             | Small commitments build momentum (foot-in-the-door); progress bar triggers Zeigarnik pull to finish    | Long single form correlates with higher abandonment industry-wide     |
| Live WYSIWYG preview                    | Users can't judge fit/quality from raw form fields             | Continuous reward loop; lets non-designers self-correct visually                                       | Layout problems only surface at export, when it's costlier to fix     |
| Autosave, no save button                | Fear of losing work under time/emotional pressure              | Removes a decision and a risk simultaneously; persistent "Saved" builds trust                          | Any single lost-work incident destroys trust in the whole tool        |
| Paywall at export, not earlier          | Needs to monetize without killing top-of-funnel                | Loss aversion/sunk cost after investment makes paying feel worth it; free tier still gives _something_ | Paying before proving value triggers reactance, mass bounce           |
| Phrase/example library                  | Blank-page syndrome writing about one's own work               | Editing beats generating from nothing; examples calibrate tone via social proof                        | Users write weak generic bullets or abandon the field                 |
| Magic-link auth                         | Password friction kills top-of-funnel conversion               | Progressive registration: ask for identity only when functionally needed                               | Password field bounces a share of users before they see value         |
| One-page auto-compression               | Recruiters skim for seconds; users don't know typography rules | Encodes expertise into the system so the user doesn't need it                                          | Resumes ship with awkward whitespace/orphan pages, read as careless   |
| Manual reorder overrides defaults       | Users have context the system doesn't (what's most relevant)   | System suggests, never overrides explicit user intent                                                  | A "smart" auto-sort would feel like fighting the user's judgment      |
| Independent document snapshots          | Users tailor per application on purpose                        | Prevents one application's edit from corrupting another already submitted                              | Shared-profile edits could silently corrupt a submitted resume        |
| Cover letter one-time generation        | Users may keep editing the resume after submitting the letter  | Snapshot avoids silent, unwanted retroactive changes to a sent document                                | Live sync could rewrite a cover letter already in an employer's inbox |
| Locale-aware field defaults (photo/DOB) | Users don't know discrimination norms differ by country        | Smart, overridable defaults protect by design, not by user research                                    | Users unknowingly hurt their own candidacy in the wrong market        |
| Soft delete + undo everywhere           | Irrecoverable loss is trust-ending in a high-stakes document   | Cheap safety net (toast + retention window) vs. catastrophic user cost                                 | One bad deletion can end a user's trust in the product permanently    |
| Skill dedup (case-insensitive)          | Careless-looking duplicate entries undermine credibility       | Silent correction is less confusing than an error message                                              | Recruiters see "Python" and "python" as two sloppy separate lines     |
| Shared preview/export layout engine     | Preview must match what actually gets submitted                | One engine, two runtimes, guarantees WYSIWYG is literally true                                         | Preview/export drift is discovered at the worst possible moment       |
| Template-declared DOCX support          | DOCX can't losslessly represent every layout                   | Honest per-template capability flag instead of a broken universal export                               | Users receive a corrupted/garbled Word file and blame the product     |
| Advisory-first validation               | The real competitor is an unconstrained blank Word doc         | Block only what breaks rendering; warn, never gate, on content quality                                 | Strict gating pushes marginal users back to plain Word                |

---

_End of specification._
