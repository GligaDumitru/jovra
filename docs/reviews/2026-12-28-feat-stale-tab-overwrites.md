# Review, feat/stale-tab-overwrites, 2026-12-28

**Reviewed by**: claude-sonnet-5-6 (author model not given)
**Scope**: 79 files, branch vs main (merge base `95943a8`)
**Verdict**: Approve with nits

## Summary

Each written section now has a counter, and a save lands only if it started from the stored count. The core is sound: the check and the increment happen in one `findOneAndUpdate`, saves run one at a time, and a lost response is handled with care. Ownership of the conflict state is clear (`createAutosaver` owns it, the shells only read it). I found no blocker and no major. What is left are edge cases where unsaved or unshown text can still slip, plus some repeated wiring.

## Minor

### 🟡 A failed save does not stop a restore or an export, `src/lib/resume/autosaver.ts:191`

**Problem**: `flush()` only loops while a timer or a save is running. After a save that threw or returned an error there is neither, so `settleSaves()` returns true. Restore then calls `window.location.reload()` (`src/components/builder/recently-deleted-panel.tsx:56`).
**Why it matters**: The network drops, your job edit fails to save, the error toast stays up. You restore a deleted skill. The page reloads and the typed job text is gone. An export in the same state silently uses the old text. The old code also lost it on reload, so this is not new, but this step now exists to protect that text.
**Suggested fix**: Make `flush()` try a failed value once more, and have `settlePageSaves` report sections that are still unsaved so restore and export can stop with a message.

### 🟡 A conflict closes another section's failure toast, `src/lib/resume/autosaver.ts:117`

**Problem**: `openConflict` calls `toast.close(AUTOSAVE_TOAST_ID)`. That id is shared by every autosaver on the page.
**Why it matters**: Skills fails to save and shows a permanent error. Then employment gets a conflict. The skills error disappears, and nothing else tells you skills is unsaved. The shared toast could already be replaced by another section's success, so the weakness is older, but this adds a new way to hit it.
**Suggested fix**: Close the shared toast only if this saver put the last message there, or give failures a toast id per section.

### 🟡 Load newer after a lost "keep mine" shows text that is not stored, `src/lib/resume/autosaver.ts:260`

**Problem**: You press keep mine. The write lands but the response is lost. The banner stays. You then press load newer. `loadNewer` puts the old conflict content in the form and `confirm` clears `unconfirmed`.
**Why it matters**: The database holds your text, the screen shows the other one. An export prints what you thought you dropped. Your next edit is refused against your own save, which breaks AC-6.
**Suggested fix**: When `unconfirmed` is not empty, read the stored content again before loading (or send the version check again and use the fresh refusal). At least add a test that records what you want here.

### 🟡 A recreated anonymous draft makes the other sections conflict with empty content, `src/lib/resume/service.ts:482`

**Problem**: When the draft is gone, the first save recreates it empty and writes only its own section. Every other section in that tab still holds a version above 0, while the new row reads 0.
**Why it matters**: The tab stays open past the 90 day draft lifetime. You edit jobs: saved. You edit skills: refused, the banner offers "newer" content that is empty, and load newer wipes your skills. Keep mine works, so nothing is lost without a click. It is rare, but the spec says an expired draft save is never refused, and that only holds for the first section.
**Suggested fix**: For an anonymous caller, treat a refusal with stored version 0 and a higher expected version as a recreated draft, and write from 0. Add a test that saves two sections after expiry.

### 🟡 Every checked section is wired by hand in several places, `src/components/builder/builder-shell.tsx:314`

**Problem**: For each section you write a `useAutosave` call, an entry in `usePageSaves`, a `SectionConflictBanner` and a `key={loads.x}` on the form. These four live far apart. The cover letter shell solves the same remount with its own `editorKey`.
**Why it matters**: If a new section misses the `usePageSaves` entry, it has no leave guard and no announcement, and nothing fails at compile time. A missing `key` makes load newer leave the old text in the form, which the next edit then saves over the newer one.
**Suggested fix**: A small `useCheckedSection` hook that returns the value, the setter, the form key and the banner controls together. Or build the saves as a `Record<CheckedSection, ...>` (not `Partial`) in the builder so the compiler checks it.

## Nits

- ⚪ `src/lib/resume/use-page-saves.ts:8`, `SectionState`, `PageSaver`, `SectionConflictControls` and `AutosaveState` describe the same shape four times. Derive them from `AutosaveState` with `Pick`.
- ⚪ `src/app/actions/resume.ts:232`, nothing ties `section` to the keys `toUpdate` writes, and the `as SectionContentUpdate` casts (lines 267 and 314) hide it. A type keyed by section would catch a save that bumps the wrong counter.

## Strengths

- The version filter and the `$inc` sit in one write, with `$in: [0, null]` for old documents, so no backfill is needed. Restore bumps the counter in the same `$push`.
- The counter never takes part in authorization. The owner filter guards both the write and the read after a refusal.
- `autosaver.ts` is plain code outside React with short comments that explain why. The one at a time queue, the lost response memory and the frozen starting version are easy to follow.
- The source guard test for the counter stops a future write path from forgetting it.
- The old `updatedAt` context, schema and toast were removed cleanly. I found no leftovers.

## Test coverage

Good on the main paths: the hook tests cover debounce, queueing, lost responses, keep mine, changed again and leaving, and there are service, action, component and e2e tests. Not covered: keep mine that fails on the network and is followed by load newer, restore or export while a save has failed, a conflict while another section shows a failure, and two sections saved after an anonymous draft expired.

What I ran:

- `pnpm exec tsc --noEmit`: passed.
- `pnpm test`: 195 files and 3037 tests passed.
- `pnpm lint`: failed with 4 errors, all in ignored local folders (`.baseline/`), none in the diff.
- `pnpm format:check`: passed.
- `pnpm knip`: failed on unused exports. The ones I saw are UI primitives and `DELETED_ENTRY_SECTIONS`, not added by this diff. I did not run it on `main`.

Not run: the coverage gate, the e2e suite (`verify.md` reports 5 passing), a build, the dev server. `verify.md` still has the screen reader check for AC-3 unticked.
