# Review: spec 0010, speed up the builder in the browser

REVIEWED_BY: Sonnet 5.5 (code written on Opus)
SCOPE: branch, 71deeda~1 to working tree
VERDICT: Approve with minor notes. No blockers, no majors.

I checked the code against AC-3 to AC-7, AC-11 and AC-13 by reading it. I did not run the test suite or the e2e specs, and I did not read every test file or the baseline scripts in full.

## What I checked and found sound

- The editor loads in its own chunk through one shared promise. A failed load retries once after a second, then the failure is cached until reload (`load-description-editor.ts`). The idle preload swallows its own rejection, so no unhandled error.
- The stand in (`read-only-description.tsx`) renders stored HTML through `CleanHtml`, has no contenteditable, so no keystroke can be lost while the editor loads.
- `editorLoadFailed` exists in en, es, fr and ro.
- The memo on `DescriptionField` ignores only `defaultValue` and `onChange`. I traced the three forms that use it. Employment keys the field by `field.id` plus a rewrite counter, and education and custom section wrap it in an item keyed by `field.id`, so a removed or moved entry remounts and never shows or writes another entry's text. The `name` comparison covers the case where the index shifts.
- `onChange` goes through a ref, so a stale closure is not possible while `name` is unchanged. `startTransition` wraps the form handler only after react-hook-form stores the value, so autosave and `getValues` see every keystroke. Transitions are deferred, never dropped.
- Batched measurement runs fit first, then paging, in one frame. The frame is cancelled on a new change, and `data-fit-ready` is cleared while a frame is pending. The non builder callers keep the old synchronous path (`deferred` defaults to false), so the fit result is unchanged elsewhere.
- `fitKey` is memoised, `CustomSectionEditor` handlers take the section id and are stable.
- `builder-bundle.spec.ts` checks both that the editor is out of the first load and that it still ships in its own chunks, so it cannot pass on nothing.

## Findings

### Minor

- `src/components/builder/description-field.tsx:70` The `name` prop is stripped with `const { name: _memoOnly, ...rest }` plus `void _memoOnly`. It works, but it is a lint workaround. Cleaner: take `name` out of the editor props type, or destructure it in the signature and mark it used by the memo comparison only.
- `src/components/builder/description-field.tsx:55` `onChangeRef.current` is refreshed in `useEffect`, so it is current only after paint. A change event that fires between a render with a new handler and its effect would call the older one. Today the handler is bound to `name` only, so the older one is equivalent, but `useLayoutEffect` would remove the window. Low risk.
- `src/components/builder/employment-form.tsx:364` The inline `onChange` closes over `field.id` and calls `dismissSuggestion(field.id)`. Because the memo ignores `onChange`, this is safe only because the field is keyed by `field.id`. A short comment next to the key would stop someone removing that key later and causing the wrong suggestion to be dismissed.
- `src/components/builder/read-only-description.tsx:11` The toolbar glyph list duplicates the real editor's list by hand. If the editor toolbar changes, the layout shift returns silently. A shared constant, or a test that compares the two, would keep them in step.
- `src/components/builder/resume-preview.tsx:541` With `batchMeasure`, fit and paging results appear one frame after the render. This is the intended trade (AC-7), but anything that reads the sheet right after a render, such as an export or a test, must wait on `data-fit-ready`. Worth one line in the spec notes if it is not there already.

### Nits

- ⚪ `src/components/builder/editor-load-boundary.tsx:13` The boundary has no `componentDidCatch`, so a load failure is not logged anywhere. Fine for a client chunk error, but a console warning would help debugging.
- ⚪ `src/components/builder/read-only-description.tsx:41` The emoji link glyph in the toolbar list is decorative and hidden from assistive tech, so no change needed. Noted only because the project asks for no emojis in output, not in UI.

## Tests

Tests sit beside the code (`use-one-page-fit.test.ts`, `use-paged-preview.test.ts`) plus three e2e specs (editor load, fit parity, bundle). Coverage looks adequate for the risky parts: retry, fallback, fit parity, bundle split. I did not see a unit test that removes an employment entry while a description is mounted and checks the neighbour's text. That is the main memo risk, so one such test would be a good addition (minor).

## Strengths

Careful, well commented design where every memo and transition choice is tied to an AC, with a guard in e2e against the editor creeping back into the first load.
