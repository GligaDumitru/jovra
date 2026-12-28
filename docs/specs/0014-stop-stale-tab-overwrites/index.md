# 0014. Stop a stale tab from overwriting newer edits

**Date**: 2026-12-28
**Status**: In Progress

## Summary

When a resume is open in two tabs, the older tab can silently replace what was written in the newer one. This spec gives each written section a counter (a version number that goes up on every save). The server refuses a save that started from an old version, and the person chooses in that section: load the newer text, or keep theirs. Nothing is overwritten without a choice, and edits to different sections never clash.

## Requirements

**User stories**:

- As someone with my CV open in two tabs, I want an old tab to never erase what I wrote in the other one.
- As someone who meets a conflict, I want to choose which version stays, in my own language, without losing what I am typing elsewhere.

**Checked sections** (the eight this spec covers): `personalDetails`, `links`, `employment`, `education`, `skills`, `languages`, `customSections` (one check for the whole list), `coverLetter`.

**Acceptance criteria**:

- **AC-1** (refuse): a save of a checked section that started from an older version than the stored one changes nothing in the database. The check and the write are one atomic operation, so of two saves that start from the same version exactly one lands. This holds for signed in users and anonymous drafts.
- **AC-2** (section scope): a change to one section never causes a conflict in another. The photo, sharing, name, resume template, accent color, show level switches, section order, text settings, layout settings and document language are not checked: the last change wins, and none of them moves a counter. The "show photo" switch and the cover letter's own template are part of their checked section, so they do count.
- **AC-3** (banner): a refused save shows a banner on that section with two buttons, load newer and keep mine. It stays until answered, shows even when the section is collapsed, and does not block typing. Two sections in conflict show two banners. One announcement area that is always on the page tells screen readers, without taking focus, also from Customize and the mobile Preview, where the banner itself is out of view. Each conflicted section has its own toast, which names it, says it was not saved, and is not replaced by another section's "saved".
- **AC-4** (load newer): replaces only that section, in the form and the live preview, with the stored content (for personal details that includes the stored photo). Unsaved typing in other sections stays. Loading saves nothing, neither the section nor the section order, and the next edit in that section saves normally. One exception: when a "keep mine" was sent and its response was lost, that save may be what is stored now, so load newer first saves the newer content over it. Until that save is confirmed the banner stays with both buttons disabled, and the form keeps the person's own text. Then the newer content loads and the banner closes. If the save fails, the usual failure toast shows, the banner stays and either button can be pressed again. If someone else saved in between, the banner stays with their version behind it. An entry removal still in its undo window is cancelled and leaves nothing under recently deleted.
- **AC-5** (keep mine): saves what the section holds now over the version the banner was about. If the section changed again since, that save is refused too, and the banner stays with the newer version behind it. If the save fails for another reason (invalid, too long, rate limited, offline), the banner stays and the usual failure toast shows. Both buttons are disabled while it runs.
- **AC-6** (one tab never conflicts with itself): saves of one section run one at a time, and the latest value is sent when the previous save ends. After a lost response, with or without more typing since, the tab recognizes its own save in the refusal and carries on without a banner. A refusal whose content equals what the tab holds counts as saved. While a conflict is open, autosave for that section pauses and the other sections keep saving.
- **AC-7** (nothing dropped by autosave): (a) switching to Customize, collapsing the section, or leaving through a link right after typing still saves that edit; (b) putting a section back to the text it loaded with, after a different text was saved, saves it; (c) a save that throws (no network) shows the failed toast, and the next edit tries again; (d) opening the page, or opening a section again, saves nothing.
- **AC-8** (leaving): while a conflict is open, closing or reloading the tab shows the browser's own warning, and leaving the page from a control inside the app (a link to another path, create resume, sign out) opens a dialog to stay or leave. Clicks that open a new tab, downloads, hash links and `?tab=` links do not count as leaving. With no open conflict there is no warning.
- **AC-9** (export and restore): PDF and DOCX export (and the cover letter PDF) first send any waiting save on the page, wait for the saves in flight, and try a save that failed earlier once more. If a conflict is then open, the export does not start and a toast names the section to settle first. If a save still fails, the export does not start and a toast says to save the changes first. This covers every autosave on the page, checked or not: the eight checked sections, the resume name, section order, text settings, layout settings, document language, resume template, accent color and both show level switches. The photo and sharing save on their own and are not part of it. Restoring a recently deleted entry does the same before it reloads the page.
- **AC-10** (language): every new text comes from the `en`, `es`, `fr` and `ro` catalogs.
- **AC-11** (proof): an e2e with two tabs on one resume proves AC-1, AC-3, AC-4 and AC-5, for a section inside the builder and for the cover letter.

