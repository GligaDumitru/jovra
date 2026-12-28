# Review, feat/stale-tab-overwrites, 2026-12-28 (second pass)

**Reviewed by**: claude-sonnet-5-6 (author on opus)
**Scope**: 80 files, branch vs main (merge base `95943a8`), including the last commit `8acfd38`
**Verdict**: Approve with nits

## Summary

Each written section now has a counter, and a save lands only if it started from the stored count. The core is sound, and the last commit closes both gaps it set out to close: load newer now waits for its save, and the four picker settings now block an export while unsaved. I found no blocker and no major. What is left are narrow edge cases, two of them around load newer and one new trade off from delaying the picker saves.

## Minor

### 🟡 Picking a template, color or level switch is lost on a quick reload, `src/components/builder/builder-shell.tsx:382`

**Problem**: Since `8acfd38`, the template, accent color and both "show level" switches wait 800 ms before saving (a "debounce", a short pause before sending). Before, a click saved at once. Nothing flushes on reload or tab close: I found no `pagehide` or `visibilitychange` listener, and `beforeunload` is only set while a conflict is open.
**Why it matters**: Click a template and reload or close the tab within 800 ms. The old template comes back. The only hint is the "Saving" toast. The e2e test had to start waiting for the save for this reason. The other settings already behaved this way.
**Suggested fix**: Give `useAutosave` a "send now" option for single clicks (keep the delay for the color input and sliders), or accept it and note it in the spec.

### 🟡 Load newer can bring back an older photo, `src/lib/resume/autosaver.ts:305`

**Problem**: A personal details conflict keeps the photo that was stored at the moment of the refusal. If you then upload or remove a photo in this tab while the banner is open, load newer (lines 305 and 216) puts the old photo back into the form and the preview.
**Why it matters**: The database has the new photo, the screen shows the old one until a reload. After a new upload the old image file is normally deleted, so the preview can show a broken image. Nothing wrong gets saved, because autosave never writes the photo. AC-4 says load newer shows the stored photo.
**Suggested fix**: In the personal details `onLoad`, keep the current photo if it changed after the conflict opened. Or read the stored content again at the time of the click. Add a test.

### 🟡 A removal can expire while load newer is waiting for its save, `src/lib/resume/autosaver.ts:202`

**Problem**: In the new lost response path, the form is only replaced after the save is confirmed. A removal pressed just before (or during) that wait keeps its 5 second undo timer. If it runs out first, `use-entry-list.ts:59` records the entry under recently deleted. Then the newer content loads and the entry is back.
**Why it matters**: The entry is both in the list and under recently deleted. Restoring it adds a second copy with the same id. AC-4 says a pending removal is cancelled and leaves nothing there. It needs a lost "keep mine" plus a slow save, so it is rare.
**Suggested fix**: Cancel the section's open undo timers when load newer is pressed, not when the form remounts. Keep in mind the case where the save then fails.

### 🟡 Answering a banner can pull focus away while you type elsewhere, `src/components/builder/section-conflict-banner.tsx:39`

**Problem**: When the banner closes after a click, focus moves to the banner's wrapper. "Keep mine" (and now load newer after a lost response) closes only when the server answers. By then you may be typing in another section.
**Why it matters**: On a slow connection, the cursor jumps out of the field and your next keys go nowhere. AC-3 says the banner does not block typing.
**Suggested fix**: Move focus only if it is still inside the wrapper or on `document.body`.

### 🟡 A conflict closes another section's failure toast, `src/lib/resume/autosaver.ts:122`

**Problem**: `openConflict` closes the one toast that all autosaves share.
**Why it matters**: Skills fails to save and shows a lasting error. Then jobs gets a conflict and the skills error disappears. Export and restore still stop on it, but closing the tab does not warn about the skills text.
**Suggested fix**: Close the shared toast only if this saver wrote its last message, or give each section its own failure toast.

### 🟡 A recreated anonymous draft shows false conflicts with empty content, `src/lib/resume/service.ts:475`

**Problem**: When an anonymous draft has expired, the first save makes a new empty one and writes only its own section. Every other section in the tab still holds a version above 0, while the new row reads 0.
**Why it matters**: You save jobs: fine. You then save skills: refused, and the banner offers "newer" content that is empty. Load newer empties your skills on screen, and your next edit stores that. Keep mine works, so it takes a wrong click. It needs a tab left idle past the 90 day draft lifetime. The spec (line 85) only promises that the first save is not refused.
**Suggested fix**: For an anonymous caller, when the stored version is 0 and the expected one is higher, treat it as a recreated draft and write from 0. Add a test with two sections.

