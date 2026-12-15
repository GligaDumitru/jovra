# 0004. Rationale: harden user HTML in place

The decision record for [index.md](index.md). `/develop` builds from `index.md`; this file explains why.

## Context

Jovra stores rich text as HTML in four places: the description of each employment, education and custom section entry, and the cover letter body. The previews render that HTML raw through `dangerouslySetInnerHTML` at four sites (`resume-preview.tsx` three times, `cover-letter-preview.tsx` once), and the same components power the builder, the dashboard, the public share page, the print pages that headless Chromium turns into PDFs (while carrying the owner's cookies), and DOCX export. Any script that survives into stored HTML runs for every viewer of a shared link and inside the export browser.

The current design cleans HTML once, when it is saved (`src/lib/sanitize-html.ts`, built on `sanitize-html`), and every reader trusts the database after that. A guard test walks the source tree and fails when a save path writes an HTML field without the sanitizer, and when a new raw HTML sink appears (basis: spec 0003, which added the tombstone path to that guard after it was found carrying unsanitized HTML). That makes the whole defence depend on one invariant holding on every save path forever, plus on the data already in the database. The sanitizer arrived on 2026‑08‑28; cover letters saved the day before were never cleaned.

The November audit listed H-9: the sanitizer allows protocol relative links (`//evil.com`, which the browser opens on another host), and the CSP still allows inline scripts (`script-src 'unsafe-inline'`). The project runs Next.js 16 with `cacheComponents` (Partial Prerendering: static page shells served from the CDN, dynamic parts streamed in). The Next.js CSP guide states that nonce based CSP is incompatible with Partial Prerendering, and its hash based alternative (`experimental.sri`) is experimental.

Description fields also have no length limit: an earlier decision, written in `src/lib/validations/resume.ts`, kept prose uncapped so the builder is not stricter than Word, with only an advisory 2,000 character counter. The cover letter body alone is capped at 20,000. Without a cap, the sanitizer and the DOCX converter's regex run on whatever fits in the 1 MB request limit.

### Findings

| #   | Finding                                                                                                 | Where                                                 | Severity             |
| --- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------- |
| F1  | Stored HTML is trusted on every read; one missed save path or old row reaches every viewer              | the three loaders in `src/lib/resume/service.ts`      | main gap             |
| F2  | Protocol relative `href` (`//`, `\\`, `/\`) passes the sanitizer (H-9)                                  | `sanitize-html` default `allowProtocolRelative: true` | low                  |
| F3  | `script-src 'unsafe-inline'` (H-9)                                                                      | `next.config.ts`                                      | low, structural      |
| F4  | Description fields uncapped                                                                             | `src/lib/validations/resume.ts`                       | low (resource use)   |
| F5  | Rows saved before 2026‑08‑28 may hold uncleaned HTML                                                    | `coverLetter.body`                                    | unknown, likely zero |
| F6  | No test feeds known bypass payloads to the sanitizer or the rendered page                               | `src/lib/sanitize-html.test.ts`                       | test gap             |
| F7  | `duplicateResume` copies HTML fields without the sanitizer, and the guard test cannot see it (a spread) | `src/lib/resume/service.ts`                           | low                  |

Checked and found safe: link entry URLs (anything not starting with `http` gets an `https://` prefix, so `javascript:` cannot survive), the accent colour (hex regex), the photo URL (trusted host check), inline styles (hex colours only), the AI import path (sanitized at create), AI writing help (goes back through the editor and a sanitized save), DOCX output (plain text runs), and plain text fields (escaped by React).

## Options considered

### Option 1: Two walls in the existing sanitizer, plus a scan and an accepted CSP risk

Keep `sanitize-html` and the save time pass. Add the same pass to the three server loaders and `duplicateResume`, with a log line when it changes anything. Fix protocol relative links in the sanitizer, cap HTML fields with a server only check in the save actions, clean old rows with a dry run first script, test with a bypass corpus at unit, render and e2e level, and record `'unsafe-inline'` as accepted risk (basis: defence in depth; sanitize on output as well as input).

**Pros**:

- Every render goes through the sanitizer by code, not by argument, which is what the scope's "Done when" asks.
- Old rows and any future save gap are harmless the moment slice 2 ships, before any data is touched.
- The tripwire turns a silent gap into a log line.
- No new dependency, service or rendering mode.

**Cons**:

- Sanitizer work on every read, including every dashboard preview.
- A sanitizer upgrade that changes output raises a burst of false alarms until the script is run again.
- The CSP still is not a script wall.

### Option 2: Save time only, made provable

Keep reads trusting the database. Run the scan once to prove stored data is clean, extend the guard test (for example to spreads like `duplicateResume`), add the corpus and the cap.

**Pros**:

- Zero read cost.
- Smallest change.

**Cons**:

- The defence still rests on a static guard that matches source text; a new path the regexes miss (the tombstone bug was exactly that) goes straight to viewers.
- The scope's "every raw HTML render goes through the sanitizer" is met only by argument.

### Option 3: Strict nonce CSP on the routes that render stored HTML

Generate a nonce in the proxy for the share, builder, print and dashboard routes and drop `'unsafe-inline'` there, keeping the static marketing pages as they are (basis: Next.js CSP guide, nonce section).

**Pros**:

- A real script wall where stored HTML is shown: even a sanitizer bypass would not run inline script.

**Cons**:

- Nonces need per request rendering, which conflicts with Partial Prerendering; those routes lose their static shells, and under `cacheComponents` this is a risky, wide change.
- Slower first paint on exactly the pages users use most.
- Does nothing for the PDF path unless the print pages also go dynamic (they already are, but the cost and risk land in the same change).

### Option 4: Hash based CSP with experimental SRI

Turn on `experimental.sri` and remove `'unsafe-inline'` (basis: Next.js CSP guide, SRI section).

**Pros**:

- Keeps static generation and the CDN.

**Cons**:

- SRI adds integrity to script files; the App Router still emits inline bootstrap scripts, so pages would likely break without `'unsafe-inline'`.
- Experimental: may change or be removed.

## Rationale

The forces are: stored HTML reaches people other than its author (share links) and a browser holding the owner's cookies (export); the current wall is a single invariant enforced by a source text guard that has already missed one path; and the rendering model (Partial Prerendering) rules out the usual CSP answer. Option 1 answers the first two directly. Cleaning on read makes the viewer's safety independent of how the HTML got into the database, which covers old rows, the duplicate path, and whatever path is added next. The tripwire keeps the save time wall honest instead of letting the read wall hide its failures. `sanitize-html` is idempotent, so running it twice costs only time, and resume text is small.

Option 2 is cheaper but keeps the failure mode the project already hit. Options 3 and 4 attack F3, which is the weakest of the findings: with both walls and the origin allowlist in place, an inline script needs a sanitizer bypass first, and the corpus is there to catch exactly that. Paying for a nonce CSP with the static shells (or betting on an experimental flag) buys a third wall at a high, certain cost against a low, uncertain risk. The owner chose to accept `'unsafe-inline'` with a written reason and a trigger to revisit it.

The smaller calls: the owner chose to rewrite protocol relative links to `https://` rather than drop the `href`, which keeps the user's link working; the rewrite runs inside the sanitizer so both walls and the script share it, and `allowProtocolRelative: false` stays as a backstop. The cap is 20,000 characters, the number the cover letter already uses and ten times the advisory counter, so the "not stricter than Word" stance holds in practice while the work per field gets a bound. The scan script reports over cap rows but never trims them: the owner decides each case, because trimming is silent data loss. `--apply` writes with timestamps off and an `updatedAt` match, so it neither renews anon drafts' 90 day clock nor overwrites an edit made during the run (basis: spec 0003, anon draft TTL on `updatedAt`). The tripwire reuses `logSecurityEvent` rather than adding a metrics dependency, and logs paths only, never content. The test depth (unit corpus, rendered previews, one e2e that writes straight to the database) is chosen so each wall is proven on its own: the e2e bypasses the save path on purpose.

## References

**Project sources**:

- `AGENTS.md`: "run user HTML through `src/lib/sanitize-html.ts` before storing"; Server Actions and Zod conventions; four language catalogs.
- `src/lib/sanitize-html.ts` and `src/lib/sanitize-html.guard.test.ts`: the current save time wall and its guard.
- `next.config.ts`: the CSP and its existing comment on why it cannot be nonce strict.
- Spec 0003: entry caps and their message path (`invalidInputError`), anon draft TTL on `updatedAt`, the `scripts/db` dry run first pattern, and the tombstone sanitizer gap.
- Next.js bundled docs, `node_modules/next/dist/docs/app/guides/content-security-policy.md`: nonces versus Partial Prerendering, and the experimental SRI section.
- Security audit of 2026‑11 (H-9).

**Practices & standards**:

- Defence in depth: sanitize on output as well as input.
- OWASP XSS filter evasion patterns (the basis of the bypass corpus).
- Allowlist sanitization over blocklists.
- Dry run first data migrations with optimistic concurrency (match on the value read).
