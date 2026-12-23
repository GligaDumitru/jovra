# Review: docs/spec-0011-server-logic (main..HEAD)

Reviewer: fresh-model read-only review. Scope: 7 commits, 26 files, governed by `docs/specs/0011-simplify-server-logic/index.md` (AC-1..AC-10).

## Verdict

Approve. No blockers, no majors. Behavior preserved except the spec's named exceptions. 4 minors, 4 nits.

## What I checked

- `saveParsed` against the old 16 actions: order of checks is unchanged (save target, schema, HTML cap, write). `direct` actions (template, accent color, name, both level toggles) parse the target without `expectedUpdatedAt`, pass no third argument to `saveSection`, and return `{ updatedAt }` only, so none returns `conflict`. Error keys match the old literals. Section cap message still wins over the generic message because `invalidInputError` is used for every string `invalid` key; no non array schema can hit it, so the extra cap awareness on text/layout/template/cover letter is inert. Skills keeps its `ValidationError` backstop. The only drift is AC-4 (level toggles now `formInvalid`), with test edits.
- `claimTokenField` (`src/lib/auth/service.ts:81-102`): one `findOneAndUpdate`, `new: false` by default, so `resetPassword` still reads the pre claim `githubId`/`emailVerifiedAt`. Expiry is `mongoose.trusted({ $gt: new Date() })` evaluated at call time. Extra fields are in the same `$set`. Tests assert one write, no prior read, `options` undefined.
- Logs: the three email failure logs use `errorName()`; a test proves an address in the thrown error is not logged.
- `result.code` branching in `src/app/actions/auth.ts`: every failure result of `registerUser`, `resetPassword` and `linkGithubAccount` carries a `code`, success results carry none, so the swap from `"error" in result` is equivalent. `src/auth.ts` still branches on `"error" in result` and the three new codes sit beside an unchanged `error`.
- Translations load inside error paths only. `loginAction`, `claimEmailAction`, `completeLoginLinkAction`, `linkGithubAccountAction` call `authError()` only from the `catch (AuthError)` branch, after `signIn` has thrown, never inside a `try` that would swallow a redirect. Non `AuthError` errors are still rethrown. `NOT_FOUND`/`TOO_MANY_REQUESTS` constants are gone.
- Index plan: `defaultIndexName` yields `<field>_<order>`; `deleted_at_ttl` is in `MANAGED_INDEXES`; a live `deletedAt_1` with the same options falls into the existing `sameOptions` branch and yields the "drop by hand, then run --apply" note; unnamed indexes are reported and never applied; `ratelimits` has no managed index so it is report only. Fixtures cover missing, present, and `deletedAt_1`.
- Resume service: `readAnonId` is the only cookie read and `cookies()` call (guard test pins both); `updateShareLink` keeps each caller's message text and the `resume.save({ validateModifiedOnly: true })` write that bumps `updatedAt`; all queries still follow `connectToDatabase()`.
- AGENTS.md rules: no new `process.env` reads, no secrets or emails logged, all four catalogs updated (parity test added), no new mutation route handlers.

## Minors

### 🟡 fr terminology drifts from the existing catalog, `messages/fr.json` (Auth.linkRequestExpired, Auth.linkedSignInFailed)

Existing French copy says "lier votre compte" / "Lier le compte". The new strings say "demande d'association" and "Compte associé". Ro does use "asocia" in the existing catalog, so ro is consistent and fr is not. Suggest "Cette demande de liaison a expiré..." and "Compte lié, mais la connexion a échoué...".

### 🟡 The count line hardcodes "24 hours", `scripts/db/resume-indexes.ts` (the `deleted entries older than 24 hours` log)

`RETENTION_SECONDS` is imported for the filter, but the label is a literal. If the constant changes the report lies. Derive the hours from the constant.

### 🟡 Guard test blind spots, `src/app/actions/error-literal.guard.test.ts:44`

It checks `PropertyAssignment` only, so `return { error }` shorthand with a literal `const error = "x"`, or `error: SOME_CONST` where the constant is a string, passes. Acceptable for the stated AC-10 (value of an `error` property is a literal), but worth a comment noting the limit, since the old failure mode was exactly module level constants (`NOT_FOUND`).

### 🟡 `saveParsed` takes `resumeId`/`expectedUpdatedAt` as `unknown` and `direct` silently ignores `expectedUpdatedAt`, `src/app/actions/resume.ts:196-231`

Safe today (every `direct` caller passes `undefined`), but a future direct action given a stale token would drop it without notice. Optional: make `direct` and `expectedUpdatedAt` mutually exclusive in the options type.

## Nits

- ⚪ `src/lib/resume/index-plan.ts:3-4`: header comment line is not wrapped after the collection list was extended.
- ⚪ `messages/ro.json` Auth.loginLinkInvalid: "Linkul acela este invalid..." reads stiff; "Linkul este invalid sau a expirat." is more natural. Same for Builder.resumeNotFound "CV-ul acela nu mai poate fi găsit."
- ⚪ `messages/es.json` Builder.formInvalid / Auth.formInvalid: "Revisa el formulario: hay errores." is fine; `sharingUpdateFailed` "uso compartido" is understandable but "compartir" ("No se pudo actualizar la opción de compartir") is more common.
- ⚪ `src/app/actions/resume.ts`: `resumeNameError` still returns the English Zod message for a bad name; documented as deferred to section 12, noted here only so it is tracked.

## Strengths

- One save path with clear options; each action is a short declarative call.
- Token claim helper is tested for the properties that matter (single write, pre claim document, parallel claim, extra fields in the same write).
- Shared English translation mock reading the real catalog keeps every old English assertion intact and fails loudly on a missing key.
- Index plan drift handling is conservative: it never drops a live index on its own.

## Test signal

Configured. Unit 2,797 passing, coverage 95.78/91.35, e2e 160/160 per slice (as reported; not re-run here). New logic has tests: claim helper, log leak, codes, index plans, guards, translation parity, AC-4 change.
