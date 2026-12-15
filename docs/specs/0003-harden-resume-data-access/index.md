# 0003. Harden resume data access and server actions in place

**Date**: 2026-12-15
**Status**: Accepted

## Summary

Every resume query is already tied to its owner, so nobody can read or change another person's resume. A review still found nine gaps. The biggest: the public share page sends hidden private fields (date of birth, marital status, a hidden photo) to anyone with the link, and a signed in call with no resume id can land on a random one of the user's resumes. This spec fixes them in the current code (server actions, Mongoose, Zod) with no new service. Users see no change, except that signed out drafts left untouched for 90 days are now deleted.

The decision history (context, the findings table, options considered and rationale) is in [rationale.md](rationale.md). Verify steps are in [verify.md](verify.md).

## Requirements

**User stories**:

- As someone sharing my resume, I want the public link to show only what my resume shows, so private details I hid stay private.
- As a user with several resumes, I want every change to land on the resume I am editing, never on another one.
- As the owner, I want malformed or hostile requests refused cleanly, and abandoned or deleted data actually removed.

**Acceptance criteria**:

- **AC-1**: On the public share page (`/r/[shareId]`), when `showDateOfBirth` is off, `dateOfBirth` is empty in everything sent to the browser (HTML and the React payload); the same for `maritalStatus` with `showMaritalStatus`, and `photo` is `null` when `showPhoto` is off. What the page displays does not change.
- **AC-2**: A signed in caller who omits `resumeId` from any action that writes to a resume (every save action, `setSharingAction`, `rotateShareLinkAction`, `uploadPhotoAction`, `removePhotoAction`, `recordDeletedEntryAction`, `restoreDeletedEntryAction`) gets the action's existing "not found" style error and nothing is written. Signed out callers on an anon draft keep the no id path: a `resumeId` they send is parsed and then ignored, and whether a save may create the draft depends only on the caller being anon, never on whether an id was sent. Reads keep today's fallback: with no id, `getActiveResume` (builder, print, export, the AI actions) returns the newest non archived resume, and a signed in `getRecentlyDeletedEntriesAction` with no id returns an empty list.
- **AC-3**: Every exported server action in every file of `src/app/actions/` (`resume.ts`, `photo.ts`, `ai.ts`, `auth.ts`, `locale.ts`, `resume-import.ts`) parses every argument with Zod before it reads the database or calls another service. A resume or tombstone id must be a 24 character hex string; booleans must be booleans; `expectedUpdatedAt` must be an ISO date string; a tombstone `section` must be one of the six known sections; a `redirectTo` must be a path starting with a single `/`; a login link token must be a bounded string. A failed parse returns the action's existing error result (for example "Check the form for errors." or "That resume could no longer be found."), never throws, and makes no database call.
- **AC-4**: Mongoose `sanitizeFilter` is on for every query. The 13 filters that use real operators are wrapped in `mongoose.trusted()`. A filter value such as `{ $ne: null }` matches only a literal equal value. Share link expiry, archived lists, token claims, GitHub linking and rate limit refunds all behave as before.
- **AC-5**: A malformed id at `/builder/[resumeId]`, `/print/resume` and `/print/cover-letter` shows the normal 404 page, and the three export routes return their existing 404 JSON, exactly as for a well formed id that is unknown or belongs to someone else.
- **AC-6**: An archived resume is read only until restored: every action except `restoreArchivedResumeAction` treats it as not found (saves, sharing, link rotation, photo upload and removal, rename, duplicate, archive again, tombstone record and restore, the export stamp). Archiving an already archived resume does not move its 30 day clock. A restore of a "recently deleted" entry checks the target resume first and leaves the entry in place when that resume is archived, not owned, or not named. Restoring an archived resume and listing archived resumes work as before.
- **AC-7**: Creating a new anon draft (a save or photo upload from an anon cookie that has no draft yet) is limited to 20 per IP address per hour (a new `anon-draft` bucket). One unit is spent per draft actually created: parallel first saves from one visitor spend one unit in total (a unit spent by a save that ended up updating a draft a sibling save had just created is refunded). The refused save or upload returns "Too many requests. Try again in a little while.", creates nothing, and for a photo stores no blob. Saves into an existing draft never count against the limit.
- **AC-8**: An anon draft not updated for 90 days is deleted by MongoDB. Resumes that belong to an account, including claimed drafts, are never deleted by this rule. Claiming a draft at sign in is one atomic write, so a draft deleted by the TTL at that moment is simply not claimed (no error). A tombstone is recorded only when the caller owns the resume it names (for an anon caller, an existing draft); otherwise nothing is stored. One resume keeps at most 100 tombstones (`MAX_DELETED_ENTRIES_PER_RESUME`); past that, the deletion still happens but is not recorded, so it cannot be undone.
- **AC-9**: The `Resume` model declares exactly one index on `archivedAt`, the 30 day TTL, and every resume index has an explicit name. Mongoose `autoIndex` is off in every environment (local development shares `jovra_preprod` with production, so a dev server building a TTL index would change production), so the app never builds or fails on indexes at startup. The e2e database gets the declared indexes from `syncIndexes` in `e2e/global-setup.ts`. A script reports the live indexes of the `resumes` collection and the largest entry count per section across all resumes, and only when run with `--apply` replaces a plain `archivedAt` index with the TTL one and builds the anon draft TTL from AC-8. It changes nothing without `--apply`.
- **AC-10**: Resume sections are capped: 20 links, 50 employment entries, 50 education entries, 100 skills, 30 languages, 20 custom sections with 50 items each, 30 section order keys, and every entry id at most 64 characters. A restore of a "recently deleted" entry obeys the same caps: into a full section it is refused and the entry stays listed. A save over a cap writes nothing and returns a message naming the limit ("This section can hold up to {max} entries."), in all four languages. The caps are confirmed against the script's largest live counts (AC-9) before this ships; if any live resume is over a cap, the cap is raised above it. Prose fields stay uncapped.
- **AC-11**: The export routes stamp "last exported" on the resume they actually exported (the `_id` of the resolved document, for signed in and anon callers alike), not on the raw query parameter.
- **AC-12**: A guard test imports every module in `src/app/actions/`, lists its exports, and fails when one is not covered by a table of hostile inputs (an operator object as an id, a non boolean as a flag, an oversized array, a non string token). Each covered action returns an error result or a refusal for those inputs without throwing an unhandled error.
- **AC-13**: The accepted risks below are recorded in this spec: a person signing in on a browser that holds someone else's anon draft takes that draft (on any page that reads the active resume, unchanged from today); the share page still sends everything the template renders, plus values it does not render other than the three in AC-1 (skill levels when hidden, sections left out of the order); a hidden photo stays in public blob storage at its unguessable address; a "recently deleted" entry for a custom section that no longer exists is stored and its restore does nothing.
- **AC-14**: The full unit and e2e suites pass, and `pnpm baseline:compare` shows no visual change and no regression against the section 1 baseline.

