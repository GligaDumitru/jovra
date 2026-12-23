# 0011. Simplify the largest server modules: rationale

## Context

Sections 1 to 10 hardened and sped up Jovra one concern at a time. Each pass added a rule (anon or signed in caller, owned resume filter, section caps, HTML cap, stale save check, single use tokens) and, because each pass was scoped to its own fix, the rule was often added at each call site rather than once. The four largest server modules now carry those repeats: `src/lib/resume/service.ts` (1,068 lines), `src/app/actions/resume.ts` (813), `src/lib/auth/service.ts` (about 500) and `src/lib/validations/resume.ts` (560).

What the read found:

- **Caller resolution repeated.** `resolveIdentity()` exists, but seven functions still read the anon cookie inline with the same expression.
- **Owned resume lookups repeated.** Sharing, photo and tombstone paths each build `resumeFilter` and run a near identical `findOne`.
- **`setSharing` and `rotateShareLink`** load, mint a `shareId`, set an expiry and save with the same steps.
- **16 save actions** in `src/app/actions/resume.ts` each repeat: parse target, parse schema, cap message, HTML cap, `saveSection`, map the result.
- **Four token claims** in `src/lib/auth/service.ts` each hand write the hash, match, clear write. The rule "match and clear in one write" (auth AGENTS.md) is only as safe as each copy.
- **36 hardcoded English error strings** across `src/app/actions/resume.ts` (21) and `src/app/actions/auth.ts` (15), against the AGENTS.md rule that every user facing string lives in the catalogs. Spanish, French and Romanian users see English errors.
- **Three email failure logs** pass the whole error to `console.error`; a mail provider error can quote the recipient address, against the auth rule "never log an email".
- **Two toggle actions** answer a non boolean with "That resume could no longer be found."
- **The index script** (deferred from spec 0009) does not report the `deletedresumeentries` and `ratelimits` collections, so the tombstone TTL index has never been checked in production (`autoIndex` is off there).
- **Two copies** of the "end date before start date" refine.

Constraints: behavior must not change (the scope's done line), three guard tests read `src/lib/resume/service.ts` by path, `input-guard.test.ts` imports every action and checks each export, and AGENTS.md names `service.ts` as where business logic lives. Not deciding leaves every future security fix to be applied in up to 16 places.

## Options considered

### Option 1: Fix in place, one module per pull request

Fold each repeat into a private helper inside the owning file. Keep file names, exports and the one file service. Move action error text into the catalogs as a separate slice.

**Pros**:

- No import churn; guard tests and AGENTS.md stay true.
- Each pull request is small and reviewable against one module.
- The visible change (translated errors) is isolated in its own slice.

**Cons**:

- `service.ts` stays long; the file is cleaner, not smaller in count of concerns.
- Six pull requests take longer than one.

### Option 2: Split the resume service into a folder

`src/lib/resume/service/` with files per concern (identity, sharing, tombstones, dashboard) behind an `index.ts`.

**Pros**:

- Each file is short and has one job.
- Easier to navigate for someone new.

**Cons**:

- Every importer, mock path and the three path based guard tests change, so the "no assertion edits" proof gets noisy.
- AGENTS.md and several specs point at `service.ts`; all need edits.
- The split is a structural change mixed into a behavior preserving pass.

### Option 3: One big pull request for the whole section

Same changes as Option 1, landed together.

**Pros**:

- One review, one CI run, one merge.

**Cons**:

- A review of four modules plus 36 catalog moves at once hides mistakes; a revert takes everything with it.

## Rationale

The force that matters most is "behavior unchanged", and the proof of that is the existing test suite passing without assertion edits. Option 2 breaks that proof: every mock path and path based guard changes, so a reviewer cannot tell a moved import from a changed expectation. Option 1 keeps the tests as the referee. The engineer picked the one file dedupe for the same reason; the folder split can still happen later as a pure move once the repeats are gone, and it will then be much smaller.

Slicing one module per pull request follows the project's Tracer Bullet approach and the lesson from section 9, where one large pull request merged before its baseline was recorded. Keeping translated errors in their own slice means the only visible change is reviewed alone, with the English text proven word for word identical.

The simplifier agent is used for its first pass because it is fast at the mechanical part (inlining, naming, trimming restating comments), but it does not know which comments carry a spec reference or a race warning, or which result shapes the clients depend on. The hand check against written rules keeps that judgment with `/develop`.

The auth service keeps its `error` strings and only adds a `code` where one is missing; the action picks the catalog text by `code`. Translations need `getTranslations`, which belongs at the request edge, and the service also feeds `src/auth.ts`, which branches on `"error" in result`. Dropping the service strings (the first draft) would have broken those checks and edited seven service test assertions for no user facing gain; the cross check caught it. The cost is English labels left in the service that no screen shows.

The toggle message, the logs and the index report are small fixes the engineer chose to fold in: each is a one line behavior correction found during the read, cheaper to land with the module than to track separately.