## Decision

**Chosen option**: Option 1: a counter per section, refuse, then ask.

Each checked section gets a counter on the `Resume` document. A save lands only when the counter still matches, and otherwise returns the stored section so the person can choose.

This replaces the advisory rule in spec 0009, AC-5 (a stale save still lands and only warns) for checked sections. The rest of that criterion holds: an accepted save is still one database round trip and still sets `updatedAt`.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

| Entity            | Field                | Type                         | Rule                                                            |
| ----------------- | -------------------- | ---------------------------- | --------------------------------------------------------------- |
| `Resume`          | `sectionVersions`    | object, optional, no default | holds up to eight counters, keyed by checked section            |
| `sectionVersions` | each checked section | whole number, optional       | missing reads as 0; goes up by 1 on every write to that section |

No new collection, no index, no backfill. A new, imported or duplicated resume starts without the object (`duplicateResume` must not copy it).

**State transitions** (one checked section in one tab):

- `idle` → `waiting` (edit, 800 ms delay as today; no delay for a single click setting) → `saving` → `idle`
- `saving` → `conflict` (refused) → `idle` (load newer, or the refusal turns out to be the tab's own save) or `saving` (keep mine)
- `conflict` → `saving` (load newer after a "keep mine" whose response was lost) → `idle` (confirmed) or `conflict` (failed, or refused again)
- `saving` → `failed` → `waiting` (next edit) or `saving` (an export or a restore tries once more) or `idle` (the value is back to the stored one)
- An edit during `saving` is kept and sent next. An edit during `conflict` is kept, not sent.

**API surface**:

| Surface                                                       | Kind                                | Key inputs                                                                                    | Key outputs                                                                                            | Auth                                                    | Key errors                                                                                                                              |
| ------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The eight checked save actions in `src/app/actions/resume.ts` | Server Action, through `saveParsed` | value, `resumeId?`, `expectedVersion` (whole number, 0 or more, required)                     | `{ version }`, or `{ error, conflict: { version, value } }`                                            | `resolveIdentity()`, owner or own anon draft, unchanged | a missing or invalid version: `error` asking for a reload, nothing written; invalid input, too long, not found, rate limited: unchanged |
| The other save actions                                        | Server Action, through `saveParsed` | value, `resumeId?`                                                                            | `{}` or `{ error }`                                                                                    | unchanged                                               | unchanged                                                                                                                               |
| `saveResumeSection`                                           | service                             | update, `resumeId`, `documentLanguage`, and for a checked save `{ section, expectedVersion }` | `saved` with the new version, `conflict` with the stored version and content, or `null` when not found | unchanged                                               | throws `RateLimitedError` as today                                                                                                      |
| `restoreDeletedEntry`                                         | service                             | unchanged                                                                                     | unchanged                                                                                              | unchanged                                               | also adds 1 to the section it pushes into                                                                                               |
| Builder and cover letter pages (four routes)                  | page                                | unchanged                                                                                     | pass `initialSectionVersions` in place of `initialUpdatedAt`                                           | unchanged                                               | unchanged                                                                                                                               |

`expectedVersion` takes the place of `expectedUpdatedAt` in the argument list, so a tab opened before the deploy sends a date there and is refused. Until slice 3, checked saves also return `updatedAt`, so sections not yet moved do not show a false warning. Slice 3 removes `expectedUpdatedAt`, `expectedUpdatedAtSchema`, the `ResumeUpdatedAt` context and the "UPDATED ELSEWHERE" toast.

**The write**:

1. Update with the owner filter plus the version condition, `$set` the section and `updatedAt`, and `$inc` its counter by 1. For version 0 the condition also matches a missing counter. Wrap the operator in `mongoose.trusted`, as the other filters do.
2. A match means saved. The new version is `expectedVersion + 1`.
3. No match: read the row with the owner filter alone. No row for a signed in caller returns `null`, as today.
4. Otherwise return `conflict` with the stored version and content. That content goes through the same cleaning and fallbacks the page loaders use: `sanitizeStoredResume`, `resolveLinks`, `resolvePersonalDetails`.

`sectionVersions` is declared in `src/models/Resume.ts`, or Mongoose strict mode drops the `$inc`.

An anonymous caller with no draft yet first gets an empty one through `upsertAnonDraft` (same rate limit, language and name), then takes the same steps with version 0. A draft that expired while its tab was open is created again the same way, so that save is never refused.

**The client**:

- **Where saves run.** All eight autosaves run in the two shell bodies, which already hold every section's value and stay mounted when a form does not. The calls inside the forms (`useEntryList`, `personal-details-form.tsx`) go away. There is no separate store.
- **`useAutosave`** gains the version, one save in flight, the last saved value, the value sent but not confirmed, and the open conflict. It returns the conflict with `loadNewer` and `keepMine`. The saver behind it (`autosaver.ts`) also has `flush`, which sends a waiting value and resolves when nothing is in flight, and `settle`, which also tries a failed save once more and says whether a conflict or a failure is left. An export or a restore reaches `settle` through `page-saves.ts`. When the page is hidden or unmounted it flushes instead of cancelling its timer. Settings use the same hook without a version. That includes the resume template, the accent color and both show level switches: the builder shell saves them, and the picker and the forms only report the new value.
- **Versions are read once**, when the shell mounts. A later `router.refresh()` (the app language switch) brings new props beside old form text, so the hook must ignore them.
- **Comparing values.** "Same as saved", "same as sent" and "same as stored" compare both sides after the section's Zod schema and `cleanHtml`, without the photo. The first saved value is the one the page loaded with. A value that does not parse counts as different, which at worst shows a banner. A save that throws clears "last saved", so any next value is sent.
- **Its own save.** On a refusal, if `conflict.value` equals the value sent but not confirmed, or the current one, the hook takes `conflict.version` and sends the current value if it differs. No banner shows.
- **Load newer** sets the shell state, the version and the last saved value, and raises a number used in that form's `key`, so React Hook Form and the editor start again from the new values. For custom sections every editor remounts. If a "keep mine" is still not confirmed, it first sends `conflict.value` over `conflict.version`, with the conflict still open and `resolving` set, and touches the form only when that is confirmed. When the lost save did land, the refusal is recognized as the tab's own and the newer content goes out again over the version it returned. A refusal clears the values sent before it, because none of them can still land. The show level switches keep their current value.
- **Section order** saves only after the person moves, adds or removes a section, never because `deriveSectionOrder` changed after load newer.
- **Undo timers** in `use-undoable-remove.ts` are cleared when the form unmounts.
- **Banner place.** At the top of the section block, outside the part that collapses. For custom sections: above the first one, or above the add button when the tab has none. For the cover letter: above the editor.
- **Leaving.** A small client module, `src/lib/leave-guard.ts`, exposes `confirmLeave(proceed)`. It runs `proceed` at once unless a shell has registered an open conflict, in which case it opens the dialog first. Create resume and sign out call it. While a conflict is open the shell also adds `beforeunload` and one click listener in the capture phase for links, which then uses `router.push`. After "leave", the conflict is still there if the person comes back to the same page, and no warning shows in between.

**Value sourcing**:

| Action                   | Value produced / displayed                              | Source                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page load                | starting version of each section                        | `Resume.sectionVersions`, missing reads as 0                                                                                                                         |
| Checked save             | `expectedVersion`                                       | the hook: page load, last accepted save, or a refusal it resolved                                                                                                    |
| Keep mine                | `expectedVersion`                                       | `conflict.version` from the refusal the banner shows                                                                                                                 |
| Keep mine                | content sent                                            | the section's current value in the shell state                                                                                                                       |
| Load newer               | content shown                                           | `conflict.value` from the refusal                                                                                                                                    |
| Load newer               | content sent, only while a "keep mine" is not confirmed | `conflict.value` from the refusal the banner shows                                                                                                                   |
| Load newer               | `expectedVersion` for that save                         | `conflict.version`, then the version of a refusal recognized as the tab's own                                                                                        |
| Banner, toasts           | section name                                            | new keys under `Builder.conflict`, one per checked section (custom sections in the plural), since the cover letter page has no builder labels                        |
| Banner, toasts, dialog   | text                                                    | new keys under `Builder.conflict`, UI locale                                                                                                                         |
| Export and restore block | which section to name                                   | the first open conflict in page order: personal details, links, then the current section order, with custom sections counted at the first one                        |
| Export and restore block | "save your changes first" text                          | new keys under `Builder.conflict`, UI locale; it names no section, because a setting can be the one that failed, and says to check the connection or the last change |
| Conflict result          | `error` text                                            | `Builder.conflict`, UI locale, so a client that ignores `conflict` still shows a failure                                                                             |

**Key invariants**:

- Every write to a checked section on an existing resume adds 1 to its counter in the same operation. A guard test enforces it over `src/` and `scripts/`, in the style of `service.updated-at.guard.test.ts`. Two exemptions: the photo path (`personalDetails.photo` in `setPhoto`) and the stored HTML cleanup, whose result readers already see.
- An `expectedVersion` that is missing or not a whole number of 0 or more is refused, never treated as 0.
- `updatedAt` is still set by every write, because the share page cache is keyed by it.
- The counter never decides who may write. The owner filter does, and it is part of both the write and the read after a refusal.

**Security model**: unchanged ownership. The returned `conflict.value` is the caller's own resume, read with the same owner filter, and its HTML is cleaned like every other read. No section content is logged.

**Critical test scenarios**:

- Two saves from the same version sent together: one is saved, one gets `conflict`, and the stored content is the winner's, verifies **AC-1** (signed in and anonymous)
- Jobs saved in tab A, skills in tab B, a template change and a photo removal in A, then skills and personal details in B: no conflict, verifies **AC-2**
- Tab B saves jobs, then old tab A edits jobs: banner in A, the database keeps B, load newer shows B's text, and unsaved links typing in A stays, verifies **AC-3**, **AC-4**, **AC-11**
- As above with keep mine, and again with B saving once more before the click: the first replaces, the second asks again, verifies **AC-5**, **AC-11**
- Typing during a slow save sends the latest text next, with no conflict; a save whose response is lost, then more typing, saves without a banner, verifies **AC-6**
- Type, then switch to Customize or collapse within 800 ms; restore the loaded text; drop the network for one save; open the page and touch nothing, verifies **AC-7**
- Leave by reload, header link, mobile create button and sign out, with and without an open conflict; open a link in a new tab, verifies **AC-8**
- Export with an open conflict sends no export request; export right after typing in a stale tab shows the banner and no PDF, verifies **AC-9**
- Export or restore after a save that failed: it is sent once more, and if it fails again nothing starts and the toast shows, verifies **AC-9**
- Keep mine with a lost response, then load newer, when the lost save had landed, when it had not, and when someone else saved in between: the first two store the loaded content, the third asks again, verifies **AC-4**
- The same while still offline: the banner and the form text stay, leaving still asks, and both buttons work once the network is back, verifies **AC-4**, **AC-8**
- Pick a template, an accent color or a show level while offline, then export: nothing starts and the toast shows; back online, the export uses the new value, verifies **AC-9**
- Another user's `resumeId` with any version gets the not found error and no content, verifies **AC-1**
- Restoring a deleted job in one tab makes an old tab's job save a conflict, verifies **AC-1**
- Load newer on custom sections when the other tab added one: no order save is sent and the newer order stays, verifies **AC-4**
- Load newer within the undo window of a removed entry: nothing appears under recently deleted, verifies **AC-4**
- Switch the app language in an old tab, then edit: still refused, verifies **AC-1**
- A save with no version, a date or a negative number writes nothing, verifies **AC-1**

## Build plan

Tracer Bullet: slice 1 takes one section through every layer, then the rest follow. Build the slices in order on one feature branch and merge them to `main` together, because a merge to `main` deploys and slices 1 to 3 have conflicts without the leave and export guards.

1. [x] **Jobs, end to end**: `sectionVersions` on the model, the checked write in `saveResumeSection` for signed in and anonymous callers, `restoreDeletedEntry` for jobs, `saveEmploymentAction`, `initialSectionVersions` from the resume builder pages, the extended `useAutosave` called from the shell, the banner with both choices, the announcement area, catalog text, and the two tab e2e for jobs, satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-10**, **AC-11**
2. [x] **The other sections**: personal details, links, education, skills, languages, custom sections (with the section order rule) and the cover letter (its pages too), the matching restores, the counter guard test, and the cover letter e2e, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-11**
3. [x] **Autosave clean up**: the dropped edit cases, each with a test written to fail first, the settings and name saves on the new hook, and the removal of `expectedUpdatedAt`, its context and the old toast, satisfies **AC-2**, **AC-6**, **AC-7**
4. [x] **Leaving, exporting, restoring**: the leave guard with its dialog, and the flush and block before export and restore, satisfies **AC-8**, **AC-9**, **AC-10**
5. [x] **Close the last two gaps**: load newer keeps the banner open until its save is confirmed, the resume template, accent color and both show level switches save through `useAutosave` in the builder shell, and the "save your changes first" text in four languages. Each starts with a test that fails first, satisfies **AC-4**, **AC-9**, **AC-10**

## Migration plan

**Strategy**: no data migration. The field is optional and a missing counter reads as 0.
**Rollback**: revert the code. The old code ignores the field. While reverted, saves do not move the counters, so after shipping again a tab that stayed open through both deploys could miss one conflict. Reloading clears that.
**Risks**: a tab opened before the deploy cannot save until it is reloaded, and typing not yet saved there is lost. It gets a failure toast that says to reload.

## Consequences

**Positive**:

- An old tab can no longer erase newer writing, and the person always knows which version is kept.
- Custom sections and the cover letter, which today never get even the warning, are covered.
- An anonymous save into an existing draft goes from three database calls to one.

**Negative / tradeoffs**:

- `useAutosave` grows from a debounce into a hook with states, which is more code to understand and test.
- Editing two different custom sections in two tabs counts as a conflict.
- There is no merge. When both versions hold work worth keeping, the person has to copy text by hand before choosing.
- Every future write to a checked section must move its counter. The guard test is there for that.

**Neutral**:

- A refused save costs one extra read.
- Load newer after a lost "keep mine" writes to the database and moves the counter, so another tab can see one extra banner even though the text did not change.
- An edit the server keeps refusing (too long, for example) blocks export and restore until it is fixed.
- The resume template, accent color and show level switches now show the saving toast, like the other settings. A template, a preset color, a color reset and a switch are sent at once, so a quick reload keeps them. A custom color waits for the usual 800 ms delay, because dragging sends many.
- The browser's Back button inside the app does not trigger the leave dialog. Next.js has no supported way to block it.
- Deleting an entry in an old tab records it under recently deleted once its undo window ends, even if that save is then refused, so restoring it after load newer adds a second copy.
- Uploading a photo turns "show photo" on, which is a checked save of personal details, so it can cause a conflict there in another tab.

## Follow-up

- [ ] After it ships, `/sync` should update the root `AGENTS.md` (the save rules and the counter guard) and note in spec 0009 that AC-5 is replaced for checked sections.
- [ ] `anonId_1` is not a unique index, so two first saves sent together can create two anonymous drafts. This exists today and is outside this spec.
