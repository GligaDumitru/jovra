# Review, feat/perf-pdf-thread, 2026-12-18

**Reviewed by**: Sonnet 5.5 (author on opus)
**Scope**: 49 files, branch vs main (PR #222, spec 0009 slices 2 to 6; baseline.json and baseline.md left out)
**Verdict**: Changes requested

## Summary

This change makes Chromium warm and shared across PDF exports, moves the proxy onto a light Auth.js config with no database call, makes autosave one Mongo round trip, adds the dashboard index and projection, and splits the share page into a live gate plus a cached read. The work is careful and close to the spec: the warm browser has solid unit tests, the share gate is never cached, the cached value is plain and already stripped, and the `updatedAt` guard test is a good idea. The headline problem is that a browser that hangs while a render is still opening its context is never killed, so one wedged Chromium can fail every export on that instance. There is also one small auth side effect from the light proxy that the spec did not consider.

## Major

### 🟠 A hang while opening the context never kills the warm browser, `src/lib/pdf/render-deadline.ts:57` and `src/lib/pdf/render-pdf.ts:168`

**Problem**: The 45 s deadline only kills the browser when closing a context takes longer than 5 s. If the browser wedges while `createBrowserContext()` is running (inside `openRenderContext`), the deadline fires with no lease yet. `withRenderDeadline` throws a timeout and waits for the open to arrive "late", but nothing ever kills the browser. The browser still looks healthy (`connected` is true, not dead, not retiring), and the render's hold on it (`held.active`) is only released when the open settles, which it never does. So the idle timer never starts, the browser is never retired, and the next export is handed the same wedged browser, hangs the same way, and times out again after 45 s with the charge kept.
**Why it matters**: Before this change every export got a fresh browser, so a wedge hurt one export. Now one wedged Chromium (memory pressure on a small function is the usual cause) can fail every PDF export on that instance until the instance is recycled. This is the case AC-8 and the "kill at the deadline" test scenario are meant to cover, and only the "context close hangs" half is covered.
**Suggested fix**: When the deadline wins while the open is still pending, kill the browser (the lease is not available, so the kill has to come from the holder: for example have `acquireBrowser` or `openRenderContext` register a kill on the entry that `withRenderDeadline` can call, or mark the entry dead from a timeout on `createBrowserContext` itself). Add a unit test for "open hangs past the deadline, next export launches a new browser".

## Minor

### 🟡 A deleted or revoked user's stale cookie stops the proxy handing out the anon draft cookie, `src/proxy.ts:30`

**Problem**: The proxy sets the anon draft cookie on `/builder` only when `!req.auth?.user`. Before, a deleted or revoked user's token was ended in the proxy, so `req.auth` was empty and the cookie was set. Now the light config keeps decoding that token, so `req.auth.user` is set, no anon cookie is issued, and `getSession` then returns null. The builder is rendered as a signed out visitor with no draft identity, and the first autosave throws "No resume identity available to save against" (`service.ts:376`).
**Why it matters**: It affects only someone whose account was deleted or whose sessions were revoked (password reset) and who then uses `/builder` without signing in again. It clears when they sign in or out. The spec listed the lingering cookie as a tradeoff but not this effect.
**Suggested fix**: Either accept it and add a line to the spec consequences, or make the builder page (which has the full session) cover the case, for example by setting the anon cookie from a server action when `getSession` is null and the cookie is missing.

### 🟡 Slice 2 manual and command checks are still unchecked, `docs/specs/0009-speed-up-server-data/verify.md`

**Problem**: Cover letter export on preview, user A then user B isolation, Letter size with custom margin, the export e2e specs (`export-guard`, `render-lockdown`, `photo-ssrf`), the `src/lib/pdf` vitest run and `baseline:compare` are all unchecked. The two-user isolation and the lockdown specs are the ones that prove the shared browser is safe.
**Why it matters**: The risky parts of the warm browser (cookie isolation, popup closer on the context, socket lockdown) are only proven by unit fakes until those are run.
**Suggested fix**: Run and tick them before merge.

### 🟡 `--single-process` removal is only proven for one photo export, `src/lib/pdf/render-pdf.ts:35`

**Problem**: Dropping `--single-process` from the `@sparticuz/chromium` args changes memory and startup on Vercel. The owner's preview check (12 s then 3 to 4 s) covers one resume with a photo.
**Why it matters**: Multi-process Chromium on a small function can be killed for memory under two concurrent renders (the 2 slots). Worth one check with two exports at once on preview.
**Suggested fix**: Run two simultaneous exports on the preview and look at the function memory in Vercel before merge.

### 🟡 `resolveDefaultResumeId` ignores the claim result, `src/lib/resume/service.ts:239`

**Problem**: AC-4 says both claim callers report success. This one drops the value. It works because `/builder` redirects to `/builder/[id]`, which reports and clears the cookie, but the claim write runs twice on that first visit.
**Why it matters**: One extra write, once per user. Spec and code disagree.
**Suggested fix**: Either note in the spec that the redirect target does the clearing, or return the flag.

## Nits

- ⚪ `src/auth.config.ts:9`, the spec says the base holds `trustHost`; the code leaves it to the environment and says so in a comment. Update the spec line.
- ⚪ `src/lib/pdf/AGENTS.md`, the `render-deadline.ts` row still says "then the browser process is killed"; it now closes the context first. Left to /sync.
- ⚪ `src/lib/resume/service.updated-at.guard.test.ts`, the `timestamps: false` check passes if the text `updatedAt` appears anywhere in the update argument, even inside a `$unset`. Fine for now, but loose.
- ⚪ `src/components/builder/clear-anon-draft-cookie.tsx:17`, deleting a cookie in a server action makes Next re-render the current page, so the builder data is read once more right after mount. Harmless, but worth knowing.

## Strengths

- The warm holder is well built: single flight launch with the count taken before any await, retire and drain at 50, `unref()`ed idle timer, state on `global`, and every state transition has a unit test (including concurrent launch and a hanging close).
- Cookie isolation is done the right way: a context per export, the popup closer on the context, and cookies still only reach same origin requests through the existing interceptor.
- The share page keeps the gate live and uncached with today's exact filter, the cached read is keyed on id and `updatedAt`, returns plain JSON through the private field strip, and the e2e proves unshare, archive and expiry 404 a warmed page and an edit shows.
- The `updatedAt` guard test (AST based, with a self test so it cannot pass by finding nothing) protects the one invariant the cache depends on.
- Autosave keeps its "stale save still lands" behavior while dropping a round trip, and the light jwt keeps the 90 day cap; the parity test round trips a real encoded cookie in both directions.
- `bufferCommands: false` comes with a guard test that every model query follows `connectToDatabase()`, and the missing connect in `github.ts` was fixed.

## Test coverage

Good for the new logic: warm browser, render deadline, light jwt and parity, proxy, autosave (one trip, conflict, guard), claim and cookie clearing, share cache e2e, index explain e2e, connect-before-query guard, db outage. Gaps: the open-hang case above, the proxy test mocks `next-auth` so "cookie keeps rolling" is only covered by e2e sessions, and the slice 2 e2e and manual checks are not yet run (see Minor).