## Decision

**Chosen option**: Option 1: Fix in place at each boundary.

Each rule is fixed where it already lives: Zod at every action boundary, a stricter shared filter, `sanitizeFilter` on with trusted operator filters, three fields stripped on the share page, plus TTL indexes, one rate limit bucket, and a guard test that keeps every action parsed.

## Feature design

**Data model sketch** (no new collections or fields; index changes only):

| Collection             | Change                                                                                                                                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resumes`              | Remove `index: true` from `archivedAt`; keep the single TTL index `{ archivedAt: 1 }`, `expireAfterSeconds` 30 days, named `archived_ttl` (AC-9). Every other resume index gets an explicit name too                                    |
| all models             | `autoIndex: false` in every environment (set once in `src/lib/db.ts`; dev shares `jovra_preprod` with production); the script owns production index changes, and `e2e/global-setup.ts` runs `syncIndexes` on the e2e database           |
| `resumes`              | Add TTL index `{ updatedAt: 1 }`, `expireAfterSeconds` 90 days, `partialFilterExpression: { anonId: { $type: "string" } }`, named `anon_draft_ttl` (AC-8). Claiming sets `anonId` to `null`, which takes the document out of this index |
| `deletedresumeentries` | No change (24 hour TTL already)                                                                                                                                                                                                         |
| `ratelimits`           | New bucket name `anon-draft` only; no schema change                                                                                                                                                                                     |

`updatedAt` is maintained by Mongoose timestamps on every `findOneAndUpdate` and `save`, so any autosave renews a draft's 90 days.

**Zod additions** (`src/lib/validations/`):

| Schema                      | Shape                                                                                           | Used by                       |
| --------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------- |
| `objectIdSchema`            | `z.string().regex(/^[a-f0-9]{24}$/i)`, in a new `src/lib/validations/ids.ts`                    | every resume and tombstone id |
| `optionalResumeIdSchema`    | `objectIdSchema.optional()`                                                                     | actions with a trailing id    |
| `expectedUpdatedAtSchema`   | `z.iso.datetime().optional()`                                                                   | content autosave actions      |
| `entryIdSchema`             | `z.string().min(1).max(64)`, replacing `z.string()` for every entry `id` in `resume.ts` schemas | all section schemas           |
| `deletedEntrySectionSchema` | `z.enum([...six sections])`                                                                     | `recordDeletedEntryAction`    |
| caps                        | `.max(n)` on each array schema with the AC-10 numbers, exported as named constants              | section schemas               |

**Server action surface** (every action keeps its current signature and result type):

| Action (file)                                                                                            | Arguments parsed                                                                                                                                                                                                                                                                                                                                                                                                                 | Ownership filter after this spec                                                                                                                       | Refusal result                                                                                                                   |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| save actions (12) in `resume.ts`                                                                         | input schema, `resumeId`, `expectedUpdatedAt`                                                                                                                                                                                                                                                                                                                                                                                    | signed in: `{ _id, userId, archivedAt: null }`, id required; anon: `{ anonId }`                                                                        | "Check the form for errors." or "That resume could no longer be found."                                                          |
| `saveSkillsShowLevelAction`, `saveLanguagesShowLevelAction`                                              | `z.boolean()`, `resumeId`                                                                                                                                                                                                                                                                                                                                                                                                        | same                                                                                                                                                   | same                                                                                                                             |
| `setSharingAction`, `rotateShareLinkAction`                                                              | `z.boolean()` (sharing only), `resumeId`                                                                                                                                                                                                                                                                                                                                                                                         | same                                                                                                                                                   | existing "Couldn't update sharing." / "Couldn't create a new link."                                                              |
| `recordDeletedEntryAction`                                                                               | section enum, entry schema, `customSectionId` (`entryIdSchema`), `resumeId`                                                                                                                                                                                                                                                                                                                                                      | resume must exist under the same filter, and hold fewer than 100 tombstones, before the tombstone is written                                           | silently returns (fire and forget, unchanged)                                                                                    |
| `getRecentlyDeletedEntriesAction`                                                                        | `resumeId`                                                                                                                                                                                                                                                                                                                                                                                                                       | tombstones by `userId` + required `resumeId`, or by `anonId`                                                                                           | empty list                                                                                                                       |
| `restoreDeletedEntryAction`                                                                              | `objectIdSchema` id, `resumeId`                                                                                                                                                                                                                                                                                                                                                                                                  | resume checked under the filter above first; only then the tombstone is claimed with `findOneAndDelete` by caller                                      | "That item can no longer be restored." (tombstone kept)                                                                          |
| `duplicateResumeAction`, `renameResumeAction`, `archiveResumeAction`                                     | `objectIdSchema`, name schema                                                                                                                                                                                                                                                                                                                                                                                                    | `{ _id, userId, archivedAt: null }`                                                                                                                    | existing messages                                                                                                                |
| `auth.ts` (12 actions), `setLocaleAction`, `importResumeAction`, `uploadCvAction`, `rewriteBulletAction` | already Zod parsed inputs stay; add schemas for the unparsed ones: `completeLoginLinkAction(token)` (string, 1 to 256 chars), `githubSignInAction(redirectTo)` and `claimEmailAction(..., redirectTo)` (path starting with one `/`, else `/`), `linkGithubAccountAction` arguments, `setLocaleAction(locale)` (already checked by `isSupportedLocale`, wrapped in a schema), `FormData` actions check `formData` is a `FormData` | unchanged                                                                                                                                              | each action's existing error                                                                                                     |
| `restoreArchivedResumeAction`                                                                            | `objectIdSchema`                                                                                                                                                                                                                                                                                                                                                                                                                 | `{ _id, userId, archivedAt: { $ne: null } }` (trusted)                                                                                                 | "Couldn't restore that resume."                                                                                                  |
| `uploadPhotoAction`, `removePhotoAction` (`photo.ts`)                                                    | `resumeId` (file checks unchanged)                                                                                                                                                                                                                                                                                                                                                                                               | same as saves; `canAttachPhoto` refuses a signed in caller with no id, and for an anon caller with no draft runs the `anon-draft` limit before `put()` | "There's no resume to attach that photo to." / "Too many requests. Try again in a little while." / "Couldn't remove that photo." |
| `critiqueResumeAction`, `analyzeJobDescriptionAction`, `generateCoverLetterAction` (`ai.ts`)             | `resumeId` (other inputs already parsed)                                                                                                                                                                                                                                                                                                                                                                                         | read via `getActiveResume`                                                                                                                             | existing "no resume" error                                                                                                       |
| `finishOnboardingAction`, `createResumeAction`, `listArchivedResumesAction`                              | already parsed or no input                                                                                                                                                                                                                                                                                                                                                                                                       | unchanged                                                                                                                                              | unchanged                                                                                                                        |

**Routes and pages**:

| Path                                                          | Change                                                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `/builder/[resumeId]`, `/print/resume`, `/print/cover-letter` | `getActiveResume` returns `null` for an id that fails `objectIdSchema`, so pages hit `notFound()` (AC-5) |
| `/api/resumes/export`, `export-docx`, `export-cover-letter`   | same `null` → existing 404 JSON; `markResumeExported` takes `String(resume._id)` (AC-11)                 |
| `/r/[shareId]`                                                | `toSharedPersonalDetails()` in `service.ts` applied after `resolvePersonalDetails` (AC-1)                |

Reads with no id (`/builder` for anon, export, print and the AI actions with no `resumeId`) keep `getActiveResume`'s existing choice: the most recently updated, non archived resume. AC-2 covers writes only. `/develop` confirms first that the signed in builder always provides a `resumeId` through `resume-id-context.tsx`; if any signed in screen saves without one, that screen is fixed in the same slice.

**Anon draft limit, how it signals**: the service throws a `RateLimitedError` (new, in `src/lib/rate-limit.ts`); every action that can create an anon draft catches it and returns the existing "Too many requests. Try again in a little while." Result types do not change. Counting: when the caller is anon and `ResumeModel.exists({ anonId })` is false, consume one `anon-draft` unit before the upsert (refused: throw, write nothing); run the upsert with `includeResultMetadata`; if it updated an existing document (a sibling save won the race), refund the unit. `canAttachPhoto` runs the same check before the blob is stored. e2e sends a unique `x-forwarded-for` per test so specs do not share the bucket (the same IP resolver is used by every limit, so this also isolates the other buckets).

**Claim**: `claimAnonDraftIfPresent` becomes one `findOneAndUpdate({ anonId }, { $set: { userId, anonId: null } })`, so a draft the TTL removed a moment earlier is just not found.

**Value sourcing**:

| Action                    | Value produced / displayed                   | Source                                                                                                                                                                        |
| ------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| share page                | `dateOfBirth`, `maritalStatus`, `photo` sent | the stored value when `showDateOfBirth` / `showMaritalStatus` / `showPhoto` (after `resolvePersonalDetails`'s legacy `showPhoto` backfill) is true, else `""` / `""` / `null` |
| any write action          | which resume                                 | `resumeId` argument (signed in, required) or `anonId` cookie (anon)                                                                                                           |
| any write action          | archived or not                              | `archivedAt` column (`null` means live)                                                                                                                                       |
| anon save or photo upload | "is this a new draft"                        | `ResumeModel.exists({ anonId })` is false before the write; confirmed by the upsert's result metadata (`updatedExisting` false) after it, else the unit is refunded           |
| over cap save             | the limit in the message                     | the named cap constant for that section in `src/lib/validations/resume.ts`                                                                                                    |
| anon draft limit          | caller key                                   | `consumeRateLimitForIp("anon-draft")`, the existing IP resolver in `src/lib/rate-limit.ts` (its H-8 weakness is section 8's)                                                  |
| anon draft expiry         | last activity                                | `updatedAt` column (Mongoose timestamps)                                                                                                                                      |
| export stamp              | exported resume                              | `_id` of the document `getActiveResume` returned                                                                                                                              |
| tombstone record          | owning resume                                | the filter above returns a document                                                                                                                                           |
| refusal messages          | text                                         | the existing strings in each action; one new string, the over cap message (AC-10), in `messages/en.json` and the es, fr and ro catalogs                                       |
| share page photo          | the only photo shown                         | `personalDetails.photo` after stripping; no other field carries a photo URL                                                                                                   |

**Key invariants**:

- No untrusted value reaches a Mongoose filter without passing a Zod schema first, and no filter object carries an operator unless wrapped in `mongoose.trusted()`.
- A signed in write always names its resume; the filter always includes `userId` and `archivedAt: null` (except restore).
- An anon write never uses a `resumeId`; its filter is exactly `{ anonId }` with a non empty cookie value.
- The public share page never receives a hidden date of birth, marital status or photo.

**Security model**:

- Owner (signed in): reads and writes only resumes with their `userId`; archived ones only to list and restore.
- Anon visitor: reads and writes only the single draft matching their cookie; may create at most 20 drafts per IP per hour.
- Public (share link): reads the rendered resume of a shared, live, unexpired resume, minus the three hidden fields.
- Compliance: personal data (GDPR style). Retention now has an end date for anon drafts (90 days) and archived resumes (30 days, once AC-9's script has run). Security relevant refusals (rate limit) are logged by the existing `logSecurityEvent` path only if `anon-draft` is added to the security bucket set; it is not, because a refused anon draft is abuse prevention, not an account attack.

**Configuration required**: none (no new env vars).

**Critical test scenarios**:

- Happy path: a signed in user edits resume B while resume A is newer; every save lands on B; export with B's id stamps B. Verifies **AC-2**, **AC-11**
- Share privacy: a shared resume with date of birth, marital status and photo all hidden; fetch `/r/[shareId]` and assert none of the three values appear anywhere in the response body. Verifies **AC-1**
- Injection: call `saveTemplateAction("modern", { $ne: null })` and `restoreDeletedEntryAction({ $ne: null })`; both return an error result and change nothing. A unit test checks with `mongoose.sanitizeFilter` that `{ shareId: { $ne: null } }` becomes a literal match while a `mongoose.trusted()` value is left alone; the real MongoDB e2e suites prove the wrapped flows still work. Verifies **AC-3**, **AC-4**
- Restore safety: a "recently deleted" entry restored into an archived resume is refused and the entry is still listed afterward. Verifies **AC-6**
- Parallel first saves: three saves fired at once from a fresh anon cookie create one draft and spend one unit. Verifies **AC-7**
- Regression: share link expiry, magic link and reset token claims, pending GitHub link, rate limit refund and archived list still pass their existing tests with `sanitizeFilter` on. Verifies **AC-4**
- Archived: archive A, then save, share, rotate, upload a photo, rename and duplicate A by id; all refused; restore A, all work again. Verifies **AC-6**
- Bad id: `/builder/not-an-id` and `/api/resumes/export?resumeId=zzz` give the same 404 as another user's id. Verifies **AC-5**
- Anon abuse: 21 first saves from 21 fresh anon cookies on one IP within an hour; the 21st is refused and creates nothing; 100 saves into one existing draft are never refused. Verifies **AC-7**
- Retention: the TTL index exists with the partial filter; a claimed draft is not in it. Verifies **AC-8**, **AC-9**
- Caps: a save with 51 employment entries is refused. Verifies **AC-10**
- Guard: adding a new exported action without a table row fails the guard test. Verifies **AC-12**

## Build plan

Ordered as tracer bullet slices: each one runs end to end (schema, service, action, tests) and ships on its own.

1. **Share page privacy**: add `toSharedPersonalDetails()` to `src/lib/resume/service.ts`, use it in `src/app/r/[shareId]/page.tsx`, unit test plus an e2e check that the three hidden values are absent from the response body, satisfies **AC-1**
2. **Every resume write names its resume** (one slice, because changing the shared filter breaks any caller still sending no id): confirm the builder always passes `resumeId`; add `src/lib/validations/ids.ts`; make `resumeFilter` require an id for signed in callers, add `archivedAt: null`, and take anon ids as parsed then ignored with `upsert` set from "is anon"; parse arguments in every action of `resume.ts` and `photo.ts` (saves, sharing, rotation, tombstones with the ownership check before recording and the check before delete on restore, dashboard actions, photo upload and removal); `getActiveResume` returns `null` for a malformed id; export routes stamp the resolved `_id`; atomic claim. Tests for each, satisfies **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-8** (claim and tombstone parts), **AC-11**
3. **Remaining actions and caps**: parse the unparsed arguments in `ai.ts`, `auth.ts`, `locale.ts` and `resume-import.ts`; add the AC-10 caps, named constants, `entryIdSchema` and the over cap message in all four catalogs, satisfies **AC-3**, **AC-10**
4. **Guard test**: `src/app/actions/input-guard.test.ts` imports each actions module, lists its exports, runs the hostile input table, satisfies **AC-12**
5. **sanitizeFilter**: `mongoose.set("sanitizeFilter", true)` at the top level of `src/lib/db.ts`, before any model is compiled (not inside `connectToDatabase`); wrap the 13 operator filters (`src/lib/resume/service.ts` 2, including the inner object of the `$or` in `getSharedResume`; `src/lib/auth/service.ts` 7; `src/lib/auth/github.ts` 3; `src/lib/rate-limit.ts` 1) in `mongoose.trusted()`; the `mongoose.sanitizeFilter` unit test; run the full auth and share e2e suites, satisfies **AC-4**
6. **Anon limits and retention**: `anon-draft` bucket (20 per hour) and `RateLimitedError` in `src/lib/rate-limit.ts`; new draft counting with refund in `saveResumeSection` and `setPhoto`, and the pre upload check in `canAttachPhoto`; unique `x-forwarded-for` per e2e test; `anon_draft_ttl`, `archived_ttl` and explicit names in `src/models/Resume.ts`; `autoIndex` off in every environment, indexes built by e2e global setup; `scripts/db/resume-indexes.ts` run with `tsx` like the `scripts/baseline` entries, reading `MONGODB_URI` through `src/lib/env.ts` and importing nothing marked `server-only` (dry run by default, reports indexes and the largest entry count per section, `--apply` to change), satisfies **AC-7**, **AC-8**, **AC-9**
7. **Close out**: the owner runs the index script on production without `--apply` and confirms the AC-10 caps against its counts (raise any cap a live resume exceeds); record the AC-13 accepted risks as final; run the full unit and e2e suites and `pnpm baseline:compare`; then the owner runs the script with `--apply`, satisfies **AC-9**, **AC-10**, **AC-13**, **AC-14**

## Consequences

**Positive**:

- Hidden private fields stop leaking through public share links.
- Every write lands on the resume the user is editing, and deleted resumes cannot be quietly edited or re-shared.
- Query injection has two independent defenses, and malformed requests get clean errors instead of 500s.
- Abandoned anon drafts and archived resumes are actually removed, which bounds stored personal data.

**Negative / tradeoffs**:

- Anon drafts untouched for 90 days are deleted while their cookie (180 days) still works; a visitor returning after three months finds an empty builder. Owner approved.
- When the anon TTL index is first built, every existing anon draft older than 90 days is deleted within about a minute. This is a one time bulk deletion on production.
- Visitors behind one shared IP (a school, an office) can start at most 20 new signed out drafts per hour together.
- Every future operator query must be wrapped in `mongoose.trusted()`, or it silently matches nothing. Tests catch it, but it is a new habit to learn.
- The guard test must be updated for every new server action.
- An extra `exists` read on an anon save that has no draft yet (only the first save per draft).
- With `autoIndex` off in production, any future index change needs the script (or a new one) run by hand; the app will not build it on deploy.
- One new user facing message (the over cap one), translated into four languages.

**Neutral**:

- No new collection, field, env var or service. Index changes only, applied by a script the owner runs.
- 13 queries in auth and rate limit code change form (wrapped), not meaning.

**Accepted risks** (AC-13):

- One browser is treated as one person: whoever signs in on a browser holding an anon draft takes that draft, on any page that reads the active resume (unchanged from today). This is what lets "start signed out, sign up later" keep your work; the data moves only to someone at that keyboard.
- An anon export also renews the draft's 90 days, since it writes the export stamp.
- A "recently deleted" entry for a custom section that was removed since is stored, and restoring it does nothing.
- The share page still receives everything the template renders, plus a few values it does not render (skill and language levels when their bars are hidden, sections left out of the order). The owner chose to strip only the three private fields.
- A hidden photo stays in public blob storage. Its address is random and no longer sent to share page visitors, but anyone who saved it earlier can still open it.

## Migration plan

**Strategy**: feature by feature deploy, then a one time index script.
**Phases**:

1. Before slice 3 merges, the owner runs `scripts/db/resume-indexes.ts` against production without `--apply` (it lands in slice 6 but can be pulled forward as a small first PR if needed) to get the largest entry counts for the AC-10 caps.
2. Deploy slices 1 to 5. Pure code; each reverts with one commit.
3. Deploy slice 6. `autoIndex` is off in production, so startup touches no index and cannot hit the `archivedAt` conflict. The anon draft limit is live; the TTL indexes are not yet.
4. Owner runs the script without `--apply`, reads the report, then with `--apply`. MongoDB starts deleting anon drafts older than 90 days and archived resumes older than 30 days within about a minute.

**Rollback**: revert the code commit. To stop anon expiry, drop `anon_draft_ttl` (documents already deleted are gone; this is the irreversible part).
**Risks**: a missed `trusted()` on an operator filter breaks a flow (mitigated by the full auth and share suites in slice 5); the first TTL pass deletes old anon drafts in bulk (expected and approved).

## Follow-up

- [ ] Section 8 (HTTP surface): the `anon-draft` limit keys on `callerIp`, which still trusts the leftmost `x-forwarded-for` (H-8). Fixing H-8 strengthens this limit too.
- [ ] Open, not fixed here: two concurrent first saves from one anon cookie can create two drafts, since `anonId` has no unique index. Worth a unique partial index once the script shows no live duplicates; decide in section 9 or 11.
- [x] Section 5 (uploads, import): `createResumeFromImport` writes AI output without the AC-10 caps; apply the same caps there. Done in spec 0005, AC-7 (`clampImportedResume`, #207).
- [ ] Section 11 (quality): consider Option 2's single `resumeAction` wrapper once these rules are pinned by tests.
- [ ] Accepted, not fixed: the 100 tombstone limit is per resume, not per account, so an account with many resumes can keep 100 in each. Tombstones expire after 24 hours, so the total stays bounded by resumes per account; revisit if a per account resume limit is added (section 9 or 11).
- [x] Fixed after review 3: `redirectPathSchema` now refuses whitespace and control characters anywhere (a tab or newline after the slash could read as `//evil.example`).
- [x] Fixed after review 4: `e2e/restore-caps.spec.ts` drives a restore into a full section against the real app and database (refused and kept, then restored once there is room).
- [x] Fixed after review 2: `src/lib/db.trusted-guard.test.ts` scans every file in `src/` and fails on a query operator not wrapped in `mongoose.trusted()` (index definitions and the native driver code of the index script are exempt by name).
- [x] Nits from reviews 3 and 4: long comment lines rewrapped, the login link token check reduced to one `!token` test. Kept as is: `mongoose` imported only for `trusted()` in `github.ts`, `service.ts` and `rate-limit.ts` (that is how `trusted()` is reached).
- [ ] After slice 7, update `src/lib/auth/AGENTS.md` or a new `src/lib/resume/AGENTS.md` with the `trusted()` rule and the "signed in writes name their resume" rule (`/sync` owns that).
