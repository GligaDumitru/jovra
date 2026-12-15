# Verify: Security: resume data access and server actions · spec 0003 · updated 2026-12-15

_Steps derived from spec 0003 acceptance criteria, for slices 1 to 7. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [x] Share a resume with date of birth, marital status and photo filled in but all three hidden. Open `/r/<shareId>` signed out and view the raw response (HTML and the React payload). → none of the three values appear anywhere; the page looks the same as before → AC-1
- [x] Same resume, turn all three on. Reload the share page. → all three show → AC-1
- [x] Signed in with two resumes, A newer than B. Open B in the builder and edit every section, the template, the accent color, sharing, the link rotation and the photo. → every change lands on B; A is unchanged → AC-2
- [x] Signed out, build a draft in `/builder`, then sign up. → the draft becomes your resume, nothing lost → AC-2, AC-8 (claim)
- [x] Archive resume A from the dashboard, then (through its old builder tab) save, share, rotate the link, upload a photo, rename and duplicate it. → each is refused, nothing changes → AC-6
- [x] Restore A from the archived list. → all of the above work again; the archived list still lists and restores as before → AC-6, AC-4
- [x] Delete an entry in resume B, archive B in another tab, then press Restore on the "recently deleted" entry. → "That item can no longer be restored."; after restoring B, the entry is still in Recently deleted and restores fine → AC-6
- [x] Open `/builder/not-an-id`, `/print/resume?resumeId=zzz` and `/print/cover-letter?resumeId=zzz`. → the normal 404 page, the same as for another user's id → AC-5
- [x] Export resume B (PDF, DOCX, cover letter) while A is newer. → the dashboard shows "last exported" on B, not A → AC-11
- [x] Add a 51st employment entry (or a 101st skill) in the builder. → the save is refused and nothing past the cap is stored (the toast says "COULDN'T SAVE"; the action returns "This section can hold up to 50 entries.") → AC-10
- [x] Switch the locale to es, fr and ro and repeat the over cap save from a script or devtools. → the action's message is translated → AC-10
- [x] Onboarding: finish the wizard with a new email. → you land signed in on `/builder/new/finish` and your resume is created → AC-3 (redirect path)
- [x] With sharing on and an expiry in the past, open the share link. → 404. With no expiry, or a future one → the page shows → AC-4
- [x] Request a magic link, a password reset and a verification email, and use each link once. → each works once; the second use is refused → AC-4
- [x] Sign in with GitHub on an email that has a verified password account, then link it with the right password. → linked and signed in → AC-4
- [x] Use a sign in that refunds its rate limit attempt (a correct password after one wrong one). → the next attempts are not blocked early → AC-4

## Commands

- [x] Call `saveTemplateAction("modern", { $ne: null })` and `restoreDeletedEntryAction({ $ne: null })` (devtools or a script posting to the action). → an error result, nothing written → AC-3
- [x] Call `critiqueResumeAction({ $ne: null })`. → "Nothing to critique yet…", and no AI rate limit unit spent → AC-3
- [x] Call `githubSignInAction("//evil.example")` and `claimEmailAction(<valid>, "/\\evil.example")`. → you land on `/` after sign in → AC-3
- [x] Call `completeLoginLinkAction` with a 300 character token, and with `{ $ne: null }`. → "That link is invalid or has expired.", no attempt counted → AC-3
- [x] Call `setLocaleAction({ $ne: null })` and `importResumeAction("not form data")`. → nothing happens / "No file received.", no throw → AC-3
- [x] Save a skill with a 65 character id. → "Check the form for errors." → AC-10
- [x] `curl -s "<host>/api/resumes/export?resumeId=zzz"` with a session cookie. → the existing 404 JSON → AC-5
- [x] `pnpm vitest run src/app/actions/input-guard.test.ts` → passes. Add a new exported action to `src/app/actions/` with no row → it fails and names the action → AC-12
- [x] `pnpm vitest run src/lib/db.test.ts src/lib/db.sanitize.test.ts` → passes: the option is on at module load, an untrusted `{ $ne: null }` becomes `{ $eq: { $ne: null } }`, a trusted one is left alone → AC-4
- [x] `grep -rnE '\$(ne|gt|gte|lt|lte|in|nin|exists|type|regex)' src --include='*.ts' | grep -v test` → every hit outside comments sits inside `mongoose.trusted(...)` → AC-4
- [x] `pnpm test` and `pnpm test:e2e` → all pass (the auth, sharing, dashboard, email links, GitHub sign in, rate limit and single use token specs prove the wrapped filters still match) → AC-4, AC-14