## Nits

- ⚪ `src/components/builder/builder-shell.tsx:363`, each checked section is wired by hand (save, `usePageSaves` entry, banner, form `key`). `use-page-saves.ts:15` takes a `Partial` record, so a missed section compiles.
- ⚪ `src/lib/resume/use-page-saves.ts:8`, `SectionState` and `SectionConflictControls` repeat fields of `AutosaveState`. Derive them with `Pick`.
- ⚪ `src/app/actions/resume.ts:267`, the `as SectionContentUpdate` casts (also line 314) mean nothing ties `section` to the keys that `toUpdate` writes.

## Strengths

- The version filter and the `$inc` happen in one write, and a missing counter reads as 0, so old rows need no backfill.
- `storeNewer` is a careful fix. The banner and your own text stay until the save is confirmed, and the tests cover the save landing, not landing, being refused, failing on the second send and failing again.
- Moving the picker saves into the shell removed two ways of saving settings. Each of the four has a test that shows a failed save blocks the export.
- A source guard test stops a new write path from forgetting the counter.

## Test coverage

Good on the main paths, with unit, component, action, service and e2e tests. Not covered: load newer after a photo change, a removal expiring during a waiting load newer, focus when a banner closes late, a reload right after a picker click, and two sections saved after a draft expired.

What I ran:

- `pnpm exec tsc --noEmit`: passed.
- `pnpm test`: 195 files and 3051 tests passed.
- `pnpm lint`: failed with 4 errors, all in the local `.baseline/` folder. Its warnings are outside this diff (`coverage/`, `description-field.test.tsx`).
- `pnpm format:check`: passed.
- `pnpm knip`: failed on unused exports. The ones shown are toast UI parts and `DELETED_ENTRY_SECTIONS`. I did not compare with `main`.

Not run: the coverage gate, the e2e suite, a build, the dev server. The findings above come from reading the code, not from a running app. `docs/scope/scope.md` says the last build step is not yet verified at runtime, and `verify.md` still has unticked manual checks (screen reader for AC-3, leave warnings for AC-8).

## Earlier findings

From `2026-12-28-feat-stale-tab-overwrites.md`, checked against the current code.

| #     | Earlier finding                                                              | State          | Evidence and my view                                                                                                                                                                                                                                                                      |
| ----- | ---------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | A failed save does not stop a restore or export                              | **Fixed**      | `autosaver.ts:230` `settle()` tries a failed save once more and reports it. `page-saves.ts` and `use-page-saves.ts` stop the action with a toast. `recently-deleted-panel.tsx` waits for it. The last commit extends this to the four picker settings (`builder-shell.tsx:382` to `385`). |
| 2     | A conflict closes another section's failure toast                            | **Still open** | `autosaver.ts:122`. Minor, agreed. Its impact is smaller now, since `settle()` still blocks export and restore. Listed above.                                                                                                                                                             |
| 3     | Load newer after a lost "keep mine" shows text that is not stored            | **Fixed**      | `autosaver.ts:202` to `218` (`storeNewer`) and the `confirm` guard at line 137. The new path has its own small gap (the removal finding above).                                                                                                                                           |
| 4     | A recreated anonymous draft makes other sections conflict with empty content | **Still open** | `service.ts:475` to `486` has no special case. Minor, agreed. Listed above.                                                                                                                                                                                                               |
| 5     | Every checked section is wired by hand                                       | **Still open** | `builder-shell.tsx:328` to `375` and the `key={loads.x}` props. I rate it a nit, not minor: all current sections are wired correctly, so it is upkeep cost and not a present fault.                                                                                                       |
| Nit 1 | The same state shape is declared several times                               | **Still open** | `use-page-saves.ts:8`, `page-saves.ts:3`, `section-conflict-banner.tsx:10`, `autosaver.ts:16`.                                                                                                                                                                                            |
| Nit 2 | Casts hide the link between `section` and `toUpdate`                         | **Still open** | `resume.ts:267` and `314`.                                                                                                                                                                                                                                                                |
