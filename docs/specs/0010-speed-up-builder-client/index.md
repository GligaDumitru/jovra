# 0010. Speed up the builder in the browser

**Date**: 2026-12-20
**Status**: In Progress

## Summary

Section 10 of the audit makes the builder lighter to load and smoother to type in. About 177 KB of the builder's 475 KB of first load JavaScript (gzipped) is the rich text editor (Tiptap), and every keystroke re-renders the whole live preview and measures its layout again. First, `pnpm baseline` gains a typing run that measures how long each keypress keeps the main thread busy (until it paints and any work it started is done) on a slowed down CPU. That baseline is recorded from `main` before any fix lands. Then the editor moves into its own lazily loaded chunk, and typing updates the form first while the preview catches up a moment later. The dashboard cards, the share page and the other small costs are recorded as follow ups, not fixed here.

## Requirements

**User stories**:

- As someone writing a resume on a mid range phone, I want each keypress to show at once, so typing never feels sticky.
- As someone opening the builder, I want it ready sooner, so I can start editing quickly.
- As the engineer, I want typing latency in the baseline, so the "smooth typing" goal is measured, not felt.

**Acceptance criteria**:

- **AC-1**: `pnpm baseline` writes a `typing` block into `docs/audit/baseline.json` (and a "Typing" table in `baseline.md`) with the median and p90 key to idle time and the measured key count for two fields of the seeded `minimal` resume in `/builder/[resumeId]`: the full name input and the first employment description (`#employment-0-description`, the rich text editor). Key to idle is the time from a key press until the main thread is free again after the work that key started: the later of the end of its Event Timing `keydown` entry (key press to next paint, the measure INP, Interaction to Next Paint, is built on) and the end of any long task (a main thread task of 50 ms or more) that starts in the key's slot (from the key to the next key, or 500 ms after the last key). Both are needed: work that runs after the key's paint, such as the preview render the full name field starts, never shows in the event entry, and a busy main thread is what delays the next key. The browser only reports event entries of 16 ms or more, so a key with no entry and no long task counts as 16 ms (a floor), and the block records `measuredKeys` (keys that had an entry or a long task) and `maxMs` (the slowest key, shown for reference, never judged) beside the stats. The run uses Puppeteer and the local production build, the `jovra_e2e` database (the same database name guard as spec 0001 AC-4), the seeded visual user, Chromium with 4x CPU slowdown, 10 discarded warm up keypresses, then 40 measured keypresses per field at a fixed 80 ms interval. Before any keypress on the description, the run waits for the live editor (`#employment-0-description[contenteditable="true"]`). `baseline.json` moves to `schemaVersion: 3`. A version 2 file still loads; its missing typing block compares as a new `no baseline` verdict, never `fail`.
- **AC-2**: `pnpm baseline:compare` prints four typing rows (`typing <field> median` and `typing <field> p90` for both fields) with baseline, current, delta (ms and %) and verdict. Lower is better. A value more than 15% above baseline (`tolerances.typingIncreasePercent`, default 15) is `warn`; typing rows never produce `fail`. A new baseline with the typing block is recorded and committed from `main` before any fix in this section merges.
- **AC-3**: Tiptap and its extensions (`@tiptap/*`, ProseMirror, linkifyjs) are not in the builder's first load chunks. The editor is a separate chunk loaded through `next/dynamic` with `ssr: false`, and its import starts once the builder has mounted, without waiting for a click. `.next/diagnostics/route-bundle-stats.json` lists no first load chunk for `/builder/[resumeId]` that contains ProseMirror or linkifyjs, including any chunk shared with other code.
- **AC-4**: Until the editor chunk arrives, each description in the employment, education and custom section forms shows a read only stand in: the editor's frame with its toolbar drawn disabled, and the stored HTML, cleaned through `<CleanHtml>`, in a content area with the editor's classes, so the layout does not jump when the live editor swaps in. The stand in carries the same `id` and accessible label as the editor, `aria-readonly="true"`, and no `contenteditable`, so it can't take typing and nothing is lost. An empty description shows one `t-body` line of skeleton. Every other field, the preview and autosave work while the chunk loads.
- **AC-5**: If the editor chunk fails to load, the import is retried once after 1 second. If it fails again, the stand in stays and a note under it reads "Couldn't load the editor. Reload the page to edit this description." (key `Builder.editorLoadFailed`, with the es/fr/ro catalogs, passed through `BuilderLabels`). Other fields keep editing and saving. A unit test covers both the retry that succeeds and the second failure, and an e2e test blocks the chunk.
- **AC-6**: `BuilderShell` passes the live preview a deferred copy of the resume content (`useDeferredValue`), and `ResumePreview` is wrapped in `React.memo`, so a keystroke renders the form at once and renders the preview at lower priority. The field being typed in always shows the new character in the same frame as the key press; the preview may trail during fast typing and settles on the final text once typing pauses. Page format and preview scale stay live (not deferred). Only the builder defers. The print page (`/print/resume`), the share page, the dashboard cards, onboarding and the template picker render `ResumePreview` exactly as today.
- **AC-7**: Per keystroke work in the preview drops: the `fitKey` string (`JSON.stringify` of the resume) is computed through `useMemo` on its inputs; `getTemplateCss(templateId)` is cached per template id; and, in the builder only, `useOnePageFit` and `usePagedPreview` measure in one shared animation frame (`requestAnimationFrame`, fit first, then paging, cancelled on the next change) instead of synchronously on every effect run. The autosave change check in `use-autosave.ts` stays correct (it saves every real change, and only real changes).
- **AC-8**: The fit result is unchanged: for every template and both page formats, the fit level and page count the builder preview settles on match today's for the same data (a Playwright check, since jsdom has no layout). Every other render site keeps synchronous measuring, so the PDF print page sets `data-fit-ready` exactly as today; the PDF export e2e and the visual suite pass.
- **AC-9**: Visible behaviour stays the same apart from the allowed loading state (AC-4) and preview trailing (AC-6): the visual suite passes unchanged (its builder screenshots wait for the live editor in every description), the builder and AI e2e suites pass with the same wait, and the editor keeps all its extensions and its colour handling (`hexStyleColors`, spec 0007 follow up).
- **AC-10**: Close out on `main`, judged by a person from `baseline:compare` and `baseline.json` (like the section 9 PDF goal): the builder's first load JS (`bundle.routes["/builder/[resumeId]"]`, 486,016 bytes gzipped in the AC-2 baseline) is at least 25% lower; the typing p90 for both fields is at least 30% lower than the AC-2 baseline (79 ms full name, 96 ms description, so at most 55 ms and 67 ms); the builder's Lighthouse TBT (Total Blocking Time) is no more than 10% above its baseline (1,477 ms, so at most 1,625 ms); every other route's bundle and Lighthouse numbers and every server timing pass `baseline:compare` within today's tolerances; the unit, e2e and visual suites pass. Because typing moves about 10 ms between runs, the typing verdict uses the median of three typing runs, each with its own p90. Revised on 2026-12-22 after the first close out on `1c3e11b` measured bundle −27.2%, typing p90 −3.8% and 0%, TBT 1,525 ms; the owner accepted the bundle result and lowered the typing target (see rationale, "Revision after the first close out").
- **AC-11**: A keystroke re-renders only the section it was typed in. Each section form (`PersonalDetailsForm`, `LinksForm`, `EmploymentForm`, `EducationForm`, `SkillsForm`, `LanguagesForm`, `CustomSectionEditor`) is exported through `React.memo`, and every prop `BuilderShell` passes it is stable while that section's own data is unchanged: state setters as they are today, labels from the `labels` object (already stable), and, for `CustomSectionEditor`, the same prop names `onValuesChange` and `onRemove` but as stable handlers that take the section `id` (`onValuesChange(id, value)`, `onRemove(id)`, built with `useCallback` and functional `setCustomSections` updates), which the editor calls with `value.id`, in place of today's per render closures (`builder-shell.tsx`, the `CustomSectionEditor` call). Inside a form, `DescriptionField` gains a required `name` prop (its react-hook-form path, for example `items.2.description`) and is `React.memo` with a comparison that checks `name`, `id`, `label`, `placeholder` and `loadFailedLabel` and ignores `defaultValue` and `onChange`. Comparing `name` matters: when an entry is removed or moved, the index in the path shifts, the field renders again, and its stored handler is refreshed, so it never writes to another entry (a custom section description has no `id` and no `key` today). the editor is uncontrolled and reads `defaultValue` only on mount (a new value from outside, such as an inserted example or an accepted rewrite, already arrives by changing the field's `key`), and `onChange` is called through a ref that holds the handler from the field's last render; react-hook-form's `Controller` handler is bound to `name` only, so it is current whenever `name` is. So typing in one description re-renders neither that editor nor any other editor. The visible behaviour, autosave and the preview stay as today (AC-6, AC-9).
- **AC-12**: A new jsdom component test file, `src/components/builder/builder-shell.render.test.tsx`, renders `BuilderShell` with the real section forms (unlike `builder-shell.test.tsx`, which mocks them), two employment entries and two custom sections. `loadDescriptionEditor` is mocked to resolve a stub `DescriptionEditor`: a `textarea` with the given `id` that calls `onChange` on input and counts its own renders, which stands for the `DescriptionField` render count. The test types into the full name field and checks that `EmploymentForm`, `EducationForm`, `SkillsForm`, `LanguagesForm`, any `CustomSectionEditor` and every `DescriptionField` did not render again, while `PersonalDetailsForm` did; then types into the first employment description and checks that only `EmploymentForm` rendered again and neither stub editor did; then types into the title of the first custom section and checks that only that `CustomSectionEditor` rendered again. Form renders are counted with `React.Profiler` around each form or a render counter; the test owns that mechanism. `PersonalDetailsForm` renders again because `setPersonalDetails` replaces the state it receives as `defaultValues`.
- **AC-13**: A description edit renders the form after the letter paints. `DescriptionField` calls the form's handler inside React's `startTransition`, so react-hook-form stores the new HTML at once (`getValues` and the AI rewrite input never lag), and only the re-renders it triggers (the form's `useWatch`, the character counter, the builder state, the preview) run at transition priority after paint. Autosave serializes the `useWatch` value, so it follows the transition render; with its 800 ms delay it still saves every change, and only real changes. Typing in a description keeps every letter in the same frame as the key press, and the employment form's rewrite suggestion is still dismissed when the user edits. If, measured on a local build, the description p90 (median of three runs) stays above the AC-10 limit with the transition, the build stops and takes the numbers back to the owner; no fallback is planned.
- **AC-14**: Tests: (1) a jsdom test renders `DescriptionField` inside a small harness (`useForm` plus a `Controller` for one description, the editor loader mocked to a stub that calls `onChange` on input, and a render counter in the harness body). After the stub calls `onChange` once, `getValues` read synchronously in the same tick returns the new HTML while the harness render count has not moved yet; after `act` settles, the count has moved and the form's handler was called exactly once. (2) An `employment-form.test.tsx` case: with a rewrite suggestion shown, editing the description dismisses it. (3) `builder-shell.render.test.tsx` passes unchanged.

## Decision

Fix in place, in five slices after the measurement slice: split the editor into a lazy chunk with a read only stand in, then defer and memoise the preview, then batch the builder's layout measurement per frame, then memoise the form sections so a keystroke re-renders only its own section (slice 5, added 2026-12-22 after the first close out showed typing barely moved), then pass a description change to the form after paint (slice 6, added the same day after slice 5 left the description at 80 ms). No new dependency: `next/dynamic`, `useDeferredValue`, `React.memo`, `useCallback`, `startTransition` and `requestAnimationFrame` are all in the stack today. Memoising is done by hand, not with the React Compiler. Each slice ships on its own and is measured against the typing baseline.

**Implementation skills**: `vercel:react-best-practices` (bundle splitting, rerender and deferred value rules) for slices 2 to 4; `playwright-best-practices` for the e2e and visual waits and the fit parity check.

## Feature design

**Data model sketch**: no database change. The only stored data change is the baseline file:

| Key in `docs/audit/baseline.json`  | Shape                                                                                             | Notes                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `schemaVersion`                    | `3`                                                                                               | was `2`; `readBaseline` in `run.ts` accepts 2 and 3 |
| `typing`                           | `{ "full name": T, "employment description": T }`, `T = { medianMs, p90Ms, maxMs, measuredKeys }` | new, optional on the type (`typing?:`)              |
| `tolerances.typingIncreasePercent` | `15`                                                                                              | new, defaults to 15 when missing                    |

Compare gains one verdict string, `no baseline`, shown in the verdict column when the baseline has no value for a row; it counts as neither pass, warn nor fail in the totals line.

**Typing run (slice 1)**: a new `scripts/baseline/typing.ts`, called from `run.ts` after the server timings, using Puppeteer like the rest of `scripts/baseline/`.

1. Launch Chromium, sign in with `signIn(page)` from `lighthouse.ts`, and open `SERVER_PAGES["/builder/[resumeId]"]` (the seeded `minimal` resume).
2. Call `page.emulateCPUThrottling(4)`.
3. In the page, record three things: the `timeStamp` of every `keydown` (a capture phase listener on `window`, so every key has a start even when the browser reports no entry for it), a `PerformanceObserver` for `event` entries with `durationThreshold: 16` keeping those whose `name` is `keydown`, and a `PerformanceObserver` for `longtask` entries. Both observers use `buffered: true` and start before the warm up keys; only the 40 measured keys' timestamps are kept, and the entries are read after the 500 ms wait. All three times (`event.timeStamp`, the entries' `startTime`) count from the page's `timeOrigin`, so they compare directly; the browser rounds an entry's `duration` to 8 ms.
4. Per field, in order (full name, then description):
   - Full name: click the input, press End.
   - Description: wait for `#employment-0-description[contenteditable="true"]`, click it, press Control+End (Meta+End on macOS).
   - Press `a` 10 times (warm up, entries discarded), then `a` 40 times, 80 ms apart. Wait 500 ms, read the entries.
   - Each of the 40 keys gets a slot from its own `timeStamp` to the next key's (the last key's slot ends 500 ms after it). Its key to idle is the largest of: 16 ms, its `keydown` entry's end (`startTime + duration`, matched to the key by `startTime`) minus the key's `timeStamp`, and the end of each long task that starts inside the slot minus the key's `timeStamp`. Record median, p90 and `measuredKeys`. A `keydown` entry belongs to the key whose `timeStamp` is within 1 ms of its `startTime`, and each entry is used once. A long task that starts in a slot is charged in full to that key, whatever caused it (autosave, an earlier key's deferred render, garbage collection), even when it runs past the next key; a task that started before the key reaches it only through the key's own event entry (as input delay). Median and p90 are nearest rank, the same `summarize` the server timings use.
   - Press Backspace 50 times to remove the typed keys, then wait for autosave to settle (the "Saved" status, as `timeAutosave` in `server-timings.ts` does), and check the field's text equals what it was before the run. A mismatch stops the run with an error.