## Value sourcing

- [x] Share page fields: with `showPhoto` unset on a legacy resume that has a photo (the backfill turns it on), the photo shows; set `showPhoto` false and it is `null` in the payload → AC-1
- [x] Which resume a write hits: signed in, send no `resumeId` → refused, nothing written; anon, send another user's `resumeId` → it is ignored and the write lands on your own draft → AC-2
- [x] Archived or not: flip `archivedAt` on in the database for a resume, then save to it → refused; set it back to `null` → the save works → AC-6
- [x] Over cap message: the number in the message equals the cap constant for that section (`SECTION_CAPS` in `src/lib/validations/resume.ts`), for at least links (20), skills (100) and custom section items (50) → AC-10
- [x] Export stamp: export with no `resumeId` → the stamp lands on the resume that was actually exported (the newest non archived), not on a missing id → AC-11
- [x] Tombstone owner: as an anon visitor with no draft yet, delete nothing but call `recordDeletedEntryAction` → nothing is stored → AC-8
- [x] Refusal messages: each refused action returns its existing English string; only the over cap message is translated → AC-3, AC-10

## Slice 6: anon draft limit, TTL indexes, index script

- [x] Signed out, from one address, open `/builder` in 20 fresh private windows (or clear the `jovra_anon_draft` cookie each time) and type a name in each. → all 20 drafts save. A 21st fresh window → the save is refused with "Too many requests. Try again in a little while." and no 21st draft exists in `resumes` → AC-7
- [x] In one of those 20 drafts, keep editing (100 saves). → never refused → AC-7
- [x] Fresh cookie, three first saves fired at once (devtools, three calls to a save action). → one draft in `resumes`, and the `anon-draft:ip:<address>:<window>` counter in `ratelimits` went up by 1, not 3 → AC-7
- [x] With the bucket used up, upload a photo from a fresh cookie. → "Too many requests…", and no new object under `resume-photos/` in blob storage → AC-7
- [x] Signed in, save into your resumes as often as you like. → the `anon-draft` counter never moves → AC-7
- [x] `pnpm db:resume-indexes` against a copy of production. → lists the live indexes, the largest count per section beside each cap, how many anon drafts and archived resumes are already past their age, and what `--apply` would do; `getIndexes()` is unchanged afterwards → AC-9, AC-10
- [x] `pnpm db:resume-indexes --apply` on the same copy. → `archivedAt_1` dropped, `archived_ttl` (30 days) and `anon_draft_ttl` (90 days, partial on a string `anonId`) created; a second `--apply` says "nothing to change" → AC-9
- [x] About a minute after `--apply`: an anon draft with `updatedAt` older than 90 days is gone; a claimed draft (anonId `null`) or any account resume with an old `updatedAt` is still there; an archived resume older than 30 days is gone → AC-8
- [ ] Deploy to production, then list indexes on `resumes` before running the script. → nothing changed at startup (autoIndex is off everywhere, development included) → AC-9
- [x] `pnpm vitest run src/models/Resume.test.ts src/lib/resume/index-plan.test.ts src/lib/db.test.ts` → passes: exactly one `archivedAt` index, every index named, autoIndex off in every environment → AC-9

