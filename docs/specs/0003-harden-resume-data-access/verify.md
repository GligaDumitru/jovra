# Verify: Security: resume data access and server actions · spec 0003 · updated 2026-12-15

_Steps derived from spec 0003 acceptance criteria, for slices 1 to 5 (built so far). `/check verify` runs these; `/test` locks the durable ones. Slices 6 and 7 (anon draft limit, TTL indexes, index script, close out) add their steps when they land._

## UI / manual

- [ ] Share a resume with date of birth, marital status and photo filled in but all three hidden. Open `/r/<shareId>` signed out and view the raw response (HTML and the React payload). → none of the three values appear anywhere; the page looks the same as before → AC-1
- [ ] Same resume, turn all three on. Reload the share page. → all three show → AC-1
- [ ] Signed in with two resumes, A newer than B. Open B in the builder and edit every section, the template, the accent color, sharing, the link rotation and the photo. → every change lands on B; A is unchanged → AC-2
- [ ] Signed out, build a draft in `/builder`, then sign up. → the draft becomes your resume, nothing lost → AC-2, AC-8 (claim)
- [ ] Archive resume A from the dashboard, then (through its old builder tab) save, share, rotate the link, upload a photo, rename and duplicate it. → each is refused, nothing changes → AC-6
- [ ] Restore A from the archived list. → all of the above work again; the archived list still lists and restores as before → AC-6, AC-4
- [ ] Delete an entry in resume B, archive B in another tab, then press Restore on the "recently deleted" entry. → "That item can no longer be restored."; after restoring B, the entry is still in Recently deleted and restores fine → AC-6
- [ ] Open `/builder/not-an-id`, `/print/resume?resumeId=zzz` and `/print/cover-letter?resumeId=zzz`. → the normal 404 page, the same as for another user's id → AC-5
- [ ] Export resume B (PDF, DOCX, cover letter) while A is newer. → the dashboard shows "last exported" on B, not A → AC-11
- [ ] Add a 51st employment entry (or a 101st skill) in the builder. → the save is refused and nothing past the cap is stored (the toast says "COULDN'T SAVE"; the action returns "This section can hold up to 50 entries.") → AC-10
- [ ] Switch the locale to es, fr and ro and repeat the over cap save from a script or devtools. → the action's message is translated → AC-10
- [ ] Onboarding: finish the wizard with a new email. → you land signed in on `/builder/new/finish` and your resume is created → AC-3 (redirect path)
- [ ] With sharing on and an expiry in the past, open the share link. → 404. With no expiry, or a future one → the page shows → AC-4
- [ ] Request a magic link, a password reset and a verification email, and use each link once. → each works once; the second use is refused → AC-4
- [ ] Sign in with GitHub on an email that has a verified password account, then link it with the right password. → linked and signed in → AC-4
- [ ] Use a sign in that refunds its rate limit attempt (a correct password after one wrong one). → the next attempts are not blocked early → AC-4

## Commands

- [ ] Call `saveTemplateAction("modern", { $ne: null })` and `restoreDeletedEntryAction({ $ne: null })` (devtools or a script posting to the action). → an error result, nothing written → AC-3
- [ ] Call `critiqueResumeAction({ $ne: null })`. → "Nothing to critique yet…", and no AI rate limit unit spent → AC-3
- [ ] Call `githubSignInAction("//evil.example")` and `claimEmailAction(<valid>, "/\\evil.example")`. → you land on `/` after sign in → AC-3
- [ ] Call `completeLoginLinkAction` with a 300 character token, and with `{ $ne: null }`. → "That link is invalid or has expired.", no attempt counted → AC-3
- [ ] Call `setLocaleAction({ $ne: null })` and `importResumeAction("not form data")`. → nothing happens / "No file received.", no throw → AC-3
- [ ] Save a skill with a 65 character id. → "Check the form for errors." → AC-10
- [ ] `curl -s "<host>/api/resumes/export?resumeId=zzz"` with a session cookie. → the existing 404 JSON → AC-5
- [ ] `pnpm vitest run src/app/actions/input-guard.test.ts` → passes. Add a new exported action to `src/app/actions/` with no row → it fails and names the action → AC-12
- [ ] `pnpm vitest run src/lib/db.test.ts src/lib/db.sanitize.test.ts` → passes: the option is on at module load, an untrusted `{ $ne: null }` becomes `{ $eq: { $ne: null } }`, a trusted one is left alone → AC-4
- [ ] `grep -rnE '\$(ne|gt|gte|lt|lte|in|nin|exists|type|regex)' src --include='*.ts' | grep -v test` → every hit outside comments sits inside `mongoose.trusted(...)` → AC-4
- [ ] `pnpm test` and `pnpm test:e2e` → all pass (the auth, sharing, dashboard, email links, GitHub sign in, rate limit and single use token specs prove the wrapped filters still match) → AC-4, AC-14

## Value sourcing

- [ ] Share page fields: with `showPhoto` unset on a legacy resume that has a photo (the backfill turns it on), the photo shows; set `showPhoto` false and it is `null` in the payload → AC-1
- [ ] Which resume a write hits: signed in, send no `resumeId` → refused, nothing written; anon, send another user's `resumeId` → it is ignored and the write lands on your own draft → AC-2
- [ ] Archived or not: flip `archivedAt` on in the database for a resume, then save to it → refused; set it back to `null` → the save works → AC-6
- [ ] Over cap message: the number in the message equals the cap constant for that section (`SECTION_CAPS` in `src/lib/validations/resume.ts`), for at least links (20), skills (100) and custom section items (50) → AC-10
- [ ] Export stamp: export with no `resumeId` → the stamp lands on the resume that was actually exported (the newest non archived), not on a missing id → AC-11
- [ ] Tombstone owner: as an anon visitor with no draft yet, delete nothing but call `recordDeletedEntryAction` → nothing is stored → AC-8
- [ ] Refusal messages: each refused action returns its existing English string; only the over cap message is translated → AC-3, AC-10

## Acceptance criteria coverage

- AC-1: share page steps 1 and 2, value sourcing 1
- AC-2: builder two resume step, anon claim step, value sourcing 2
- AC-3: the command steps, onboarding step, refusal messages
- AC-4: share expiry, archived list, tokens, GitHub linking, rate limit refund, the sanitize tests and grep, full e2e
- AC-5: bad id pages and the export curl
- AC-6: archived steps, restore into archived, value sourcing 3
- AC-7: not built yet (slice 6)
- AC-8: claim step and tombstone owner (the TTL half lands in slice 6)
- AC-9: not built yet (slice 6)
- AC-10: over cap steps, entry id step, value sourcing 4 (live counts confirmed in slice 7)
- AC-11: export stamp steps
- AC-12: guard test step
- AC-13: recorded at close out (slice 7)
- AC-14: full suites now; `pnpm baseline:compare` at close out (slice 7)
