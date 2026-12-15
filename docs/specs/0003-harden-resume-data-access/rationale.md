# 0003. Harden resume data access and server actions in place: rationale

The decision record behind [index.md](index.md), the build spec. Read this for why; read index.md to build.

## Context

Jovra stores personal data (names, contact details, work history, sometimes date of birth and marital status), and lets signed out visitors build a resume on an anon draft (a resume tied to a random browser cookie, not an account). Section 2 of the audit hardened sign in and sessions. This section covers what happens after the caller is known: which resume each server action, route and share link reaches, and whether its inputs are checked. It closes two items left by the November 2026 audit: H-2 (Mongoose `sanitizeFilter` not enabled anywhere) and H-3 (server action inputs that skip Zod).

Server actions are public HTTP endpoints. TypeScript types on their parameters are not checked at runtime, so a caller can send any JSON value (an object, a number, a huge array) in place of a string id or a boolean. Ownership is enforced by building each query from the session user id or the anon cookie (`resumeFilter` in `src/lib/resume/service.ts`). That works today, but the rule lives in many hand written filters, and a few paths were written for the single resume era: with no id, a signed in caller's filter is just `{ userId }`.

MongoDB interprets any object whose keys start with `$` as an operator (`{ $ne: null }` means "anything not null"). Mongoose can rewrite such objects into literal matches (`sanitizeFilter`), but this codebase passes real operator objects in 13 places, so turning it on without care silently breaks share link expiry, token claims and the rate limiter.

Retention matters too. Archived resumes are meant to be deleted after 30 days and the "recently deleted" entries after 24 hours, but anon drafts have no end date, and the model declares two indexes on `archivedAt`, which may mean the 30 day cleanup was never built on the live database.

**Findings** (from reading the code at `60f2347`, not from attacking a running app):

| ID       | Finding                                                                                                                                                                                                                       | Where                                                            | Severity          | Fixed by          |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------- | ----------------- |
| F1       | The share page passes the whole `personalDetails` object to a client component, so hidden date of birth, hidden marital status and a hidden photo URL reach every visitor in the page payload                                 | `src/app/r/[shareId]/page.tsx`                                   | Medium            | AC-1              |
| F2       | A signed in call with no `resumeId` matches `{ userId }` and writes to whichever resume MongoDB returns first, archived ones included (saves, sharing, link rotation, photo, restore, export stamp)                           | `resumeFilter`, `canAttachPhoto`, `getRecentlyDeletedEntries`    | Medium            | AC-2              |
| F3 (H-3) | Action arguments that skip Zod: every `resumeId`, `expectedUpdatedAt`, the two show level booleans, the `setSharing` flag, and the tombstone `section`, `customSectionId` and `id`. Bad input throws a 500 error              | `src/app/actions/resume.ts`, `photo.ts`, `ai.ts`                 | Low               | AC-3, AC-12       |
| F4 (H-2) | `sanitizeFilter` is off, so an object sent as an id becomes a query operator. Every such query is still scoped to the caller, so no cross user access was found                                                               | `src/lib/db.ts`                                                  | Low               | AC-4              |
| F5       | A malformed id in `/builder/[resumeId]`, `/print/*` or the export routes throws a cast error, a 500 instead of a 404                                                                                                          | `getActiveResume` callers                                        | Low               | AC-5              |
| F6       | Archived resumes are hidden from reads but still accept saves, sharing, link rotation, photo, rename and duplicate by id                                                                                                      | `resumeFilter`, `duplicateResume`, `renameResume`                | Low               | AC-6              |
| F7       | Anyone can mint anon cookies and create unlimited resume documents and tombstones (up to the 1 MB request limit each). Anon drafts never expire, so abandoned personal data stays forever                                     | `saveResumeSection` upsert, `recordDeletedEntry`, `Resume` model | Low to Medium     | AC-7, AC-8, AC-10 |
| F8       | `archivedAt` has both `index: true` and a 30 day TTL index (an index MongoDB uses to delete old documents) on the same key. If the plain one was built first, the TTL was never created and archived resumes are kept forever | `src/models/Resume.ts`                                           | Medium if present | AC-9              |
| F9       | The export routes stamp "last exported" using the raw query parameter, so an export with no id stamps a different resume than the one exported                                                                                | `src/app/api/resumes/export*/route.ts`                           | Low               | AC-11             |

