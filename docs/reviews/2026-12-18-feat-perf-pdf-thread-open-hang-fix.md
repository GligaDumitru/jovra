# Review, feat/perf-pdf-thread (open hang fix), 2026-12-18

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 4 files, uncommitted
**Verdict**: Approve with nits

## Summary

The fix passes an AbortSignal from `withRenderDeadline` into `openRenderContext`. If the deadline fires while `createBrowserContext()` is still pending, the browser is killed and released, so the next export launches a fresh one. I traced the abort timing in both orders, the late context case, double release and listener cleanup. I found no bug. The remaining findings are small test gaps and one design note.

## Minor

### 🟡 The abort before acquire path has no test, `src/lib/pdf/render-pdf.ts:178`

**Problem**: If the deadline fires while `acquireBrowser` is still waiting (a slow launch), the signal is already aborted when the listener is added. An already aborted signal never fires its listener, so the code relies on `signal.throwIfAborted()` (line 180) and the `catch` that releases without killing. That is correct: a browser that never handed out a context is not killed. But no test pins it, and a later edit that moved `throwIfAborted` could silently change it.
**Why it matters**: This is the path that decides whether a healthy, just launched browser is killed. It is the exact "killed wrongly" risk, and only reading the code protects it.
**Suggested fix**: Add a render-pdf test where the signal is aborted before the launch resolves. Assert that `kill` is not called, the lease is released, and the call rejects.

### 🟡 No test that a successful open is not killed by a later deadline, `src/lib/pdf/render-deadline.test.ts:123`

**Problem**: The `finally` that removes the listener (render-pdf.ts:192) is what stops a deadline during `run` or `pdf()` from killing the browser through the open path. The deadline during `run` is handled by `finish` instead (kill only if close hangs). Nothing asserts that the open path stays quiet once the context exists.
**Why it matters**: If the cleanup is dropped, every slow render at the deadline would kill the shared browser and fail other renders on it.
**Suggested fix**: Add a render-pdf test where the context opens, the render then runs past the deadline, and the browser process kill is not called until the context close hangs.

### 🟡 A freshly launched browser can be killed when launch eats the budget, `src/lib/pdf/render-pdf.ts:174`

**Problem**: Launch gets the full `deadlineMs` as its timeout, not the time left, and the deadline timer started before it. A launch that finishes at about 44 s leaves about 1 s for `createBrowserContext`. A healthy browser that is simply slow then gets killed at 45 s. It is also killed for any renders sharing it.
**Why it matters**: Low odds, and the cost is one lost browser plus a failed export that was going to time out anyway. Other renders on a browser this slow are also probably in trouble. I would accept it as is, but it is worth knowing.
**Suggested fix**: Optional. Pass the time left to launch, or only kill when the context wait itself has run for some minimum time. Otherwise note the tradeoff in the comment.

## Nits

- ⚪ `src/lib/pdf/render-deadline.ts:42`, the comment says "Given the time left", but `open` is called with the full `deadlineMs` (line 64). It was like this before, but the comment is now more visible.
- ⚪ `src/lib/pdf/render-pdf.ts:174`, `killWedged` also releases, which the `catch` will do again later. This is safe because `release` is idempotent, and a short comment saying so would help the next reader.

## Strengths

- Race handling is sound. Abort during the context wait kills and releases once. Abort before the listener exists falls through `throwIfAborted` to a plain release, with no kill. A context that arrives after the kill is closed on arrival by the existing late open handler in `withRenderDeadline`, and the double `release` and second `kill` are harmless (`release` is idempotent, `kill` only detaches the entry if it is still current).
- The listener is `{ once: true }` and removed in `finally`, so it cannot leak or fire after a successful open. The abort is dispatched before `reject`, and the timer is cleared in `finally`, so it can never fire after the render ends.
- Killing a browser shared by other renders is the stated and correct outcome: they fail fast and `settle` shuts the dead browser down when the last one leaves, instead of everyone timing out against a wedged process.
- Good tests. The render-pdf test uses the real `warm-browser` and proves both the SIGKILL and that the next export launches a second browser. The deadline test checks the signal is not aborted at deadline minus 1 ms and carries `RenderTimeoutError` as its reason.

## Test coverage

Test signal is configured. The main behavior (hang kills, next export relaunches, signal timing) is covered. Not covered: abort before acquire resolves (no kill expected) and a deadline after a successful open (no kill from the open path). Both are listed as minors above. Two other pieces of the diff, the changed `open` signature and the `expect.any(AbortSignal)` assertion, are updated correctly.
