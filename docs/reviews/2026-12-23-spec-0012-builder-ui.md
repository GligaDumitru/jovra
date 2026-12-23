# Review: spec 0012, simplify builder UI (PRs #242 to #249 + uncommitted tests)

**Verdict**: Approve with nits

## Summary

A large refactor (`useEntryList`, `useSectionCollapse`, `DatedEntrySection`, `ReadyFieldset`, key based validation messages, lazy dashboard thumbnails) with no behavior regression found by reading the diff. The named fixes (startup lock, translated form errors, mobile header, lazy thumbnails) are each implemented simply and tested. Nothing blocks merge. The majors below are resilience and contract-drift items worth a follow-up.

## Major

### 🟠 Builder stays locked forever if hydration or a chunk fails, `src/components/builder/ready-fieldset.tsx:21`

**Problem**: `disabled={!ready}` is driven only by hydration. If a client chunk 404s (deploy skew), JS is blocked, or hydration throws and React falls back to client render of a boundary, the fieldset may never flip. The user sees a greyed form with `aria-busy` and no message or way out.
**Why it matters**: Previously a broken page was at least typeable (though edits were lost); now it is a silent dead end. On a slow network the lock is the intended trade, but there is no escape hatch.
**Suggested fix**: Accept the lock, but add a noscript or timeout fallback hint ("still loading, reload if this persists"), or confirm an error boundary above covers chunk failures and surfaces a retry.

### 🟠 Validation messages are now a stringly typed contract, `src/lib/i18n/field-error.ts:68-80`

**Problem**: Zod messages are `key` or `key:max` strings parsed by `split(":")`. Any schema (current or future) that emits plain English, or a Zod default message (too_small on a field with no custom message, url, enum), silently maps to `invalidInput` in forms and to `resumeNameInvalid` in `resumeNameError` (`src/app/actions/resume.ts:384`). `max` becomes `0` when a `textMax` key arrives without a number ("Keep it under 0 characters").
**Why it matters**: A future `.max(n, "text")` regresses to a generic message with no failing test, and `textMax` without a number renders nonsense.
**Suggested fix**: Make `parseValidationMessage` return null for `textMax` without a finite max, and add a guard test (like `error-literal.guard.test.ts`) that every message string in `validations/resume.ts` is built through `validationMessage`.

## Minor

### 🟡 Lazy thumbnail observer ignores nested scroll containers, `src/components/dashboard/dashboard-shell.tsx:~108`

`rootMargin: "100% 0px"` with the implicit root only extends the viewport. If the card grid ever sits inside an `overflow` scroll container, the margin does not apply and cards mount late (visible blank boxes while scrolling). Also no fallback when `IntersectionObserver` is undefined (old Safari, some test or print contexts): the thumbnail would throw in the effect. Guard with `typeof IntersectionObserver === "undefined"` and mount immediately.

### 🟡 Global test IntersectionObserver stub hides lazy behavior, `vitest.setup.ts`

The stub reports every target as intersecting immediately, so all other dashboard tests exercise the eager path. The one controlled test covers AC-9, which is fine, but any future test on a card's absent preview needs `vi.stubGlobal`. Document this in the setup comment.

### 🟡 `useEntryList` suppresses exhaustive-deps, `src/lib/resume/use-entry-list.ts:~100`

`onValuesChange` is keyed on `JSON.stringify(items)`; this is carried over from the old forms (no regression), but now one shared place. A parent that passes an unstable `onValuesChange` closing over changing state would call a stale one. Current parents pass state setters, so safe; note it in the hook comment or use a ref for the callback.

### 🟡 `resumeNameSchema` message change touches two surfaces, `src/lib/validations/resume.ts:~503`

Action tests in `src/app/actions/resume.test.ts:449,454,641` still assert English text via `enTranslations`; fine, but nothing asserts the es/fr/ro rename error end to end. Catalog parity covers keys only.

## Nits

- ⚪ `src/lib/hooks/use-hydrated.ts`, the `useSyncExternalStore` trick is correct; consider naming the file's contract (one way flip, never back to false) in a test for a StrictMode double mount.
- ⚪ `src/components/builder/ready-fieldset.tsx:27`, `data-builder-ready` is used by e2e as a readiness signal; mention it in `e2e/AGENTS.md` so it is not removed as an unused attribute.
- ⚪ `src/lib/resume/use-section-collapse.ts`, `allCollapsed` is true for an empty `keys` array (`every` on empty); harmless today, since the list always has two fixed keys.
- ⚪ `e2e/builder.spec.ts` startup lock test intercepts all `/_next/static/chunks/*.js`; if Next renames the chunk path the test passes vacuously? It would fail on `toBeDisabled` only if routing works, so it is self checking. Fine.

## Strengths

- The startup lock puts saved values in server HTML (`defaultValue`) and the hook flips only the fieldset, so memoised children do not re-render; backed by an `renderToString` unit test and a Slow 3G e2e.
- Duplicated per-form logic (field array, autosave, undoable remove, tombstone) collapsed into one hook with a documented `save` opt-out for the custom section editor.
- Server side error path uses `getTranslations` inside the error path, per AGENTS.md; labels travel raw with `{max}` filled client side.
- Lazy thumbnail is one observer per card, disconnects on mount, and has a controlled test proving it keeps the preview after scroll away.

## Test coverage

Good: server HTML of saved values per form, `useEntryList`, `useSectionCollapse`, `field-error` (112 lines), AC-9 observer, header layout e2e. Gaps: no test for a `textMax` key with a missing or non numeric max; no hydration failure behavior; no check that all schema messages go through `validationMessage`. The three uncommitted test files only add `validationLabels` and server HTML assertions, consistent with the rest.