**Confirmed sound** (no change needed): every query by id also filters by `userId` or `anonId`; the share lookup requires sharing on, not archived and not expired; the export routes and print pages read only the caller's own resume; Zod objects drop unknown keys, so no action can set `userId`, `shareId` or `photo`; `/api/users/me` reads only the session user.

## Options considered

### Option 1: Fix in place at each boundary

Parse arguments with Zod at the top of each action, tighten the shared `resumeFilter` (no id means nothing for signed in users, archived means not found), turn on `sanitizeFilter` with `mongoose.trusted()` on the known operator filters, strip the three hidden fields on the share page, and add TTL indexes and one rate limit bucket.

**Pros**:

- Small, local changes in files that already own each rule; no new layer to learn.
- Two independent defenses for query injection (parsed input and sanitized filters).
- No data migration beyond index changes.

**Cons**:

- The rule "parse every argument" still depends on each action doing it; the guard test is what keeps it true.
- Touches 13 queries in auth and rate limit code that section 2 just closed.

### Option 2: One authorized wrapper for every action

Introduce a `resumeAction(schema, handler)` helper that parses arguments, resolves the caller, loads the owned, non archived resume, and passes it to the handler. Every action in `resume.ts`, `photo.ts` and `ai.ts` is rewritten on top of it.

**Pros**:

- Ownership, parsing and the archived rule live in one place by construction.
- New actions get the checks for free.

**Cons**:

- Rewrites about 30 actions and their tests in one go, which is the code simplification planned for section 11, during a security pass that promises no behavior change.
- An extra read per save (load, then write) unless the helper is clever, and autosave is the hottest path.

### Option 3: A separate public view model for shared resumes

Store a public copy of each shared resume (only rendered fields) when sharing is enabled or the resume changes, and serve the share page from it.

**Pros**:

- The share page can never see private fields, whatever the template does.

**Cons**:

- A second copy to keep in sync on every autosave, with its own failure modes.
- Solves only F1, and is far more than the three fields the owner chose to strip.

## Rationale

The ownership model is already right; what is missing is consistency at the edges. Every finding is a place where one copy of a rule was skipped (a filter without `archivedAt`, an argument without a schema, a filter without the user's chosen id). Option 1 fixes those copies and adds the guard test so the next action cannot skip parsing, which is the same pattern that worked in section 2 (fix in place, then pin it with tests).

Option 2 is the better long term shape, but it is a refactor of the builder's busiest code with an extra read on every autosave, and section 11 (quality: server logic) is where that belongs. Doing it now mixes a security fix with a rewrite and makes "no visible change" harder to prove. Option 3 is heavy machinery for a problem the owner chose to fix narrowly (strip the three hidden fields), and its sync logic would be a new source of bugs on every keystroke.

Both injection layers are kept on purpose. Zod alone depends on every future action remembering to parse; `sanitizeFilter` alone leaves malformed input throwing 500 errors and does not close H-3. Together a missed parse is still harmless, and a missed `trusted()` shows up as a broken flow in tests rather than a hole.

## Amendment, 2026-12-15 (after review 3)

- `autoIndex` is off in every environment, not only production. Local development connects to `jovra_preprod`, the same database production uses, so a dev server with `autoIndex` on would build the TTL indexes there (deleting old drafts) with nobody watching. The e2e suite still needs the real indexes, so `e2e/global-setup.ts` runs `syncIndexes` on the dedicated `jovra_e2e` database (the Playwright config refuses any other database first).
- A restore of a "recently deleted" entry now obeys the AC-10 caps, and one resume keeps at most 100 tombstones. Review 3 found that record then restore could grow a section past its cap, and that one account could fill the tombstone collection. The owner chose a fixed count over a rate limit: it is simpler, and tombstones expire after 24 hours anyway.