5. The run never writes outside `jovra_e2e`.

**Lazy editor (slice 2)**:

- `description-editor.tsx` keeps the editor unchanged. A new `src/components/builder/description-field.tsx` is what the three forms render instead: `employment-form.tsx` (keeps its per field remount `key` and its `onChange` that also dismisses the rewrite suggestion), `education-form.tsx` and `custom-section-editor.tsx` (keeps its `placeholder`). `DescriptionField` takes the same props as `DescriptionEditor` (`id`, `label`, `defaultValue`, `onChange`, `placeholder`) and passes them through.
- `src/components/builder/load-description-editor.ts` exports `loadDescriptionEditor()`: it calls `import("./description-editor")`, retries once after 1000 ms on failure, then rethrows, and caches the promise at module level so the preload and the lazy import share one load. `DescriptionField` uses `dynamic(loadDescriptionEditor, { ssr: false, loading: () => <ReadOnlyDescription …/> })`.
- `src/components/builder/editor-load-boundary.tsx` is a class error boundary, one per field, wrapping the dynamic editor. On error it renders `ReadOnlyDescription` plus the AC-5 note. A failed load stays failed until the page reloads (the lazy import's rejection is cached), which is what the note asks for.
- `ReadOnlyDescription` draws the same outer frame (`rounded-lg border border-border`) and toolbar row as the editor with its buttons disabled, then a content `div` with the editor's classes (`min-h-20 px-3 py-2 t-body [&_a]:underline`), the `id`, `aria-label={label}`, `aria-readonly="true"`, and `<CleanHtml html={defaultValue} />`. An empty value shows a one line skeleton in that area.
- Preload: `BuilderShell` calls `loadDescriptionEditor().catch(() => {})` in a `useEffect` after mount (inside `requestIdleCallback` where the browser has it, else `setTimeout(…, 0)`), so the chunk downloads before the first click in the usual case.
- `immediatelyRender: false` stays.

**Deferred preview (slice 3)**:

- `BuilderShell` memoises `sectionOrder` (today `deriveSectionOrder(...)` returns a new array every render) on its real inputs, then builds one `previewContent` object with `useMemo` over the section states the preview reads (personal details, links, employment, education, skills, languages, custom sections, template id, text settings, layout settings, section order). It passes `useDeferredValue(previewContent)` to `<ResumePreview>`.
- Live, not deferred: `pageFormat` and the scale from `useContainerScale` / `previewMaxWidth`, so the page box and its content never disagree on size for more than the deferred render.
- `ResumePreview` is exported as `memo(ResumePreviewImpl)`. `onPageChange={setPagerInfo}` is already stable. The `pagerInfo` object it sets holds `goToPage`, which `usePagedPreview` must return through `useCallback` so a settle does not re-render `BuilderShell` for nothing.
- `fitKey` moves into a `useMemo` over the same fields it lists today. `getTemplateCss` gets a module level `Map<TemplateId, string>` cache.

**Per frame measure (slice 4)**:

- `ResumePreview` gains a `batchMeasure` prop, `false` by default; only `BuilderShell` sets it. Every other render site keeps today's synchronous measuring, so the print page, PDF, share page, cards, onboarding and template picker are unchanged.
- With `batchMeasure`, one `requestAnimationFrame` callback runs the fit loop (unchanged: up to 3 levels, reading `scrollHeight` after each step) and then the paged measure, so paging always measures the settled fit. A new change cancels the pending frame. `data-fit-ready` is removed while a frame is pending and set again after it.
- The existing hook tests stub `requestAnimationFrame` the way `use-container-scale.test.ts` does.

**Memoised form (slice 5)**:

- Why: a typing profile on `1c3e11b` (4x CPU, same keys as AC-1) showed almost all of each key's main thread time in the urgent render of the whole builder form: every section, its Base UI controls and Lucide icons, the react-hook-form fields, and all five `DescriptionField`s, whose Tiptap `useEditor` effect runs on every render (about 25 ms per key typing the full name, 45 ms typing a description). The deferred preview never rendered between keys, so the preview is not the cost.
- `BuilderShell`: the forms already get state setters (`setPersonalDetails`, `setEmployment` and so on), which React keeps stable. Replace the custom section closures (`updateCustomSection(id, …)`, `removeCustomSection(id)` and any other per id closure the custom section editor receives) with `useCallback` handlers that take the `id` and use functional `setCustomSections` updates. The `SortableBlock` wrapper and its inline toggle and move callbacks may stay as they are: they wrap the memoised form, which still skips.
- Each form file wraps its export: `export const EmploymentForm = memo(function EmploymentForm(…) {…})`, same for the others listed in AC-11. A form keeps its react-hook-form state and its `useWatch` → `onValuesChange` effect unchanged.
- `DescriptionField`: new required `name` prop, passed by the three forms from the `Controller` `name` they already use. `memo(DescriptionFieldImpl, (prev, next) => prev.name === next.name && prev.id === next.id && prev.label === next.label && prev.placeholder === next.placeholder && prev.loadFailedLabel === next.loadFailedLabel)`. It keeps the latest `onChange` in a ref updated in an effect, and passes the editor a stable wrapper (`useCallback` over the ref). The `key` that forms already set on it still forces a remount when the value comes from outside.
- Prop audit (cross check, 2026-12-22): the only form props that change every render today are the two custom section closures; the setters and the `labels` values are stable. If the build finds another, make it stable in `BuilderShell` the same way; never compare by deep equality.
- Outside changes to a description, checked: inserting a bullet example and accepting an AI rewrite bump the field's `key` in `employment-form.tsx` (so it remounts with the new `defaultValue`); restoring a deleted entry reloads the page (`recently-deleted-panel.tsx`); undo changes no description value. Education and custom sections have no such path. No new `key` is needed.

**Description change after paint (slice 6)**:

- Why: after slice 5, a description key still took 56 to 88 ms from key press to paint, while full name painted in under 16 ms with about the same CPU work per key (light CPU profile, 4x slowdown: about 54 ms against 47 ms). The difference is timing. Tiptap reports the change from inside the browser's own input event, so React renders the form update before the paint. Passing the change on with `setTimeout` 0 (an experiment, reverted) dropped the description p90 to 40 ms in 4 of 5 runs.
- Chosen: in `description-field.tsx`, `handleChange` becomes `(html) => startTransition(() => onChangeRef.current(html))`, with `startTransition` imported from `react`. Nothing else changes: the forms' `Controller` handlers, autosave and the AI rewrite stay as they are.
- Education and custom sections pass the `Controller` handler straight through; they change only through the shared `handleChange`. The employment form's wrapper (`field.onChange` plus dismissing the suggestion) also runs inside the transition; it only sets state, so that is safe.
- Validation: the forms use `zodResolver` with `mode: "onTouched"`, so after a field has been blurred once, a validation result can land as an urgent update before paint, but only when the error state changes. Measure one typing run after a blur as well.
- Leaving the page: unchanged by this slice. Today an edit less than 800 ms old is lost when the page is left (autosave cancels its timer on unmount); see Follow-up.

**API surface**: no new route or action. The builder keeps the same autosave server actions with the same inputs and outputs.

**Value sourcing**:

| Action             | Value produced / displayed    | Source                                                                                                                               |
| ------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Typing run         | key to idle per key           | later of the `keydown` entry end and the end of long tasks starting in the key's slot, minus the key's `timeStamp`; 16 ms floor      |
| Typing run         | which user and resume         | `signIn` (`lighthouse.ts`) and `SERVER_PAGES["/builder/[resumeId]"]` (`types.ts`)                                                    |
| Typing run         | the description field         | `#employment-0-description`, the `id` the employment form already passes to the editor                                               |
| Typing run         | CPU slowdown                  | fixed 4, `page.emulateCPUThrottling`                                                                                                 |
| Compare            | warn threshold                | `tolerances.typingIncreasePercent` (15, default when missing)                                                                        |
| Read only stand in | the description text          | the `defaultValue` prop each form already passes to the editor                                                                       |
| Load failure note  | message text                  | `Builder.editorLoadFailed` in the four catalogs, through `BuilderLabels`                                                             |
| Deferred preview   | what the preview shows        | `useDeferredValue` of the same section states `BuilderShell` holds today                                                             |
| Close out          | builder bundle and TBT before | the AC-2 baseline (`bundle.routes["/builder/[resumeId]"]`, `lighthouse["/builder/[resumeId]"].tbtMs`)                                |
| Close out          | typing p90 verdict            | median of three typing runs' p90 per field on `main`, against the AC-2 baseline (79 ms, 96 ms)                                       |
| Memoised form      | when a section re-renders     | its own state slice from `BuilderShell` (setter identity is stable), its `id` for custom sections                                    |
| Description change | the form's description value  | the editor's `getHTML()` through `hexStyleColors`, stored at once by `Controller` `field.onChange`; only the re-render waits (AC-13) |
| Description field  | the editor's text             | `defaultValue` on mount only; later outside changes arrive by a new `key`, as today                                                  |

**Key invariants**:

- Autosave sends the form's live state, never the deferred copy. Deferral affects only what the preview renders.
- Only the builder defers or batches measuring. The print page and the share page measure synchronously as today, and the PDF comes from the same settled DOM.
- A description can't be edited until its live editor is mounted, so no keystroke is lost in the hand over.
- No user content goes into the read only stand in without `CleanHtml`.
- A memoised section must still show every change to its own data. A prop that would change what a section shows is never left out of a memo comparison; only `DescriptionField` ignores `defaultValue` and `onChange`, for the reasons in AC-11.

**Security model**: unchanged. The stand in renders stored HTML through `CleanHtml`, the same path every preview uses. The typing run uses only the e2e database and the seeded user.

**Configuration required**: none.

**Critical test scenarios**:

- Happy path: open the builder, each description shows the stand in, then the live editor; type in the full name and a description and the preview updates. Verifies **AC-3**, **AC-4**, **AC-6**.
- Failure case (e2e): after the builder hydrates, route every new `/_next/static/chunks/*.js` request to a 503, then open a form whose editor has not loaded; check the stand in, the note after the retry (real time, 5 second timeout), and that the full name still saves. Verifies **AC-5**.
- Fit parity (Playwright): for each template and both page formats, load the same resume with `batchMeasure` on and off and compare `data-fit-level` and the page count. Verifies **AC-7**, **AC-8**.
- Description after paint: AC-14's three tests. Verifies **AC-13**, **AC-14**.
- Render isolation (jsdom): AC-12's test. Verifies **AC-11**, **AC-12**.
- Outside changes still reach a description: insert a bullet example and accept an AI rewrite, and the editor shows the new text (existing employment form tests stay green). Verifies **AC-11**.
- Measurement: unit tests for the 16 ms floor, a key whose cost is only a long task after its paint, a long task in the next key's slot not counted against this key, median and p90 with missing entries, v2 baseline loading, and the `no baseline` verdict. Verifies **AC-1**, **AC-2**.

## Build plan

Tracer Bullet: each slice runs end to end and is measured before the next one starts.

1. **Typing run and baseline.** Add `scripts/baseline/typing.ts`, the `typing` block, `schemaVersion: 3` with v2 loading, the `no baseline` verdict, the compare rows and the `baseline.md` table, plus unit tests. Record the baseline from `main` (home wifi, port 3100 free) and merge it before any later slice. Satisfies **AC-1**, **AC-2**.
2. **Lazy editor.** Add `description-field.tsx`, `load-description-editor.ts`, `editor-load-boundary.tsx`, `ReadOnlyDescription` and `Builder.editorLoadFailed`; switch the three forms to `DescriptionField`; preload after mount; add a "wait for live editors" option to the visual helper `openForScreenshot` and the same wait to the builder and AI e2e specs that type into a description; add the chunk failure e2e. Check the bundle stats for ProseMirror, run `baseline:compare`. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-9**.
3. **Deferred, memoised preview.** Memoise `sectionOrder` and `previewContent`, `useDeferredValue`, `memo` on `ResumePreview`, stable `goToPage`, `fitKey` in `useMemo`, `getTemplateCss` cache. Run `baseline:compare`. Satisfies **AC-6**, **AC-7**, **AC-9**.
4. **Per frame measure.** The `batchMeasure` prop, one shared frame for fit then paging, `data-fit-ready` cleared while pending, stubbed frames in the hook tests, the fit parity Playwright check, PDF export e2e and the visual suite. Run `baseline:compare`. Satisfies **AC-7**, **AC-8**.
5. **Memoised form.** `memo` on the seven section forms, stable custom section callbacks by `id`, `DescriptionField` memo with the latest `onChange` ref, the AC-12 render test. Run the builder and AI e2e suites, the visual suite, and three typing runs. Satisfies **AC-11**, **AC-12**.
6. **Description after paint.** `startTransition` in `DescriptionField`, the AC-14 tests, three typing runs on a local build plus one after a blur. If the runs miss, stop and report to the owner. Run the builder and AI e2e suites and the visual suite. Satisfies **AC-13**, **AC-14**.
7. **Close out.** Full suites, `baseline:compare` on `main`, three typing runs, record the before and after on the section 10 close out line in `docs/scope/scope.md`. If typing still misses AC-10 after slice 6, stop and take the numbers back to the owner; no further slice is planned. Satisfies **AC-10**.

## Consequences

**Positive**:

- The builder's first load drops by roughly the editor's 177 KB gzipped (about 37%), which helps every builder visit, including phones on slow networks.
- Typing stops paying for a full preview render and up to three forced layouts on every key on slow devices.
- The baseline gains a typing number, so later sections can't make typing slower without a warning.

**Negative / tradeoffs**:

- On a slow network, a description can briefly be read only after the page opens. The user sees their text but can't edit it until the chunk arrives. If the chunk fails twice, editing that description needs a page reload.
- During fast typing on a slow phone, the preview trails the form for a moment. This was accepted in the design conversation.
- More moving parts: the retry, the error boundary, the `batchMeasure` path beside the synchronous one, and a measurement that depends on Chromium's Event Timing and throttling. The typing numbers are local lab numbers, not field data from real users. The 16 ms floor means very fast typing reads as 16 ms, so gains below that don't show.
- The builder's fit settles up to one frame (about 16 ms) later than today.
- Slice 5 adds memo rules a later change can break without noticing: a new prop built inline in `BuilderShell` silently turns a section's memo off. The AC-12 test catches that for the sections it covers.
- Slice 6 lets the preview and the form's derived bits (character counter, rewrite button state) trail the editor by a frame or so during fast typing; the text itself is never behind.
- The bundle target was eased to 25% and the typing target to 30% after the first close out. The original 30% and 50% goals were not met.

**Neutral**:

- `baseline.json` goes to schema version 3.
- The forms render `DescriptionField` instead of `DescriptionEditor`; the editor itself is unchanged.

## Follow-up

- [ ] Add to the scope follow ups (from spec 0010): **F4, dashboard cards**: each card mounts a full live preview with its own fit and paging work; it grows with the number of resumes (this also covers spec 0009's "Lighter dashboard cards").
- [ ] Add to the scope follow ups: **F5, share page JavaScript**: the read only share page ships the whole client preview, 202 KB gzipped first load; render the resume on the server and keep a small client wrapper for scaling.
- [ ] Add to the scope follow ups: **F3, Zod in the builder**: about 46 KB gzipped of form validation code in the browser.
- [ ] Add to the scope follow ups: **F6, template CSS elsewhere**: the AC-7 cache covers every render site for free, so this one closes with slice 3 unless the numbers say otherwise.
- [ ] Add to the scope follow ups: **F7, save on page leave**: autosave waits 800 ms and cancels on unmount, so leaving the page right after an edit loses it. Flush pending saves on `pagehide`. Found 2026-12-22 while designing slice 6.
- [ ] Two quick checks from the typing profile, worth a look only if slice 5 misses: give Tiptap stable `extensions` and `editorProps` (tried alone on `1c3e11b`, no measurable change), and check whether `SortableBlock` (dnd-kit `useSortable`) shows in the profile after slice 5.
- [ ] Check after slice 2 whether `@dnd-kit` and Base UI chunks on the builder are worth splitting too; record a follow up only if they show in the numbers.

## Rationale

See [rationale.md](rationale.md).
