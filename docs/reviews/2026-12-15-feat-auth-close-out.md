# Review, feat/auth-close-out (commit 7cf63df), 2026-12-15

**Reviewed by**: Sonnet 5.5 (author on Opus 5.5)
**Scope**: 7 files, single commit 7cf63df vs its parent
**Verdict**: Approve with nits (first review: Changes requested, see Follow up)

## Summary

The commit adds three Playwright specs (GitHub sign in, session age, single use tokens), a database fixture, and a small fetch stub that the GitHub spec preloads into a second server on port 3101. The tests are well aimed: each one names a behaviour and asserts something that would change if that behaviour broke, and the stub lives only under `e2e/`, never in `src/`. The headline risk is CI flakiness in the GitHub spec: the 40 round race test has no raised timeout against Playwright's 30 second default, and the server lifecycle has no exit handling. `tsc --noEmit` and `eslint e2e` both pass with no output.

## Major

### 🟠 Race test may exceed the default test timeout, `e2e/github-sign-in.spec.ts:236`

**Problem**: The "new account" race runs 40 rounds. Each round makes about 8 HTTP calls to a production server (csrf and sign in start for two visitors, two callbacks, two session reads) plus Mongo reads, and creates two new request contexts that are never disposed. Nothing sets `test.setTimeout` and `playwright.config.ts` sets no `timeout`, so the 30 second default applies. At roughly 0.5 to 1 second per round on a 1 worker CI runner that is at or past the limit. I could not run Playwright here (ports are in use by another job), so this is a risk I could not measure, not a confirmed failure.
**Why it matters**: A timeout reads as a failure of the race fix, and with 2 retries it burns three times the time. It also tempts someone to lower the round count, which weakens the proof.
**Suggested fix**: Set an explicit, generous timeout on these two tests (or `test.slow()`), measure a real run in CI conditions, and dispose each visitor's request context at the end of the round (and on failure) so 80 contexts are not left open.

## Minor

### 🟡 Server lifecycle can mask failures and collide on retry, `e2e/github-sign-in.spec.ts:28-60`

**Problem**: (a) `afterAll` sends SIGTERM and does not wait for exit. When a test fails, the worker is restarted for the retry, `beforeAll` spawns a new server on the same port 3101, and it can start before the old one has released it. The readiness poll would then pass against the dying old server, and the new one would exit with EADDRINUSE unnoticed. (b) There is no `exit` or `error` listener, so a server that crashes at start (missing build, bad env) is reported as a generic 25 second poll timeout with the real cause sitting unprinted in `output`. (c) If anything else already holds 3101 the poll passes against the wrong server and the stub is never loaded; the real GitHub would then be called.
**Why it matters**: Confusing, intermittent CI failures that are hard to diagnose.
**Suggested fix**: Await the child's `exit` after kill (with a SIGKILL fallback), fail fast with the captured output if the child exits before ready, and check the port is free before spawning (or use an assertion that the stub is active, for example a marker line the stub prints on load, and wait for that). The 25 second poll also sits inside the 30 second hook timeout; give the hook an explicit timeout.

### 🟡 Token race specs only prove the UI, not the stored result, `e2e/single-use-tokens.spec.ts:56-83`

**Problem**: "Succeeded" means the page left its path, "refused" means the refusal message is visible. The spec never reads the account afterwards. A winner that navigated to some other error page would still count as "succeeded", and nothing proves exactly one password was written or exactly one session was started. The refusal text checks are also locale dependent copy.
**Why it matters**: The test would still catch the double use regression the AC names (both pages succeeding), so it is not hollow, but it is weaker than the GitHub spec at the same job.
**Suggested fix**: After the race, assert the winner landed on the expected destination (for example `/login?reset=1`, `/login?verified=1`, `/dashboard`), and for the reset case read the account to confirm the token fields are cleared.

### 🟡 e2e/AGENTS.md not updated, `e2e/AGENTS.md`

**Problem**: It says the suite runs on port 3100 and that the web server env is shared. This commit adds a second server on 3101, a fetch stub, and a direct database fixture, none of which is mentioned. The 3101 use is exactly the thing the next person adding a server or running two suites at once needs to know.
**Suggested fix**: Add one line each for `fixtures/accounts.ts`, `fixtures/github-stub.mjs`, and the reserved port 3101. (Left to /sync if that is the workflow.)

## Nits

- ⚪ `e2e/fixtures/github-stub.mjs:17`, if `fetch` is called with a URL string and no `init.body`, `request` is null and `request.text()` throws a TypeError. Fine for the current Auth.js call shape; a guard would make a future change fail with a clearer error.
- ⚪ `e2e/fixtures/github-stub.mjs:25`, a malformed bearer token throws inside `JSON.parse`, which surfaces as a 500 in the app and not a stub error. Acceptable for a test stub.
- ⚪ `e2e/github-sign-in.spec.ts:138-146`, the exact `toEqual` on the whole list of security events will break if an unrelated event is later added to that flow. Intentional strictness, but `toMatchObject` on the three expected entries in order would be more forgiving.
- ⚪ `e2e/fixtures/accounts.ts`, accounts are only deleted in one spec; the rest rely on `global-setup` resetting the e2e database. Fine because every email and GitHub id is unique, but the header comment could say so.

## Strengths

