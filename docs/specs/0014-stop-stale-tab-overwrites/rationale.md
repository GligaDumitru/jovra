# 0014. Rationale: stop a stale tab from overwriting newer edits

## Context

The builder saves each section on its own, 800 ms after the last keystroke, and each save replaces the whole section. If the jobs section is open in two tabs, the older tab holds an old copy of every job. One keystroke there writes that old copy back over the newer one.

The current check was built as a warning only (#83, kept by spec 0009, AC-5). The server always writes, then reports that `updatedAt` had moved. The tab shows "UPDATED ELSEWHERE", takes the new `updatedAt`, and its next save no longer even warns. The text is already gone and no copy is kept.

`updatedAt` is one value for the whole document, moved by every write: a photo, a rename, a template click. A dozen independent autosaves in one tab share it, and two of them can be in flight at once. A refusal based on it would block harmless saves, including a tab's own.

Reading the code for this spec turned up four related faults. They come from reading, confirmed by a second reviewer but not by a run, so the build starts each with a failing test.

| Fault                                                                                                                                    | Where                                                             | Effect                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------- |
| The autosaves for custom sections, the cover letter and the settings run above the `ResumeUpdatedAtProvider` their own component renders | `builder-shell.tsx`, `cover-letter-shell.tsx`                     | they find no timestamp, so these saves never get the warning          |
| Switching to Customize, or collapsing a section, unmounts its form, which cancels a waiting save                                         | `builder-shell.tsx`, `collapsible-section.tsx`, `use-autosave.ts` | text typed in the last 800 ms shows in the preview but is never saved |
| Autosave skips any value equal to the one it first loaded                                                                                | `use-autosave.ts`                                                 | after saving a change, putting the original text back is not saved    |
| A save that throws is not caught                                                                                                         | `use-autosave.ts`                                                 | the toast stays on "SAVING…" after a network failure                  |

If nothing changes, a person can lose written CV content without knowing it, which is the worst failure this product can have.

## Options considered

### Option 1: A counter per section, refuse, then ask

Each written section carries a version number. The database write includes the version it started from, so a stale write matches nothing. The person picks a version in the section itself.

**Pros**:

- Refuses exactly the saves that would overwrite something, and no others.
- One atomic operation, with no lock and no extra call on the normal path.

**Cons**:

- A new field that every section write must keep up to date.
- Needs a real conflict state in the client.

### Option 2: Refuse using the existing `updatedAt`

Add `updatedAt` to the write filter and reuse what is already sent.

**Pros**:

- No new data, and the smallest server change.

**Cons**:

- Any change anywhere blocks every other tab, even over a color.
- All saves in one tab must wait in one line, or the tab conflicts with itself.

### Option 3: Merge automatically

Combine both versions entry by entry, using the entry ids.

**Pros**:

- The person rarely sees a conflict.

**Cons**:

- Needs the common starting version kept on the client, and rules for deletes and reordering.
- Two edits to the same text still need a person to choose, so it adds to Option 1 rather than replacing it.

### Option 4: Let the stale tab win, keep a backup

Store the replaced version and offer to restore it.

**Pros**:

- Nothing interrupts typing.

**Cons**:

- The wrong version is live, on the share page and in exports, until someone notices.
- Needs storage, retention and a restore screen.

## Rationale

The loss happens because a whole section is replaced, so the section is the right size for the check. Option 2 is cheaper on the server but wrong in practice: `updatedAt` moves for reasons that have nothing to do with the text being saved, and a prompt that is usually false teaches people to click through it. A counter was picked over a per section timestamp because it can be raised in the same write and compared exactly.

Asking beats merging here. Two tabs editing the same section is rare, and a wrong silent merge in a CV is worse than one clear question. Option 1 also leaves the way open: a merge could later become a third button on the same banner.

The four faults belong in this work because they share its cause. The save state lives inside forms that come and go, and a conflict cannot live there either, since switching tabs would erase it. The shells already hold every section's value and stay mounted, so running the saves there is needed for the conflict and fixes the faults on the way. A separate save store was considered first and dropped: it would copy state the shells already have.

Smaller calls made here:

- **Settings are not checked.** Each is a single value that is easy to set again. The runner up, one rule for every autosave, would show prompts over a font size.
- **A save without a valid version is refused.** The runner up, counting it as 0, would accept most tabs left open through a deploy, since a missing counter also reads as 0.
- **A conflict also carries an `error`.** An older client that does not know `conflict` then reports a failure instead of "SAVED".
- **The tab recognizes its own lost save by content.** The runner up, a unique id per save, is exact but needs another stored field. A wrong comparison here only shows a banner; it never loses text.
- **Versions are read once per page.** The runner up, following new props, would pair new counters with old text after a refresh, which is the original fault again.
