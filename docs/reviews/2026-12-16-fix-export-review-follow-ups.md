# Review, main (PR #214 plus uncommitted), 2026-12-16

**Reviewed by**: Opus 5.5 (author on Sonnet)
**Scope**: 28 files, branch vs base (`git diff 267806c`: merged 6a116ab plus working tree)
**Verdict**: Approve with nits

## Summary

The change closes the three review follow ups of spec 0006: Chromium's popup blocker is back on for both launch paths (AC-13), a 404 for a missing resume keeps its charge through a required `refund` flag on `Prepared` (AC-14), and a per instance cap of two PDF renders answers 503 `busy` with a refund, a released lease and a translated toast (AC-15). The guard logic is correct on every path I traced (lease before slot, slot freed synchronously before the lease, throw after the lease releases it, double refund prevented), and it matches the spec closely. The remaining points are a timing dependent new e2e test, a global `workers: 1` that slows every local e2e run, and docs that drifted from the spec.

## Minor

### 🟡 The new busy e2e depends on render timing, `e2e/export-guard.spec.ts:36`

**Problem**: The test expects `[200, 200, 503]` from three requests fired together. It only holds if the third request reaches `takeRenderSlot` while both of the other renders are still running. Usually it will, because a lookup and a lease take milliseconds and a render takes seconds. But nothing forces that order: a slow cookie or session read on one caller, or a cold Mongo connection, could let one render finish first and give `[200, 200, 200]`. The spec also says "E2e does not change: staging three concurrent renders on one instance is not practical there" (AC-15, last bullet), and this test contradicts it.
**Why it matters**: An intermittent failure in CI (retries hide it, but they cost time) and a spec that no longer describes the tests.
**Suggested fix**: Keep the test, but make it deterministic. For example, hold the two slots with real renders of a page that waits for something before the third request fires, or warm the connection and session with one DOCX call per caller before the race. At minimum, change the AC-15 test bullet in `index.md` to say the e2e exists and is timing based.

### 🟡 `workers: 1` everywhere slows every local e2e run, `playwright.config.ts:58`

**Problem**: Local runs used to get half the cores. Now the whole suite (145 tests) runs on one worker just because some specs export PDFs at the same time as others. `fullyParallel: true` stays in the config but does nothing now. The same file's note in `e2e/AGENTS.md` ("parallel runs never share a document") now describes a setup that no longer exists.
**Why it matters**: Slower feedback for every e2e run, and two config lines that disagree with each other.
**Suggested fix**: Choose one of these and write down why. Option 1: keep `workers: 1`, drop `fullyParallel`, and update `e2e/AGENTS.md` through `/sync`. Option 2: put the PDF exporting specs in their own project with one worker (or a `serial` describe across files) and let the rest run in parallel.

### 🟡 Close out marked done while one check could not be made, `docs/scope/scope.md:173`

**Problem**: The "Close out" sub item is ticked, but step 7d needs "the logs show no `export_failed`". `verify.md` says runtime logs were empty, so that part was not checked. The popup blocker in the Vercel `chrome-headless-shell` is still proven only by unit tests on the flags plus one manual export.
**Why it matters**: The ticked box claims more than was verified for the one path that cannot run locally.
**Suggested fix**: Leave the item open, or tick it with a note that the log check is pending. Then check `export_failed` / `export_refused` in Vercel runtime logs after the next real export.

## Nits

- ⚪ `src/lib/pdf/export-guard.ts:156-161`: if `refundRateLimit` throws in the busy branch, the request falls into the catch and answers 500 `export_failed` instead of 503, and no `busy` log line is written. The 409 branch already behaves the same way, so this is consistent, but you could log before the refund or catch the refund here.
- ⚪ `src/lib/pdf/export-guard.ts:19` and `src/lib/pdf/render-pdf.ts:71`: edited comment lines now run past the width of the rest of the block, and Prettier does not rewrap comments.
- ⚪ `src/lib/pdf/render-pdf.test.ts:875`: the "no user gesture" test reads `src/lib/pdf/render-pdf.ts` by a path relative to the working directory, so it breaks if vitest runs from another root. Resolve the path from `import.meta.url`. The regex can also miss a gesture sent another way (for example `page.tap`, `locator.click`, `elementHandle.press`). Add `\.tap\(|\.press\(` if you want it a bit wider.
- ⚪ `src/lib/pdf/AGENTS.md:28`: "Every refusal after the charge refunds it" is no longer true (AC-14), and the key files table does not list `render-slots.ts` yet. Leave both for `/sync`.

## Strengths

- `refund` on the refusal arm of `Prepared` has no default, so the compiler makes every future refusal choose whether to refund. That is the right way to stop a refund from being dropped by accident.
- `takeRenderSlot` has no await between the count and the push, uses symbol handles so a second release frees nothing, expires leaked slots, and lives on `globalThis` as the root `AGENTS.md` asks. The guard releases the slot synchronously before the lease is awaited, and the order is pinned by `invocationCallOrder`.
- The catch block now releases the lease on a throw after it was taken, so a caller is never locked out for 60 seconds by an error.
- The AC-13 proof is real: a second server counts `/p-` requests from `window.open`, a scripted link click and a scripted form submit. The unit test also pins that `@sparticuz/chromium`'s own args do not bring the flag back.

## Test coverage

Good. `render-slots.ts` has unit tests for the cap, release, expiry, double release and the global. The guard tests cover busy (503, refund, lease released, no render, log), lease before slot, a throw after the lease, the slot freed after a finished, failed or timed out render, and no slot for DOCX. The route tests cover a charged 404 in all three routes and a 503 using the real slot module. The hook test covers 503 for each kind, and `security-log.test.ts` covers the `busy` event. The e2e tests cover the popup count, a charged 404 and the busy path (timing dependent, see Minor). No new logic is left untested. The Vercel launch path is covered only at the flag level, as the spec accepts.
