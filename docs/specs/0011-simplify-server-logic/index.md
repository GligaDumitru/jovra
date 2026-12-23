# 0011. Simplify the largest server modules

**Date**: 2026-12-23
**Status**: Accepted

## Summary

The four biggest server modules repeat the same few steps many times over: who is calling, which resume they may touch, how a save is checked and answered, how a one time token is claimed. This spec folds each repeat into one helper in the file that already owns it, so a rule lives in one place and the files get shorter. Behavior stays the same, with four small named exceptions (error text in the user's language, one wrong message, two safer log lines, a fuller index report). The work ships as five small pull requests, one per module, then a close out.

## Requirements

**User stories**:

- As the maintainer, I want each rule (anon or signed in caller, owned resume, save checks, token claim) written once, so a fix lands in one place and cannot drift between copies.
- As a person using Jovra in Spanish, French or Romanian, I want server error messages in my language, like the rest of the app.

**Acceptance criteria**:

- **AC-1** (no behavior change): every existing unit, component, guard and e2e test passes. A test may change only its mocks or imports (including the shared translation mock from AC-9), except the assertion edits this spec names (AC-4, AC-6, AC-8, AC-9). Coverage stays at or above the 90/85 gate. Exported names, argument lists and result shapes of every Server Action in `src/app/actions/resume.ts` and `src/app/actions/auth.ts` stay the same.
- **AC-2** (resume service, one file): `src/lib/resume/service.ts` stays one file. `readAnonId()` is the one cookie read and always reads it; `resolveIdentity()` returns `userId ? undefined : await readAnonId()` for the anon id. The six "skip the cookie when signed in" sites (today lines 61, 375, 455, 500, 572, 626) go through `resolveIdentity()`; the two that need the cookie while signed in (the loader at line 131 and `claimAnonDraftIfPresent` at line 189) call `readAnonId()` directly. No other line in the file reads `ANON_DRAFT_COOKIE`. "Find the caller's resume by filter" lookups share one helper. `setSharing` and `rotateShareLink` share their load and save steps. `service.updated-at.guard.test.ts`, `service.stored-html.test.ts` and `db.connect-guard.test.ts` pass unchanged.
- **AC-3** (one save path): every save action in `src/app/actions/resume.ts` goes through one private helper that parses the save target, parses the input with the action's schema, applies the section cap message, applies the `HTML_FIELD_MAX` check when the action has HTML fields, calls `saveSection`, and maps the result. Each exported action body is a short call naming its schema, its field mapping and its options. `input-guard.test.ts` passes unchanged.
- **AC-4** (toggle message): `saveSkillsShowLevelAction` and `saveLanguagesShowLevelAction` answer a non boolean input with the generic invalid input message ("Check the form for errors.") instead of "That resume could no longer be found." The matching test assertions change.
- **AC-5** (one token claim): the four token claims in `src/lib/auth/service.ts` (verify email, password reset, onboarding claim, login link) go through one private `claimTokenField(field, rawToken, extraSet)` helper (`field` is the prefix: `emailVerificationToken`, `passwordResetToken`, `onboardingClaimToken`, `loginLinkToken`; the name avoids the existing `claimToken` property `claimEmail` returns). It hashes the raw token, matches `<field>Hash` plus `<field>ExpiresAt: mongoose.trusted({ $gt: now })`, clears both fields and applies `extraSet` (for example `emailVerifiedAt`) in a single `findOneAndUpdate` with the default `new: false`, and returns the document as it was before the claim, or `null`. `resetPassword` relies on that pre claim document. Each caller keeps its own result mapping (`{ success: false }`, `{ error, code }`, the user), so no result shape changes. No claim reads then clears.
- **AC-6** (logs): the three email failure logs in `src/lib/auth/service.ts` (today lines 65, 128 and 255) log the error name only (`error instanceof Error ? error.name : "unknown"`), never the error object, the pattern `src/app/actions/auth.ts:136` already uses. The other two `console.error` calls (lines 199 and 394) already log no error object and stay as they are. A test proves an email address in the thrown error does not reach `console.error`.
- **AC-7** (validations): employment and education share one "end date not before start date" refine in `src/lib/validations/resume.ts`, with the same message and path (`endDate`).
- **AC-8** (index report): `pnpm db:resume-indexes` also reports the indexes of the `deletedresumeentries` and `ratelimits` collections. The model's TTL index gets an explicit name, `deleted_at_ttl` (`src/models/DeletedResumeEntry.ts`, today unnamed, so the planner cannot match it), and that name joins `MANAGED_INDEXES`; the model exports its `RETENTION_SECONDS`. `--apply` puts the index in place, first counting rows with `deletedAt < now - RETENTION_SECONDS` (the rows the first TTL pass deletes). Unnamed declared indexes (the three `index: true` fields, the `ratelimits` TTL) are reported under their default Mongo name (`<field>_1`) and never applied. A live auto named `deletedAt_1` index is reported as a drift note (drop it by hand, then apply). `ratelimits` stays report only, with no expired row count. `index-plan.test.ts` gains cases; old cases change only where the output gained the new collections.
- **AC-9** (translated errors): no `error` result in `src/app/actions/resume.ts` or `src/app/actions/auth.ts` is a string literal; each comes from `messages/*.json` through `getTranslations` (`Builder` for resume actions, `Auth` for auth actions). The English text stays word for word the same, so English users see no change. es, fr and ro entries are drafted by `/develop` in the tone of the existing catalogs. Auth service results keep their `error` string unchanged (`src/auth.ts:134` and `:161` and the actions branch on `"error" in result`); the three that lack a `code` gain one: `resetPassword` `invalid_reset_link`, `consumeOnboardingClaimToken` `invalid_claim`, `verifyLoginLinkToken` `invalid_login_link`. Actions show catalog text chosen by `code`, never the service `error` string. No service test assertion changes; new assertions cover the new codes. Translations load inside each error path (`await getTranslations(...)`), never at module load (so `NOT_FOUND` and `TOO_MANY_REQUESTS` stop being module constants), and never inside a `try` that wraps a `signIn` or `redirect` throw; non `AuthError` errors are still rethrown as today. Slice 5 opens with a key table in this spec's `verify.md` (key, namespace, English text), reusing existing keys (`tooManyRequests`, `invalidEmail`, `invalidTokenError`) where the English matches. The action tests get one shared translation mock that reads the real `messages/en.json` and fills `{placeholders}`, landed before any literal moves, so every English assertion stays as it is. A new test checks every key in `messages/en.json` exists in es, fr and ro.
- **AC-10** (guard): a new test parses both action files with the TypeScript parser and fails when the value of an `error` property is a string literal, a template literal, or a conditional with a string or template branch; calls (`await t(...)`, `await invalidInputError(...)`), identifiers and type annotations (`error?: string`) pass. It uses the `typescript` package already in devDependencies, so a new hardcoded message cannot come back.

## Decision

**Chosen option**: Option 1: fix in place, one module per pull request.

Fold each repeated step into one private helper inside the file that owns it (no new folders, no new modules except where a test needs one), then move the action error text into the message catalogs as its own slice.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model**: no field change. One index option change: the `DeletedResumeEntry` TTL index gets the name `deleted_at_ttl` (AC-8). The only database effect is `--apply` building that index where it is missing.

**Surface**: no new or renamed Server Action, route or export. Internal helpers only:

| Helper                  | File                            | Replaces                                                                                                                     |
| ----------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `readAnonId()`          | `src/lib/resume/service.ts`     | 7 inline `(await cookies()).get(ANON_DRAFT_COOKIE)?.value` reads plus the one inside `resolveIdentity` (8 in all)            |
| one owned resume lookup | `src/lib/resume/service.ts`     | repeated `resumeFilter` then `findOne(filter)` (with or without `.select("_id")`) in sharing, photo, tombstone paths         |
| shared share link step  | `src/lib/resume/service.ts`     | the duplicated load, new `shareId`, new expiry, `save({ validateModifiedOnly: true })` in `setSharing` and `rotateShareLink` |
| save helper             | `src/app/actions/resume.ts`     | the target parse, schema parse, cap message, HTML cap, `saveSection` and result mapping repeated in 16 save actions          |
| `claimTokenField`       | `src/lib/auth/service.ts`       | 4 hand written hash, match, clear claims                                                                                     |
| `endAfterStart` refine  | `src/lib/validations/resume.ts` | 2 copies of the date range refine                                                                                            |

**Value sourcing**:

| Action                                  | Value produced               | Source                                                                                                                                                                             |
| --------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| any action error (AC-9)                 | translated message           | `messages/<locale>.json`, key under `Builder` or `Auth`; locale from the `locale` cookie via `getTranslations` (existing)                                                          |
| auth action error from a service result | message                      | the service result's `code` (existing codes plus `invalid_reset_link`, `invalid_claim`, `invalid_login_link`), mapped in the action to an `Auth` key from the key table            |
| toggle invalid input (AC-4)             | "Check the form for errors." | the `Builder` key for "Check the form for errors." from the slice 5 key table (the slice 2 fix keeps the literal until slice 5 moves it)                                           |
| section cap error                       | message with `max`           | existing `Builder.sectionCapError`, `max` from the Zod issue                                                                                                                       |
| index report (AC-8)                     | index list per collection    | `listIndexes()` on the live collection, compared to the model's declared indexes by name (explicit, else default `<field>_1`); expired count from the exported `RETENTION_SECONDS` |
| email failure log (AC-6)                | error name                   | `error.name`, else `"unknown"`                                                                                                                                                     |

**Key invariants**:

- A claim matches and clears in the same write (auth AGENTS.md rule); `claimTokenField` keeps it.
- Every resume write still goes through `resumeFilter`; an archived resume stays read only.
- Every write still bumps `updatedAt` (spec 0009 guard); every query still awaits `connectToDatabase()` first (spec 0009 guard).
- Every loader returning resume HTML still goes through `sanitizeStoredResume` (spec 0004).
- Server Actions still parse every argument before touching anything (spec 0003, `input-guard.test.ts`).

**Rules for the code simplifier**: `/develop` runs the `code-simplifier` agent on the slice's file first, then checks every change by hand against these rules and reverts any that break one:

- no change to an exported name, argument list, result shape or thrown error type;
- no edit to a guard test, and no test assertion edit beyond those named in AC-1;
- keep a comment that names a spec, an AC, a race or a security reason; trim comments that only restate the code;
- no new dependency, no new file unless a helper needs its own unit tests and the owning file cannot export it.

**Security model**: unchanged. Same identity resolution, same ownership filters, same rate limits. AC-6 removes a way an email address could reach the logs.

**Critical test scenarios**:

- Full unit, component, guard and e2e suites green after every slice with no unplanned assertion edits, verifies **AC-1**.
- An anon caller and a signed in caller each save, share, rotate a link, attach a photo, delete and restore an entry, verifies **AC-2**.
- A save over a section cap, over `HTML_FIELD_MAX`, with a bad target, and a stale `expectedUpdatedAt` each give the same result as before, verifies **AC-3**.
- A toggle with `"yes"` returns the generic message, verifies **AC-4**.
- Two claims of one token in parallel: exactly one wins; an expired token is refused, verifies **AC-5**.
- A thrown error quoting an email address: the log line holds only the error name, verifies **AC-6**.
- End before start on employment and on education gives the same message on `endDate`, verifies **AC-7**.
- Report against a database missing the tombstone TTL index lists it as a change, and `ratelimits` never appears in the apply plan, verifies **AC-8**.
- With the `locale` cookie set to `fr`, a failed sign in and a failed resume save return French text; with `en`, the old English text word for word, verifies **AC-9**.
- Adding `return { error: "x" }` to either action file fails the guard, verifies **AC-10**.

## Build plan

Tracer Bullet: each slice is one pull request through one module, green on the full suite before the next starts. Each slice: simplifier pass, hand check, tests, PR.

1. **Resume service** (`src/lib/resume/service.ts`): `readAnonId`, all callers through `resolveIdentity` or `readAnonId`, one owned resume lookup, shared share link step; then let the simplifier pass trim the rest within the rules. Record line count before and after in the PR. Satisfies **AC-1**, **AC-2**.
2. **Resume actions** (`src/app/actions/resume.ts`): the save helper, all 16 save actions through it, the toggle message fix; keep the skills duplicate name catch. Satisfies **AC-1**, **AC-3**, **AC-4**.
3. **Auth service** (`src/lib/auth/service.ts`): `claimTokenField` with its own unit tests (parallel claim, expired, extra fields, returns the pre claim document), the three log lines plus their test. Satisfies **AC-1**, **AC-5**, **AC-6**.
4. **Validations and index script**: `endAfterStart` refine; name the tombstone TTL index `deleted_at_ttl` and export `RETENTION_SECONDS`; `index-plan.ts` derives default names for unnamed indexes, and `scripts/db/resume-indexes.ts` gains the two collections (tombstone TTL managed with expired count, `ratelimits` report only) with tests, including live fixtures with the index missing, present as `deleted_at_ttl`, and present as `deletedAt_1`. Satisfies **AC-1**, **AC-7**, **AC-8**.
5. **Translated errors**, in this order: (a) the key table in `verify.md`; (b) the shared translation mock in the action tests and the catalog parity test, suite green; (c) catalog keys in `messages/en.json` (same English) plus es, fr, ro drafts; (d) the three new service `code`s; (e) every `error` literal in both action files through `getTranslations` inside its error path, `NOT_FOUND` and `TOO_MANY_REQUESTS` constants removed; (f) the AC-10 guard test. `src/auth.ts` keeps reading the service `error` field, so its tests stay as they are. Satisfies **AC-1**, **AC-9**, **AC-10**.
6. **Close out**: full unit, e2e and visual suites on main, coverage at or above gate; `pnpm db:resume-indexes` dry run on `jovra_preprod`, then `--apply` if the report shows only the tombstone TTL change (owner runs it); /check verify, /test, /check review, /document. Satisfies **AC-1**, **AC-8**.

## Consequences

**Positive**:

- Each rule lives once; a future fix to identity, ownership, save checks or token claims is a one place change.
- The 16 save actions read as a list of what differs (schema, fields, HTML or not), which makes a missing check easy to spot in review.
- Non English users get translated server errors; a guard keeps it that way.
- One more way to leak an email into logs is closed.

**Negative / tradeoffs**:

- A shared save helper means reading one action now needs reading the helper too.
- Slice 5 touches every action error path at once; a wrong key shows raw key text instead of a message. The guard and the catalog parity test catch missing keys, not wrong wording.
- The auth service keeps English `error` strings no screen shows; removing them would break the `"error" in result` checks in `src/auth.ts`, so they stay as internal labels.
- Drafted es/fr/ro text is machine quality until a native speaker reads it.
- Six pull requests means six reviews and six CI runs.

**Neutral**:

- `--apply` on the index script may delete tombstones already past their retention when the TTL index is first built. That is the declared behavior of the model; the report counts them first.
- `src/lib/resume/service.ts` stays one long file by choice (AGENTS.md names it, three guard tests read it).

## Follow-up

- [x] Zod form messages ("Keep it under N characters", "Give it a name", "End date can't be before the start date") are still English; they render in the browser forms, so translate them with section 12 (builder UI). Done in spec 0012 slice 6 (#247).
- [ ] Other action files (`ai.ts`, `photo.ts`, `resume-import.ts`, `locale.ts`) were not checked for hardcoded text; the AC-10 guard could widen to all of `src/app/actions/` later.
- [ ] Have a native speaker skim the es/fr/ro drafts from slice 5.