- Each test fails if its behaviour breaks: the reset test checks every cleared field including the "gone, not null" githubId; the 89 versus 91 day pair brackets the 90 day limit; the missing `authAt` and forged secret cases are covered; the victim account is compared before and after for the unverified and failed lookup cases.
- The race tests are honest about timing: several rounds with a staggered start, and the assertion does not depend on which request wins. The account races that use unverified accounts check `accounts` has length 1 and `pendingGithubId` is null.
- Safe use of the merged environment: `serverEnv` overrides `MONGODB_URI` with the e2e URI, `connectAccounts` runs `assertE2eMongoUri` before any write, `EMAIL_TRANSPORT` is `noop`, and the stub swallows every `github.com` and `api.github.com` call, so no real GitHub or Resend traffic. `NODE_OPTIONS` is set only on the child. Locally real `AUTH_GITHUB_*` values may be loaded from `.env.local` into the child, but the stub answers before they are ever sent.
- The stub is not reachable from production code: no import from `src/`, only a preload flag on the test spawned server. State is carried in the code itself, so the spec and stub share nothing and parallel workers cannot interfere.
- `test.describe.configure({ mode: "default" })` correctly keeps the shared server and the shared log buffer in one worker, in order, and security events are filtered by user id so unrelated lines do not interfere.
- Unique emails and ids per test make retries and parallel workers safe for the fixtures.

## Test coverage

The spec file requirements covered: AC-5, AC-6, AC-7, AC-9, AC-10, AC-11, AC-13, AC-16, AC-17, with the GitHub callback run through a real server, a real database and real cookies. Gaps: no assertion that the token race winner reached the right place or that a single password was stored, and the `sign_in_failed` security events for the unverified and failed lookup branches are not checked (only the redirect and the unchanged account). These are minor.

## What I ran and could not run

- Ran: `pnpm exec tsc --noEmit` (clean), `pnpm exec eslint e2e` (clean), and read the diff, `e2e/env.ts`, `e2e/server-env.ts`, `playwright.config.ts`, the CI e2e job and the security log types.
- Could not run: the Playwright suite, `pnpm build`, or anything on ports 3100 and 3101 (reserved for another job). The timeout and port collision findings are therefore reasoned from the code, not observed.

## Follow up (re-review of the working tree after the first review)

Read `git diff HEAD` and checked the AGENTS.md lines against the code. I did not run Playwright, a build or docker, so the numbers in the author's note (3.4 second race, 129 of 129, builder 40 of 40 three times) are taken as reported, not confirmed by me.

### Resolved

- 🟠 Race test timeout: both race tests now call `test.setTimeout(120_000)` and dispose each visitor's request context every round. With the reported 3.4 seconds there is a wide margin.
- 🟡 Server lifecycle: readiness now comes from the child's own output (the stub marker plus "Ready in"), so a stranger on port 3101 can no longer pass the check; the poll throws with the captured output if the child exits early; `afterAll` awaits the exit with a SIGKILL fallback after 5 seconds; the hook has a 60 second timeout around a 45 second poll.
- 🟡 Token race specs: they now assert where the winner landed (`/login?reset=1`, `/login?verified=1`, `/`) and that the stored token hash is null and the email is verified.
- 🟡 AGENTS.md: `e2e/AGENTS.md`, `src/lib/auth/AGENTS.md` and the root `AGENTS.md` are updated. I checked each new line against the code and they are accurate: `github.ts` and `security-log.ts` exist and do what the table says; `logSecurityEvent` is the real name and its event fields hold no email, name, token, password or IP; the `findOneAndUpdate` claim rule matches `service.ts` and `github.ts`; `$unset: { githubId: 1 }` is what `service.ts` does and the index is `unique, sparse`; the `jwt` callback in `src/auth.ts` is where the 90 day, `sessionsValidFrom` and deleted user checks live, and on an unreachable database it sets `token.unavailable` and `session` returns `user: undefined`; the root "Tracer Bullet" line matches `docs/scope/scope.md`.
- The accounts cleanup nit is resolved by the new comment in `fixtures/accounts.ts`. The `sign_in_failed` assertion I suggested is present.

### New findings

#### 🟡 Minor

- 🟡 `e2e/builder.spec.ts:100`, `waitForLoadState("networkidle")` is a weak signal that Playwright discourages: any background request can stop it settling, and it only improves the odds that the click does not land during startup. The lost click itself is recorded in `docs/scope/scope.md` under item 12, which is the right place, so this is acceptable as a stopgap. If it ever times out in CI, wait on a concrete ready signal in the builder instead (an element that appears only after hydration).

#### ⚪ Nits

- ⚪ `e2e/github-sign-in.spec.ts:55` and `:67`, `server.exitCode` is null when a process dies from a signal (for example an out of memory kill), so the poll misses an early death by signal and `afterAll` would wait on an `exit` event that already fired until the hook times out. Checking `server.signalCode` as well fixes both. There is also no `error` listener, so a failed spawn crashes the worker with an unhandled event.
- ⚪ `e2e/github-sign-in.spec.ts:166`, the `sign_in_failed` check searches the whole shared log, not lines tied to this visitor. It is distinct per reason and the server restarts per attempt, so it is sound today, but it would not catch a second unrelated failure of the same kind.

### Verdict

No blockers or majors remain; the first round Major is resolved. Approve with nits.
