# 0012. Simplify the builder UI and fix its startup and mobile gaps

**Date**: 2026-12-23
**Status**: In Progress

## Summary

The builder's biggest client files (the section forms, the shell, the live preview and the template styles) get simpler with what users see unchanged, one small PR per slice. Five known gaps get fixed in the same pass: clicks and typing lost while the builder starts up, English only form messages, the mobile header overlap, the mobile section nav popping in late, and dashboard cards that all render a live preview at once. Proof is the existing suites (unit, builder e2e, fit parity, the 25 screen visual suite) staying green with no new screenshots, plus a byte equality test on the template CSS.

## Requirements

**User stories**:

- As a builder user on a slow connection, I want the form to show my saved values and stay locked until it is ready, so nothing I type or click before startup is lost or overwritten.
- As a French, Spanish or Romanian user, I want form errors in my language.
- As a phone user, I want the builder header and section nav to sit still and not overlap.
- As a user with many resumes, I want the dashboard to load without rendering every card preview up front.
- As a maintainer, I want the builder's largest files shorter, with one place for each repeated pattern.

**Acceptance criteria**:

- **AC-1** (no behavior change): every existing unit, component, guard and e2e test passes. A test may change only its mocks or imports, except the assertion edits this spec names (AC-6, AC-7, AC-8, AC-9). Moved helpers keep their tests, moved with them. The 25 screen visual suite and `e2e/fit-parity.spec.ts` pass with no updated screenshot or snapshot, except `e2e/visual/__screenshots__/visual-mobile/builder.png`, which the AC-8 phone header changes on purpose (Pixel 7, 412 px, is below `sm`). Coverage stays at or above the 90/85 gate. The `ResumePreview` and `BuilderShell` props stay the same (the card change in AC-9 lives in the dashboard).
- **AC-2** (forms): a hook `useEntryList` in `src/lib/resume/use-entry-list.ts` owns the list wiring the forms repeat today: `useFieldArray`, `useWatch({ name: "items" })`, `useAutosave`, `useUndoableRemove` with `recordDeletedEntryAction`, and the effect that pushes values up through `onValuesChange`. Employment, education, links, skills, languages and the custom section editor use it; the five copies of the "useWatch, not watch()" comment become one, in the hook. One `RemovedEntryRow` component (`src/components/builder/removed-entry-row.tsx`) replaces the six copies of the undo card; the custom section keeps its smaller button through a `size` prop. Each form keeps its own fields and layout; the employment AI rewrite and the personal details photo logic stay where they are. If the `draft` state in skills and languages proves unused, it goes. The hook and the row have their own tests.
- **AC-3** (shell): `builder-shell.tsx` renders the employment, education, skills and languages blocks from one section table (title key, description key, form component, its props), so the four near identical `SortableBlock` branches become one. Collapse state (`collapsedSections`, toggle one, toggle all, expand) moves into a `useSectionCollapse` hook, and the drag end and the move up or down buttons share one reorder function. The 14 `useState` calls stay as they are, so every form keeps the stable props spec 0010 (AC-11, AC-12) depends on; `builder-shell.render.test.tsx` passes unchanged.
- **AC-4** (preview): `formatMonthYear`, `dateRange` and `initials` move from `resume-preview.tsx` to `src/lib/resume/format.ts` with their tests. `EmploymentSection` and `EducationSection` become one dated entry section that takes the entry's title and subtitle fields. The one column and two column sheets are built from one list of blocks (name, contact, summary, sections) that each layout places in its own order. The rendered DOM is the same as before: `resume-preview.test.tsx` passes unchanged and the visual suite needs no new screenshot.
- **AC-5** (template styles, light touch): in `src/lib/pdf/template-styles.ts` the two cover letter blocks share their `.body` rules, and the long header comment is cut to what a reader needs. The 16 resume template blocks stay whole. A test lands first that records the scoped output of `getTemplateCss(id)` (the cache and `data-template` scoping included) for all 16 ids and `getCoverLetterCss(id)` for both, and after the change each string is byte for byte the same.
- **AC-6** (startup lock): every input bound with `register` in the builder forms carries its saved value in the server HTML (`defaultValue` from the form's `defaultValues`, or from the field array entry, next to `register`). Inputs driven by `Controller`, the header rename input and the cover letter fields are controlled already, so they need no change. A `useHydrated()` hook (`src/lib/hooks/use-hydrated.ts`, `useSyncExternalStore` with a server snapshot of `false`) is read only inside a small `ReadyFieldset` component (`src/components/builder/ready-fieldset.tsx`): a `<fieldset>` with `className="m-0 min-w-0 border-0 p-0"` (no `display: contents`), `disabled` and `aria-busy` until ready, then `data-builder-ready` on itself. Because the hook lives in `ReadyFieldset` and the forms are its `children`, the flip after startup does not re-render `BuilderShell` or the memoised forms. In `BuilderShell` one `ReadyFieldset` wraps `BuilderHeaderBar` and one wraps the left column inside `<main>` (forms, mobile nav, Customize panel); in `cover-letter-shell.tsx` one wraps its form. Before startup the inputs show their values but take no typing and the buttons take no clicks. If the JavaScript never loads, the builder stays locked; that is accepted, since nothing saves without it. The e2e waits that work around lost startup clicks (`waitForLoadState("networkidle")` at `e2e/builder.spec.ts:102` and `:715`) wait for `[data-builder-ready]` instead, and the same wait is added where `e2e/builder-mobile.mobile.spec.ts`, `e2e/mobile-nav.mobile.spec.ts` and the cover letter e2e first interact; those are the named e2e edits.
- **AC-7** (translated form messages): the user facing Zod messages in `src/lib/validations/resume.ts` become catalog keys in a new `Validation` namespace: `textMax` ("Keep it under {max} characters"), `nameRequired` ("Give it a name"), `endBeforeStart` ("End date can't be before the start date"), `invalidEmail` ("Enter a valid email"), with es, fr and ro drafted by `/develop` in the tone of the existing catalogs. A message that needs a number carries it in the string: `textMax(max)` emits `textMax:<max>` (for example `textMax:120`); the others are the bare key. `{max}` is plain interpolation with no plural forms (every cap is 60 or more). One helper `fieldError(labels, message)` (`src/lib/i18n/field-error.ts`) splits key and number, fills the `.raw` template with `formatMessage`, and falls back to the generic `invalidInput` text for an unknown key; `getBuilderLabels` gains the four templates. Every form site that shows `errors.X.message` today (personal details: full name, headline, email, phone, location, nationality; employment and education: end date) goes through `fieldError`; fields that show no message today stay that way. `saveResumeNameAction` picks the key from the issue message the same way and loads the text with `getTranslations("Validation")` inside its error path, falling back to `builderMessage("resumeNameInvalid")`; no raw key reaches the client, and `error-literal.guard.test.ts` passes unchanged. English text stays word for word the same. Schema tests that pinned the English now expect the key; form and action tests expect the English from `enTranslations`; those are the named edits. `fieldError` has its own tests, and a test checks every key the schemas emit exists in `messages/en.json`. Internal messages no form shows (the photo URL and path checks, the hex color check) stay English.
- **AC-8** (mobile header and nav): below `sm`, the "My resumes" link in `builder-header-bar.tsx` is an icon link with `aria-label` set to `labels.myResumes`, and the header wraps in two rows. The first row holds the icon link, the document name and, on the Edit tab only, the More button; the second holds the Edit, Preview and Customize tabs across the full width, in 12 px text, each tab still 44 px tall. From `sm` up the header stays one `h-14` row, unchanged (the fixed height only matters at `lg`, where `builder-shell.tsx` subtracts it). The cover letter shell keeps its own header and is out of this AC. On a signed in resume (where the link renders), at 320 px, 375 px and 414 px in en and ro (the longest labels), plus 640 px in ro (the tightest one row width), the link's bounding box does not overlap the Edit tab and the page does not scroll sideways (`document.documentElement.scrollWidth - window.innerWidth <= 0`). `MobileSectionNav` renders in the server HTML and hides with `lg:hidden` instead of `useIsMobile()` (this reverses the choice its comment records); its `aria-label` comes from the `Builder` catalog with the English "Jump to section" unchanged. Desktop e2e locators that now match the hidden nav's duplicate section titles are scoped to the form; those, and the mobile header tests expecting the icon link, are the named edits. A new e2e in the mobile project on a production build opens the resume's own URL (learned from the `/builder` redirect, which needs client code once streaming starts), holds every `/_next/static/chunks/*.js` request until the server HTML has painted (a local build otherwise starts up before the first paint, and shifts before the first paint are not reported), then sums `layout-shift` entries (`PerformanceObserver`, `buffered: true`) through startup on the Edit tab, and the total of shifts whose moved node sits in the builder's `<main>` or the header fieldset is under 0.01.
- **AC-9** (dashboard cards): a card mounts its `ResumePreview` only when its thumbnail box comes within one viewport height of the screen (`IntersectionObserver`, `rootMargin: "100% 0px"`), and keeps it mounted after that. Until then it shows the same sized empty thumbnail box (also in the server HTML; the dashboard is behind sign in). A card already on screen looks the same as today; the dashboard visual shots wait for the preview before capturing. `vitest.setup` gains a global `IntersectionObserver` stub that reports every target as intersecting, so existing dashboard tests keep their previews; the lazy test opts out. A unit test shows an off screen card mounts no preview and mounts it once intersecting. Cards already skip paging (no `paginated` prop), so the fit work and the render are what this removes for off screen cards.
- **AC-10** (close out): full unit, e2e and visual suites green in CI, `baseline:compare` on `main` shows no failing row, and a `/check verify` pass on a production build covers AC-6 by hand with a throttled network.

## Decision

**Chosen option**: simplify in place, one slice per PR, with the five fixes as their own slices.

Refactor each file where it lives (no rewrite, no new state model), keep the template CSS blocks whole, and fix the five gaps with native platform tools (`<fieldset disabled>`, CSS breakpoints, `IntersectionObserver`) plus catalog keys in the schemas.

**Implementation skills**: `playwright-best-practices` (`.agents/skills/playwright-best-practices/`) for the e2e wait change in AC-6 and the layout shift check in AC-8.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model**: none. No schema, model or index changes.

**API surface**: no new action or route. `saveResumeNameAction` keeps its name, arguments and result shape; only its `error` text becomes catalog text (AC-7).

**Value sourcing**:

| Where                                  | Value shown        | Source                                                                                                        |
| -------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| Form inputs before startup             | the saved value    | the form's `defaultValues` (from `BuilderShell` props, loaded by `page.tsx`), or the field array entry        |
| Fieldset lock and `data-builder-ready` | ready or not       | `useHydrated()`: `false` on the server and during hydration, `true` after                                     |
| `textMax` message                      | `{max}`            | the field's `FIELD_MAX` entry in `src/lib/validations/resume.ts` (exported), named by the form for each field |
| Form error text                        | translated message | the Zod issue's message (a `Validation` key), looked up in the labels from `getBuilderLabels`                 |
| Rename error text                      | translated message | the Zod issue `code`, mapped to a key, then `getTranslations("Validation")` inside the error path             |
| Mobile "My resumes" label              | accessible name    | `labels.myResumes` (already in `getBuilderLabels`)                                                            |
| Section nav `aria-label`               | "Jump to section"  | new `Builder` key through `getBuilderLabels`                                                                  |
| Card mounts preview                    | in view or not     | `IntersectionObserver` on the card's thumbnail box                                                            |

**Key invariants**:

- The rendered resume (preview, print page, PDF) is the same before and after: same DOM for the preview, same CSS string for every template.
- A builder input never accepts typing before startup (the fieldset is disabled until `useHydrated()` is `true`).
- No new module level state; `useHydrated()` reads no globals.
- Translations load per request, never at module load (spec 0011 rule).

**Security model**: unchanged. No new input path; the lock is a UI guard, not a trust boundary.

**Critical test scenarios**:

- Template CSS byte equality for all 16 templates and both cover letters, before and after, verifies **AC-5**.
- Server render of the personal details form includes the saved full name as the input's value; with the client chunk delayed in Playwright, the inputs show saved values and are disabled, then accept typing after `[data-builder-ready]`; "Add link" clicked after ready always adds one row, verifies **AC-6**.
- With the `locale` cookie `fr`, a full name over the cap and an end date before the start show French text; with `en`, the old English word for word; a resume name of spaces returns the French "Give it a name" from the action, verifies **AC-7**.
- At 320, 375 and 414 px in en and ro (the longest labels), and 640 px in ro, the header link and the Edit tab do not overlap and nothing scrolls sideways; the nav is in the server HTML, verifies **AC-8**.
- Off screen card mounts no preview until scrolled near, verifies **AC-9**.
- `builder-shell.render.test.tsx` and the 0010 typing checks pass unchanged after the shell slice, verifies **AC-1**, **AC-3**.

## Build plan

Each slice is its own PR, green on the full suite before the next starts (Tracer Bullet per slice, as in section 11).

1. **Forms**: `useEntryList` and `RemovedEntryRow` with tests, then move the six list forms onto them one by one, suite green after each. Satisfies **AC-1**, **AC-2**.
2. **Shell**: the section table, `useSectionCollapse`, one reorder function. Satisfies **AC-1**, **AC-3**.
3. **Preview**: move the format helpers with their tests, merge the dated entry sections, one block list for both layouts. Satisfies **AC-1**, **AC-4**.
4. **Template styles**: land the byte equality test on the current code first, then share the cover letter body rules and trim the header comment. Satisfies **AC-1**, **AC-5**.
5. **Startup lock**: `defaultValue` on every registered input, `useHydrated()`, the fieldset in both shells, `data-builder-ready`, swap the e2e waits, add the delayed chunk e2e. Satisfies **AC-1**, **AC-6**.
6. **Form messages**: catalog keys (en plus es, fr, ro drafts), schema messages become keys, labels and form display, the rename action mapping, the key existence test, the named assertion edits. Satisfies **AC-1**, **AC-7**.
7. **Mobile**: icon link and two row header below `sm`, nav with `lg:hidden` and a translated label, header test edits, layout shift check, then regenerate the one phone baseline `visual-mobile/builder.png` (Docker run). Satisfies **AC-1**, **AC-8**.
8. **Dashboard cards**: lazy mount with its unit test. Satisfies **AC-1**, **AC-9**.
9. **Close out**: full suites in CI, `baseline:compare` on `main`, `/check verify` with a throttled network. Satisfies **AC-10**.

## Consequences

**Positive**:

- Fewer lines in the five files, and one home each for list wiring, undo rows, collapse state and date formatting.
- No lost input at startup on slow loads, and the e2e suite stops relying on `networkidle`.
- Form errors follow the user's language; the mobile header and nav stop overlapping and shifting.
- The dashboard does the fit work only for cards near the screen.

**Negative / tradeoffs**:

- On a slow load the forms look dimmed for a moment before startup (the accepted cost of the lock).
- Schema messages become keys, so any new code that shows `error.message` from these schemas without the labels shows a raw key. The key existence test catches missing keys, not a missed lookup.
- `template-styles.ts` keeps its 16 repeated base blocks (about 130 lines) by choice; the CSS cascade risk was not worth it.
- A card scrolled into view fast shows an empty box for a frame before its preview mounts.
- The phone header is about 32 px taller (two rows instead of one), and its tabs use 12 px text.
- About 8 PRs of review overhead.

**Neutral**:

- es, fr and ro text for the four new keys is drafted by `/develop`, not by a translator.

## Follow-up

- [x] Spec 0011's follow up "Zod form messages are still English" closes with AC-7; tick it there when slice 6 merges.
- [ ] Scope deferred item "Lighter dashboard cards" says cards do paging work; they don't (no `paginated` prop). Fix the line when slice 8 merges.
- [ ] The auth forms (`src/components/auth/`) and the account name form also show Zod `.message` text; their schemas are outside this section. Pick them up in section 13 with the same `Validation` keys.
- [ ] The header's More button and its sheet title ("More actions") are hardcoded English in `builder-header-bar.tsx`. Move them to the `Builder` catalog (found while building slice 7). Deferred on purpose: AC-8 leans on that button, so until then ro, es and fr users hear an English name for it.
