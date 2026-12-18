# 0009. Rationale: speed up the server and data paths

## Context

Jovra is live on Vercel (Fluid Compute, so instances are reused across requests) with MongoDB Atlas through Mongoose. Sections 2 to 8 hardened security; section 9 is the first performance section. Its scope line promises that slow queries get indexes or a new shape, and that export and builder load times beat the section 1 baseline. That baseline records coverage, advisories, bundle size and Lighthouse, but no server timing at all, so the promise cannot be checked as written.

The owner names PDF export and the builder's first load as the slow spots users feel. A read only scan of the code (evidence below) found no cached reads anywhere despite `cacheComponents` being on, a session lookup that runs twice per request, a fresh Chromium for every PDF, and several reads and writes that move more data or make more trips than they need.

Constraints: nothing users see may change (the visual suite proves it); the security work of sections 2 to 8 must hold (deleted users lose access, unsharing 404s at once, cookies reach Chromium only through `renderCookieHeader`, every stored HTML read is cleaned). Lab timings on one laptop are noisy, so they can inform but not gate. The team is one engineer, so anything added must be simple to run.

## Options considered

### Option 1: Measure first, then targeted fixes in place

Add server timings to the baseline, then fix each hot path the scan found where it lives: reuse Chromium, drop the idle wait, take the database out of the proxy, merge the autosave read into its write, index the dashboard, cache only the public share read behind a live gate, and tune the pool.

**Pros**:

- Every fix has a before and after number.
- No new service, queue or store to run.
- Each slice ships and reverts on its own.

**Cons**:

- Many small changes across auth, PDF, data and caching, each with its own edge cases.
- Leaves bigger structural wins (lighter dashboard cards, a separate PDF service) for later.

### Option 2: Broad caching layer

Wrap the main reads (dashboard, builder, share) in `'use cache'` with tags, invalidated from every write path.

**Pros**:

- Largest cut in database reads per page view.

**Cons**:

- Autosave writes on every pause in typing; invalidating from a server action with `updateTag` re-renders the current route and clears the client router cache, which would fight the builder.
- Correctness depends on every write path remembering every tag, a classic stale data bug source, now with security impact (unshare must be instant).
- Does nothing for PDF export, the owner's main pain.

### Option 3: Dedicated PDF render service

Move PDF rendering to a long running worker (a Vercel Daemon or a hosted browser service) that keeps Chromium warm.

**Pros**:

- Warm browser by design, isolates memory from the web app.

**Cons**:

- New infrastructure, deploy target and failure mode for a small app.
- Fluid Compute already reuses instances, so a browser kept on `global` gets most of the win in place.
- The SSRF allowlist, bypass header and cookie rules from sections 6 and 8 would need a second home.

## Rationale

Option 1, because the forces in Context point there. The baseline has no server numbers, so measuring has to come first or no claim in this section is checkable. The owner's pain is PDF export, and its biggest cost is a cold Chromium launch per request plus a fixed idle wait, both fixable in `render-pdf.ts` without new infrastructure, since Fluid Compute keeps instances alive between requests (Option 3's main benefit, without its operating cost).

Caching is kept narrow on purpose. The share page is the one read that is public, identical for every visitor and rarely written, so it is the only one worth caching. Even there, the design avoids tag invalidation: a tiny uncached gate keeps unsharing, archiving and expiry instant on every instance, and keying the cached read by `updatedAt` means an edit simply makes a new key. That removes the "a write path forgot the tag" failure mode that sinks Option 2, at the cost of one small indexed query per visit.

The proxy fix follows the code's own stated intent (its comment says "no DB round trip"), and is safe because `getSession` and `requireUser` keep the full check. The autosave and dashboard fixes are classic query shape work: fewer trips, an index that serves both filter and sort. The pool settings reflect a serverless host where many instances share Atlas connection limits and where a hang is worse than a fast error.

## Evidence: code scan (2026-12-18)

Read only scan of `src/` on `main` at `4d314f2`. Live indexes and query plans were not checked (the Atlas tool needs sign in); index facts come from the schema files.

**Caching**

- `cacheComponents: true` in `next.config.ts`, but no `'use cache'`, `cacheTag`, `cacheLife` or `revalidateTag` anywhere in `src/`. React `cache()` only in `src/lib/auth/dal.ts` (`getSession`) and the share page (`loadSharedResume`).

**Session lookups**

- `src/proxy.ts` wraps every non API request in `auth()`, which runs the `jwt` callback, which runs `UserModel.findOne` (`src/auth.ts` around line 249). Server actions also pass through the proxy. With `getSession` in the page or action, that is at least two user lookups per request.

**Builder**

- `getActiveResume` and `resolveDefaultResumeId` call `claimAnonDraftIfPresent` (a `findOneAndUpdate`) on every load while the anon cookie exists; the cookie is never cleared after sign in.

**Autosave**

- Client debounce 800 ms. Server: zod parse of the whole section, cleaning per HTML field, then with `expectedUpdatedAt` a pre read (`service.ts` around 336) and a `findOneAndUpdate` that returns the full document although the action reads only `updatedAt`.

**Dashboard**

- `listUserResumes`: `find({ userId, archivedAt: null }).sort({ updatedAt: -1 })`, no projection, full cleaning per row. Only `userId_1` exists, so the sort runs in memory. The cards render full thumbnails, so most fields are really needed (the scan first said otherwise; checked by reading `src/app/dashboard/page.tsx`).
- `listArchivedResumes`: full documents; its caller reads five fields.

**Share page**

- `getSharedResume`: full document plus `cleanOnRead` on every visit.

**PDF export**

- `render-pdf.ts`: `puppeteer.launch` and close per request (`@sparticuz/chromium` on Vercel). `goto` with `waitUntil: "networkidle0"` (20 s cap), then `data-fit-ready` (10 s), then `pdf()` (30 s); whole render capped at 45 s. Two render slots per instance, one lease per caller.
- The export route reads the resume, then Chromium loads the print page, which reads it again with its own session check.

**Connection**

- `src/lib/db.ts`: global cached connection, `serverSelectionTimeoutMS: 5000`, `autoIndex: false`, `sanitizeFilter: true`. Pool and buffering on driver defaults (`maxPoolSize` 100, buffering on).

**Indexes declared**

- `resumes`: `userId_1`, `anonId_1`, `shareId_1` (unique, sparse), `photo_pathname_1`, `archived_ttl`, `anon_draft_ttl`.
- `users`: `email_1` (unique), `githubId_1` (unique, sparse).
- `deleteddresumeentries`, `exportleases`, `ratelimits`: owner or TTL indexes only.
