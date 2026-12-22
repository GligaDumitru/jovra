# 0010. Rationale

## Context

The scope's section 10 asks for bundle and Web Vitals numbers that beat the baseline, and for typing in the builder to stay smooth on a mid range phone. The section 1 baseline already holds bundle sizes and Lighthouse scores, but nothing that measures typing.

Today's numbers (baseline from `ba55f8e`, PR #224) show where the weight is:

| Route                 | First load JS (gzip) | Lighthouse score | TBT      |
| --------------------- | -------------------- | ---------------- | -------- |
| `/builder/[resumeId]` | 475 KB               | 73               | 1,629 ms |
| `/dashboard`          | 223 KB               | 88               | 462 ms   |
| `/r/[shareId]`        | 202 KB               | 87               | 515 ms   |
| `/`                   | 194 KB               | 94               | 288 ms   |

The builder is the outlier on every measure, and it is where people spend their time. The owner chose to fix the builder only in this section and to record the other findings as follow ups. Users may see a small loading state and a preview that trails during fast typing, but nothing else may change.

## Options considered

### Option 1: Fix in place (chosen)

Split the editor out of the first load, defer and memoise the preview, and measure layout once per frame. Everything is already in the stack.

- Pro: no new dependency, each slice is small, ships alone, and reverts with one commit.
- Pro: targets the two measured costs directly (the editor's bytes, the per keystroke render).
- Con: a lazy editor brings a brief read only state on slow networks, plus a retry path to maintain.

### Option 2: Move builder state into a store with selectors (for example Zustand)

Each form and the preview subscribe only to the slice they read, so a keystroke re-renders only what changed.

- Pro: the finest grained renders; scales if the builder grows.
- Con: rewrites the state flow of the builder, its autosave and every form, which is the riskiest code in the app. That is a big bang change for a gain `useDeferredValue` plus `memo` mostly gets.
- Con: a new dependency and a new pattern to learn.

### Option 3: Replace Tiptap with a lighter editor

- Pro: smaller bytes even once loaded.
- Con: the colour, highlight and link handling (spec 0007) and the stored HTML format would all need checking again. The user sees a different editor, which the audit rules out.

### Option 4: Debounce the preview (fixed delay, for example 150 ms)

- Pro: simple.
- Con: adds a fixed lag even on fast devices, where `useDeferredValue` adds none. A fixed delay is a guess, while deferral adapts to the device.

## Rationale

Option 1 fixes the measured causes with tools React and Next.js already provide, in slices small enough to measure one at a time, which matches the Tracer Bullet approach the audit follows. Splitting out the editor attacks the biggest single chunk (Tiptap plus linkify is about 177 KB gzipped of the builder's 475 KB). Deferral plus `memo` removes the full preview render from the keystroke's critical path, which is what Event Timing measures. Batching the measure per frame stops up to three forced layouts per keystroke. Options 2 and 3 cost far more risk for a gain this section does not need. Option 4 is strictly worse than deferral.

The typing baseline is recorded from `main` before any fix, as the first slice. In section 9 the baseline landed after the fixes, so the "before" had to come from a separate local trial.

## Evidence: client scan (2026-12-20)

**First load chunks by library** (gzip, from `.next/diagnostics/route-bundle-stats.json`, build on `main`):

| Chunk contents            | Size        | Routes                                            |
| ------------------------- | ----------- | ------------------------------------------------- |
| Tiptap + linkifyjs        | 130 KB      | builder                                           |
| react-dom                 | 72 KB       | all                                               |
| Tiptap (ProseMirror core) | 47 KB       | builder                                           |
| Next.js router            | 36 KB       | all                                               |
| Zod (two chunks)          | 46 KB       | builder                                           |
| Base UI (several chunks)  | about 55 KB | builder (some shared)                             |
| DOMPurify                 | 22 KB       | builder, dashboard, share (accepted in spec 0007) |

**Keystroke path** (from a read of the code):

- State is one `useState` per section in `BuilderShell` (`src/components/builder/builder-shell.tsx:134-147`). A keystroke sets state there and re-renders `ResumePreview` with every prop. There is no `memo`, `useDeferredValue` or transition on this path.
- `ResumePreview` builds `fitKey` with `JSON.stringify` of the whole resume on every render (`resume-preview.tsx:473`) and injects `getTemplateCss(templateId)` as a fresh string (`resume-preview.tsx:626`).
- `useOnePageFit` runs on every `fitKey` change and loops up to 3 levels, reading `scrollHeight` after each (forced layout). `usePagedPreview` then measures the columns again.
- `use-autosave.ts` also runs `JSON.stringify` per change for its comparison (800 ms debounce).
- One Tiptap editor mounts per description in three forms (employment `employment-form.tsx:354`, education `education-form.tsx:254`, custom sections `custom-section-editor.tsx:214`), all at load, imported statically. No `next/dynamic` exists in the builder.
- `useOnePageFit` and `usePagedPreview` also run on the print page (which the PDF export waits on through `data-fit-ready`), the share page, dashboard cards, onboarding and the template picker, so any change to how they measure is limited to the builder.

**Findings left for later** (recorded as scope follow ups): F3 Zod in the builder, F4 dashboard cards that each mount a full live preview, F5 the share page shipping the full client preview, F6 template CSS rebuilt on the share page and cards.

## Typing metric change (2026-12-20)

The first version of AC-1 timed each key by its Event Timing `keydown` duration alone. A smoke run of the slice 1 build on the local production build showed the employment description at a median of 104 ms and a p90 of 112 ms (40 of 40 keys measured), but the full name at the 16 ms floor (0 of 40 keys measured). Each full name key still set off a 60 to 84 ms long task: the preview update runs in a later task, after the key's paint, so the event entry never sees it. The metric could never show that field getting faster, and AC-10 could not be met for it.

Options weighed:

- **Key to idle (chosen).** Add the end of the long tasks a key starts to its event entry. It counts the work that makes the next key wait, for both fields, and it drops when the deferred preview renders in small chunks that yield to input, which is the point of slice 3.
- **Key to preview shown.** Time until the preview text has the new character. Rejected: slice 3 makes the preview trail on purpose, so this number can rise while typing gets smoother.
- **Faster key cadence.** Keep the event entry alone and type every 40 ms, so leftover work lands in the next key's input delay. Rejected: the result depends heavily on the chosen interval and is noisy.

Tradeoffs:

- A task under 50 ms is not a long task, so a key that leaves 30 ms of work behind still reads as its paint time. Once the deferred preview renders in small chunks, the full name field will likely read the 16 ms floor. That meets AC-10, but a later slowdown that stays under 50 ms will not show. Accepted: a busy time per key reading over the Chrome DevTools Protocol would see it, but adds parts AC-10 does not need. Revisit if a regression slips past.
- A deferred render can finish all at once in one or two slots, which the median and p90 over 40 keys hide. `maxMs` is recorded beside them for a person to read; it is not judged.
- The cross check (another model) raised these points and the matching, timing base and attribution rules now written in the typing run steps.

## Cross check (2026-12-20)

An independent read on another model found 20 points, none of which changed the decision. The fixes applied: the three forms that use the editor; Puppeteer and the existing `signIn` helper for the typing run; a 16 ms floor for keys Event Timing does not report (it skips entries under 16 ms); a Backspace reset that keeps the seeded text; v2 baseline loading with a new `no baseline` verdict; a shared `loadDescriptionEditor` instead of a `preload` method `next/dynamic` does not have; per frame measuring limited to the builder behind a `batchMeasure` prop, so the print page and PDF are untouched; fit parity as a Playwright check, since jsdom has no layout; explicit waits for the live editor in the visual and e2e suites; a named message key; and memoising `sectionOrder`, which would otherwise defeat `memo`.

## Revision after the first close out (2026-12-22)

The first close out on `main` (`1c3e11b`, after slices 1 to 4) ran `baseline:compare`: 0 fail, but the AC-10 goals missed. Builder first load JS went from 486,016 to 353,673 bytes (−27.2%, the goal was −30%). Typing p90 went from 79 to 76 ms for the full name (−3.8%) and stayed at 96 ms for the description (the goal was −50%). Builder TBT went from 1,477 to 1,525 ms (the goal was lower).

**Typing profile.** Chrome traces of the AC-1 typing run (4x CPU, 40 keys 80 ms apart), at the baseline's 800×600 window and again at 1440×900, both showed the same split. Nearly every key's main thread time (about 110 ms traced for the full name, 135 ms for a description, with tracing overhead) is the urgent input handler re-rendering the whole builder form: every section, Base UI buttons and selects, Lucide icons, react-hook-form fields, and all five `DescriptionField`s, whose Tiptap `useEditor` effect runs every render and schedules and clears timers (about 25 ms per key for the full name, 45 ms for a description). The preview's code did not show in the traces at all: the urgent work is longer than the 80 ms key gap, so the deferred preview render waits until typing stops. Slices 3 and 4 already took the preview out of the typing cost; what is left is the form.

Giving Tiptap stable `extensions` and `editorProps` on its own made no measurable difference (three typing runs, inside run to run noise), so it was reverted.

**Options for slice 5.**

| Option                                                            | For                                                                             | Against                                                                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Manual `React.memo` plus stable callbacks (chosen)                | Explicit, testable with a render count test, no new dependency, about ten files | A later inline prop can silently undo it (AC-12 guards the main paths)                                                                   |
| React Compiler in annotation mode for the builder files           | Less handwritten memo code                                                      | A new build dependency and a slower build; react-hook-form has known compiler quirks with watched values; harder to see what is memoised |
| Lift form state out of `BuilderShell` into a store with selectors | Fine grained updates by design                                                  | A large refactor of every form and autosave, far beyond this section                                                                     |

**Owner decisions (2026-12-22).** Update spec 0010 in place (slice 5 is new, close out becomes slice 6). Manual memo. Typing target lowered to p90 −30% for both fields, judged on the median of three runs because runs vary by about 10 ms. Bundle result accepted: the target becomes −25%; Zod (F3) stays a follow up. TBT becomes a guard: no more than 10% above baseline, since memoising does not change load time.

## Description after paint (2026-12-22)

After slice 5, three typing runs gave full name p90 16 ms (the floor) and description p90 80, 72 and 80 ms, still above the 67 ms limit. Render counts (a jsdom fiber walk) showed both the employment form and the personal details form render twice per key (their own `useWatch`, then the new `defaultValues` from the builder), so the forms do the same kind of work. A light CPU profile (CDP sampling, without the heavy trace categories, which inflate the times several fold) showed similar CPU work per key: about 54 ms for the description and 47 ms for the full name. The Event Timing entries showed the difference: every description key took 56 to 88 ms from key press to paint, every full name key under 16 ms. Tiptap reports its change from inside the browser's input event, so React renders the form update before the paint; on a plain input the letter paints first and the rest runs after. An experiment that passed the change on with `setTimeout` 0 gave description p90 40 ms in 4 of 5 runs (one 184 ms run while the machine was loaded); it was reverted.

| Option                                             | For                                                                                                    | Against                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `startTransition` around the form handler (chosen) | The value is stored at once, so the AI rewrite, autosave and leaving the page see no new gap; one line | Not measured yet; a transition can trail during fast typing       |
| `setTimeout` 0 (measured, fallback)                | Measured at 40 ms p90                                                                                  | The value lags by a task, so it needs flushes on blur and unmount |
| `requestAnimationFrame`                            | Runs right before the next paint                                                                       | Before paint, not after, so it would not help                     |

Owner decisions (2026-12-22): `startTransition`. The `setTimeout` fallback was dropped after the cross check: the editor has no blur hook, an unmount flush could write a removed entry back through react-hook-form's re-register, and the handler ref could be stale. A miss goes back to the owner instead. Saving on page leave stays a separate follow up (F7); slice 6 must not make it worse.
