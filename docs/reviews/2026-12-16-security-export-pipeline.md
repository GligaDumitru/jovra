# Review, docs/close-out-export-pipeline (spec 0006, d2fb263^..working tree), 2026-12-16

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 61 files + 2 untracked, branch vs d2fb263^
**Verdict**: Approve with nits

## Summary

The export pipeline now runs every route through one guard (`runExport`): Sec-Fetch-Site check, budget, resume lookup (ownership in `getActiveResume`), a Mongo lease for PDF, a single render deadline, and error mapping to coded responses. Chromium is locked down (per-request cookie attach, origin allowlist, no downloads/popups/sockets/workers). I traced the paths and found no blocker or major. The findings below are defense-in-depth and edge cases.

## Minor

### 🟡 Popup targets are not covered by the request allowlist, `src/lib/pdf/render-pdf.ts:63`

**Problem**: `lockDown` closes new page targets after they are created, but `setRequestInterception` and the allowlist are installed only on the main page. A popup's first request can leave before `popup.close()` runs. The e2e proves the popup is closed, not that its request was refused.
**Why it matters**: Needs script execution on the print page (user HTML is sanitized, so unlikely today), but it is a gap in the "every request passes `isAllowedRenderRequest`" rule in `src/lib/pdf/AGENTS.md`.
**Suggested fix**: Attach the same interception handler to any popup page before closing it, or block popups with a launch arg, and extend the lockdown e2e to assert the popup's target host got no request.

### 🟡 Refunded outcomes make 404/409 paths unmetered, `src/lib/pdf/export-guard.ts:98-122`

**Problem**: 404 (no resume), 409 (lease held), and any prepare/lease error refund the charge, so a caller can loop those with no budget. Each loop still costs a DB upsert, a refund update, a resume read, and a lease upsert.
**Why it matters**: Cheap DB-load amplification, especially for anon callers (cookie-less requests return 404 after the session read). Bounded by platform limits only.
**Suggested fix**: Keep the refund for 409 and prepare errors, but do not refund the 404 "nothing to export" outcome, or add a cheap per-caller floor.

### 🟡 Refund can land in the next rate-limit window, `src/lib/rate-limit.ts:194`

**Problem**: `refundRateLimit` recomputes the window from `Date.now()`, so a refund issued just after a window rollover decrements the new window's counter (guarded only by `count > 0`).
**Why it matters**: Rare and gives back at most one unit that was never charged in that window. Pre-existing helper, now used on a hot path.
**Suggested fix**: Pass the window start returned by the consume call (or carry it in the result) into the refund.

### 🟡 Throws before the guard's try block are unlogged raw 500s, `src/lib/pdf/export-guard.ts:78-80`

**Problem**: `exportCaller()` and `consumeRateLimit()` run outside the try. A DB failure there escapes as an uncaught error (Next's generic 500), with no `export_failed` event and no JSON body for the client's message mapping.
**Why it matters**: Fails closed (good), but the client shows the generic fallback and operators get no structured event.
**Suggested fix**: Move both calls inside a try that routes to `failed()` (no refund needed, nothing was charged).

### 🟡 Anonymous lease and budget keyed on shared IP, `src/lib/pdf/export-guard.ts:44-47`

**Problem**: Signed-out callers behind one NAT share one lease and one 10/hour budget, so one user's export returns 409 for others.
**Why it matters**: Accepted tradeoff in the spec; worth confirming the product is fine with it. Also `callerIp` trusts the first `x-forwarded-for` entry, which is safe only behind Vercel's overwriting proxy (pre-existing).
**Suggested fix**: Note it in the spec Consequences if absent; no code change needed on Vercel.

### 🟡 No concurrency cap across callers, `src/lib/pdf/export-lease.ts:21`

**Problem**: The lease is per caller. Many distinct IPs or accounts can run Chromium in parallel; DOCX takes no lease at all (60/hour, in-process CPU).
**Why it matters**: Bounded per instance by the platform, but not by the app.
**Suggested fix**: Accept and document, or add a global lease count if abuse appears.

### 🟡 Raw `process.env` in launcher, `src/lib/pdf/render-pdf.ts:30,46,50`

**Problem**: `process.env.VERCEL` and `process.env.CI` are read directly, against the "env only through `src/lib/env.ts`" rule. Pre-existing, but the lines were edited here.
**Suggested fix**: Route through `env.ts`, or record the exemption in `src/lib/pdf/AGENTS.md`.

## Nits

- ⚪ `src/lib/pdf/export-guard.ts:50`, a missing `Sec-Fetch-Site` header is allowed by design (AC-1); fine, but worth a one-line note that this is a budget control, not CSRF protection.
- ⚪ `src/app/api/resumes/export/route.ts:55`, a name with no ASCII letters yields `-.pdf`; fall back to "resume" when the sanitized name is only dashes.
- ⚪ `src/lib/pdf/export-guard.ts:44` and `getActiveResume` both read the session; one read could be shared.
- ⚪ `src/lib/download-file.ts:1-8`, the new `ExportDownloadError` comment sits glued to the older header comment.

## Strengths

- Lease via a single upsert whose filter matches only expired leases, so the duplicate-key error is the race-free "already running" answer. Token-matched release avoids deleting a newer lease. Fails closed.
- Deadline design: one ceiling over launch, navigation, fit wait and `pdf()`, a late-arriving browser is killed on arrival, and `close()` is bounded then SIGKILLed. Lease (60 s) outlasts 45 s + 5 s.
- Cookies are filtered to session, anon draft and locale, and attached per request to same-origin only. Logs carry origins and error names, never paths, ids or messages. Error bodies are coded, not internal.
- Ownership: `getActiveResume` scopes by `userId` and validates the id before querying; the print pages and routes share it.

## Test coverage

Strong: unit tests for guard, lease, deadline, cookies, `formatPlural` parity with next-intl across all four catalogs, the download hook, print metadata, plus e2e for guard order, refunds, lease takeover, and the render lockdown. `render-pdf.ts` is excluded from coverage and relies on e2e, which does not cover popup request blocking (see first Minor).