## Value sourcing (slice 6)

- [x] "Is this a new draft": with a draft behind the cookie, delete it in the database between two saves → the next save counts one unit (the `exists` read decides); with the draft present → no unit → AC-7
- [x] Caller key: two anon visitors on different `x-forwarded-for` addresses each get their own 20; two on one address share 20 → AC-7
- [x] Draft expiry: an anon draft's `updatedAt` is renewed by every save; set it 91 days back in the database → removed by the next TTL pass; 89 days back → kept → AC-8

## Slice 7: close out

- [x] `pnpm db:resume-indexes` on the live database (`jovra_preprod`, 89 resumes). → every section's largest count is under its cap (links 3/20, employment 12/50, education 3/50, skills 13/100, languages 1/30, custom sections 3/20, items 4/50, section order 7/30); no cap raised → AC-10
- [x] `pnpm db:resume-indexes --apply` on the same database. → `archivedAt_1` dropped, `archived_ttl` and `anon_draft_ttl` created → AC-9
- [x] Run `pnpm db:resume-indexes` once more. → indexes list `archived_ttl` and `anon_draft_ttl`, and "nothing to change" → AC-9
- [x] About a minute after `--apply`, count anon drafts older than 90 days and archived resumes older than 30 days. → both 0 (27 and 30 before) → AC-8
- [x] The spec's "Accepted risks" list holds the four risks AC-13 names → AC-13
- [x] `pnpm test` (1781 passed), `pnpm test:e2e` (131 passed) and `pnpm baseline:compare` (0 fail, 0 warn, 19 pass) on 2026-12-15 → AC-14

## Review 3 fixes (2026-12-15)

- [x] Restore into a full section: give a resume 50 employment entries, delete one (tombstone recorded), add a new one so the list is back at 50, then restore the deleted one → refused ("That item can no longer be restored."), the list stays at 50 and the entry is still under "Recently deleted" → AC-10
- [x] Same for a custom section with 50 items → refused, tombstone kept → AC-10
- [x] Undo limit: with 100 "recently deleted" entries on one resume, delete one more → the deletion happens, no 101st tombstone is stored → AC-8
- [x] `pnpm test:e2e` (any spec) runs global setup; then list the `jovra_e2e` indexes → `resumes` has `shareId_1` (unique), `anon_draft_ttl` (partial, 90 days) and `archived_ttl` (30 days); `deletedresumeentries` has its 24 hour TTL. Checked once on 2026-12-15 → AC-8, AC-9

_Checked 2026-12-15: the restore filters were run against a temporary resume on `jovra_e2e` with `sanitizeFilter` on (49 entries: restore matched 1; 50 entries: matched 0; custom section with 50 items: matched 0; counts stayed at 50). The undo limit is proven by the service unit tests at 99 and 100 tombstones._

## Acceptance criteria coverage

- AC-1: share page steps 1 and 2, value sourcing 1
- AC-2: builder two resume step, anon claim step, value sourcing 2
- AC-3: the command steps, onboarding step, refusal messages
- AC-4: share expiry, archived list, tokens, GitHub linking, rate limit refund, the sanitize tests and grep, full e2e
- AC-5: bad id pages and the export curl
- AC-6: archived steps, restore into archived, value sourcing 3
- AC-7: slice 6 steps 1 to 5, value sourcing (slice 6) 1 and 2
- AC-8: claim step, tombstone owner, slice 6 step 8, value sourcing (slice 6) 3, slice 7 step 4, review 3 steps 3 and 4
- AC-9: slice 6 steps 6, 7, 9 and 10, slice 7 steps 2 and 3, review 3 step 4
- AC-10: over cap steps, entry id step, value sourcing 4, slice 7 step 1, review 3 steps 1 and 2
- AC-11: export stamp steps
- AC-12: guard test step
- AC-13: slice 7 step 5
- AC-14: slice 7 step 6
