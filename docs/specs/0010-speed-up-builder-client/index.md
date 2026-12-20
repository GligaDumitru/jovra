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
- **AC-10**: Close out on `main`, judged by a person from `baseline:compare` and `baseline.json` (like the section 9 PDF goal): the builder's first load JS (`bundle.routes["/builder/[resumeId]"]`, 486,016 bytes gzipped in the AC-2 baseline) is at least 30% lower; the typing p90 for both fields is at least 50% lower than the AC-2 baseline; the builder's Lighthouse TBT (Total Blocking Time) is lower than its baseline; every other route's bundle and Lighthouse numbers and every server timing pass `baseline:compare` within today's tolerances; the unit, e2e and visual suites pass.

## Decision

Fix in place, in three slices after the measurement slice: split the editor into a lazy chunk with a read only stand in, then defer and memoise the preview, then batch the builder's layout measurement per frame. No new dependency: `next/dynamic`, `useDeferredValue`, `React.memo` and `requestAnimationFrame` are all in the stack today. Each slice ships on its own and is measured against the typing baseline.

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

**API surface**: no new route or action. The builder keeps the same autosave server actions with the same inputs and outputs.

**Value sourcing**:

| Action             | Value produced / displayed    | Source                                                                                                                          |
| ------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Typing run         | key to idle per key           | later of the `keydown` entry end and the end of long tasks starting in the key's slot, minus the key's `timeStamp`; 16 ms floor |
| Typing run         | which user and resume         | `signIn` (`lighthouse.ts`) and `SERVER_PAGES["/builder/[resumeId]"]` (`types.ts`)                                               |
| Typing run         | the description field         | `#employment-0-description`, the `id` the employment form already passes to the editor                                          |
| Typing run         | CPU slowdown                  | fixed 4, `page.emulateCPUThrottling`                                                                                            |
| Compare            | warn threshold                | `tolerances.typingIncreasePercent` (15, default when missing)                                                                   |
| Read only stand in | the description text          | the `defaultValue` prop each form already passes to the editor                                                                  |
| Load failure note  | message text                  | `Builder.editorLoadFailed` in the four catalogs, through `BuilderLabels`                                                        |
| Deferred preview   | what the preview shows        | `useDeferredValue` of the same section states `BuilderShell` holds today                                                        |
| Close out          | builder bundle and TBT before | the AC-2 baseline (`bundle.routes["/builder/[resumeId]"]`, `lighthouse["/builder/[resumeId]"].tbtMs`)                           |

**Key invariants**:

- Autosave sends the form's live state, never the deferred copy. Deferral affects only what the preview renders.
- Only the builder defers or batches measuring. The print page and the share page measure synchronously as today, and the PDF comes from the same settled DOM.
- A description can't be edited until its live editor is mounted, so no keystroke is lost in the hand over.
- No user content goes into the read only stand in without `CleanHtml`.

**Security model**: unchanged. The stand in renders stored HTML through `CleanHtml`, the same path every preview uses. The typing run uses only the e2e database and the seeded user.

**Configuration required**: none.

**Critical test scenarios**:

- Happy path: open the builder, each description shows the stand in, then the live editor; type in the full name and a description and the preview updates. Verifies **AC-3**, **AC-4**, **AC-6**.
- Failure case (e2e): after the builder hydrates, route every new `/_next/static/chunks/*.js` request to a 503, then open a form whose editor has not loaded; check the stand in, the note after the retry (real time, 5 second timeout), and that the full name still saves. Verifies **AC-5**.
- Fit parity (Playwright): for each template and both page formats, load the same resume with `batchMeasure` on and off and compare `data-fit-level` and the page count. Verifies **AC-7**, **AC-8**.
- Measurement: unit tests for the 16 ms floor, a key whose cost is only a long task after its paint, a long task in the next key's slot not counted against this key, median and p90 with missing entries, v2 baseline loading, and the `no baseline` verdict. Verifies **AC-1**, **AC-2**.

## Build plan

Tracer Bullet: each slice runs end to end and is measured before the next one starts.

1. **Typing run and baseline.** Add `scripts/baseline/typing.ts`, the `typing` block, `schemaVersion: 3` with v2 loading, the `no baseline` verdict, the compare rows and the `baseline.md` table, plus unit tests. Record the baseline from `main` (home wifi, port 3100 free) and merge it before any later slice. Satisfies **AC-1**, **AC-2**.
2. **Lazy editor.** Add `description-field.tsx`, `load-description-editor.ts`, `editor-load-boundary.tsx`, `ReadOnlyDescription` and `Builder.editorLoadFailed`; switch the three forms to `DescriptionField`; preload after mount; add a "wait for live editors" option to the visual helper `openForScreenshot` and the same wait to the builder and AI e2e specs that type into a description; add the chunk failure e2e. Check the bundle stats for ProseMirror, run `baseline:compare`. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-9**.
3. **Deferred, memoised preview.** Memoise `sectionOrder` and `previewContent`, `useDeferredValue`, `memo` on `ResumePreview`, stable `goToPage`, `fitKey` in `useMemo`, `getTemplateCss` cache. Run `baseline:compare`. Satisfies **AC-6**, **AC-7**, **AC-9**.
4. **Per frame measure.** The `batchMeasure` prop, one shared frame for fit then paging, `data-fit-ready` cleared while pending, stubbed frames in the hook tests, the fit parity Playwright check, PDF export e2e and the visual suite. Run `baseline:compare`. Satisfies **AC-7**, **AC-8**.
5. **Close out.** Full suites, `baseline:compare` on `main`, record the before and after in the scope. Satisfies **AC-10**.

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

**Neutral**:

- `baseline.json` goes to schema version 3.
- The forms render `DescriptionField` instead of `DescriptionEditor`; the editor itself is unchanged.

## Follow-up

- [ ] Add to the scope follow ups (from spec 0010): **F4, dashboard cards**: each card mounts a full live preview with its own fit and paging work; it grows with the number of resumes (this also covers spec 0009's "Lighter dashboard cards").
- [ ] Add to the scope follow ups: **F5, share page JavaScript**: the read only share page ships the whole client preview, 202 KB gzipped first load; render the resume on the server and keep a small client wrapper for scaling.
- [ ] Add to the scope follow ups: **F3, Zod in the builder**: about 46 KB gzipped of form validation code in the browser.
- [ ] Add to the scope follow ups: **F6, template CSS elsewhere**: the AC-7 cache covers every render site for free, so this one closes with slice 3 unless the numbers say otherwise.
- [ ] Check after slice 2 whether `@dnd-kit` and Base UI chunks on the builder are worth splitting too; record a follow up only if they show in the numbers.

## Rationale

See [rationale.md](rationale.md).
