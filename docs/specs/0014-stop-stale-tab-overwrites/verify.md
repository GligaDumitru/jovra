# Verify: stop a stale tab from overwriting newer edits · spec 0014 · updated 2026-12-28

_Steps derived from spec 0014 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Tab A is the old tab and tab B the newer one: open the same resume in both before you edit anything.

## UI / manual

### Refusing and choosing

- [x] Save a job in B, then edit a job in A → A shows the banner and a toast that names Experience, and a reload of B still shows B's text → AC-1, AC-3
- [x] Do the same signed out, on an anonymous draft → same result → AC-1
- [x] Repeat for personal details, links, education, skills, languages, custom sections and the cover letter → each banner, toast and message names its own section → AC-1, AC-3 (section name source)
- [x] Edit jobs in A and skills in B, change the template and remove the photo in A, then edit skills and personal details in B → no banner anywhere → AC-2
- [x] With a conflict open, collapse the section → the banner still shows; keep typing → nothing blocks you → AC-3
- [x] Open two conflicts at once → two banners and two toasts; save a third section → its "saved" toast replaces neither → AC-3
- [ ] With a screen reader on, cause a conflict and go to Customize, then to the mobile Preview → the message is read out and focus does not move → AC-3 (checked in Chromium without a screen reader: the polite status area gets the message once in both views, and focus stays put; still to do: hear it read out)
- [x] Type in links in A without a pause, then press "Load newer version" on jobs → B's jobs show in the form and the preview, and your links text stays → AC-4 (content source: the refusal)
- [x] Change the photo and a personal detail in B, then load newer in A → the new photo shows too → AC-4
- [x] Add a custom section in B, edit one in A, load newer in A, reload → B's section and order are kept → AC-4
- [x] Remove a job in A and load newer within 5 seconds → the job is not under recently deleted → AC-4
- [x] Press "Keep my version" after typing some more → the latest text is saved, not the text first refused → AC-5 (content source: the form)
- [x] Save in B once more before you press "Keep my version" in A → A asks again, and B's text is still stored → AC-5 (version source: the banner)
- [x] Go offline and press "Keep my version" → the failure toast shows and the banner stays → AC-5

### Saving

- [x] On a slow network, type without stopping in one tab for a minute → no banner → AC-6
- [x] Type, then at once switch to Customize, collapse the section, or follow a link; reload → the text is there → AC-7
- [x] Change a field, wait for "saved", put the first text back, reload → the first text is there → AC-7
- [x] Go offline for one save, go online, edit again → failure toast first, then "saved" → AC-7
- [x] Open the page, open and close every section, type nothing → no save request is sent → AC-7
- [x] Switch the app language in an old tab, then edit → still refused → AC-1 (version source: the first page load)
- [x] Open a resume last saved before this shipped and edit it → it saves normally → AC-1 (a missing counter reads as 0)

### Leaving, exporting, restoring

- [x] With a conflict open, reload, close the tab, follow a header link, sign out → each one asks first → AC-8 (the mobile create button is not on the builder pages, so only its unit test covers it)
- [x] With a conflict open, open a link in a new tab, use a `?tab=` link → neither asks → AC-8
- [x] With no conflict, do all of the above → nothing asks → AC-8
- [x] Export PDF, DOCX and the cover letter PDF right after typing in an old tab → the banner shows, no file downloads, the toast names the section → AC-9
- [x] Open conflicts in two sections and export → the toast names the one higher on the page; reorder them and try again → it names the other → AC-9 (page order source)
- [x] Restore a deleted entry with a conflict open → the page does not reload and the toast shows → AC-9

### Language

- [x] Repeat one conflict, one blocked export and one leave dialog in Spanish, French and Romanian → no English → AC-10

## Commands

- [x] `npx playwright test e2e/stale-tab.spec.ts --project=chromium` → 5 passed → AC-1, AC-3, AC-4, AC-5, AC-8, AC-9, AC-11
- [x] `npx vitest run src/lib/resume src/app/actions src/components/builder` → all pass, the counter guard included → AC-1 to AC-9
- [x] `npx vitest run src/lib/i18n` → catalog parity passes → AC-10

## Acceptance criteria coverage

- AC-1, AC-3, AC-4, AC-5: refusing and choosing, plus the e2e · AC-2: the mixed edits step · AC-6, AC-7: saving, plus the hook tests · AC-8, AC-9: leaving, exporting, restoring · AC-10: language, plus catalog parity · AC-11: the e2e command
