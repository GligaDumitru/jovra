# Verify: Security, user HTML · spec 0004 · updated 2026-12-15

_Steps derived from spec 0004 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

- [ ] In the builder, add a link to an employment description whose address is `//example.com`, wait for the save, reload → the link points to `https://example.com` and its text is unchanged → AC-1
- [ ] Add links to `https://ok.com`, `mailto:a@b.co` and `/about` → each is kept exactly as typed → AC-1
- [ ] Write a dirty description straight into a resume in the database (an `img onerror` and a `javascript:` link), turn sharing on, open `/r/<shareId>` → no alert, `window.__xss` stays undefined, the `javascript:` link keeps its text with no `href` → AC-2, AC-8
- [ ] Open the same dirty resume in the builder, the cover letter builder, the dashboard, the share preview image and a PDF and DOCX export → none shows the raw payload → AC-2
- [ ] On the dashboard, duplicate the dirty resume → the copy's stored description is clean in the database → AC-2
- [ ] Watch the server log while opening the dirty resume twice → one `stored_html_changed` line with the resume id, the loader name and field paths only (no HTML, no text); reopening logs nothing more; a clean resume logs nothing → AC-3
- [ ] Paste a 20,001 character description into an employment entry → no inline error in the form; the save toast says "This text is too long. Keep it under 20,000 characters."; nothing is saved → AC-4
- [ ] Switch the locale to es, fr and ro and repeat → the message is translated and the number is formatted for that locale → AC-4
- [ ] A description of exactly 20,000 characters saves; a cover letter body of 20,001 is refused the same way → AC-4
- [ ] Delete an entry with a description over 20,000 characters → the delete still works, and no undo record is kept for it → AC-4

## Commands

- [ ] `pnpm db:stored-html` against `jovra_preprod` → prints totals, then `<resumeId> <path>` lines and `<resumeId> <path> <length>` lines, no content; changes nothing; exits 0 → AC-5
- [ ] `pnpm db:stored-html --apply` (from the same commit as the dry run) → cleans only the listed fields, `updatedAt` stays the same, over cap fields untouched; a second dry run lists no changed fields → AC-5
- [ ] `pnpm vitest run src/lib/sanitize-html.test.ts` → every bypass corpus payload passes the structural checks and is stable on a second pass → AC-1, AC-6
- [ ] `pnpm vitest run src/components/builder/preview-stored-html.test.tsx` → both previews render every sanitized payload with no forbidden tag, handler or unsafe link → AC-7
- [ ] `pnpm test:e2e e2e/stored-html.spec.ts` → passes → AC-8
- [ ] `grep -n "0004" next.config.ts` → the CSP comment points to spec 0004; the CSP header value is unchanged → AC-9
- [ ] `pnpm test`, `pnpm test:e2e`, `pnpm vitest run src/lib/sanitize-html.guard.test.ts`, `pnpm baseline:compare` → all pass, 0 fail in the baseline compare → AC-10

## Value sourcing

- [ ] Rewritten link target: store `\\example.com/a` and `/\example.com/a` → both render as `https://example.com/a`
- [ ] Tripwire paths: put a dirty description in the third custom section item → the log names `customSections.0.items.2.description`
- [ ] Logged once: the same dirty resume read by builder and dashboard in one server process → one line; after a server restart → one more line
- [ ] Refusal `{max}`: in `fr`, the number reads with a French thousands separator
- [ ] Script concurrency guard: edit a resume between the dry run read and the write → `--apply` lists it as skipped and leaves it alone
- [ ] Script length: an over cap field reports its exact `length`

## Acceptance criteria coverage

- AC-1: builder link steps, sanitizer unit test, value sourcing link step
- AC-2: share page and other surfaces, duplicate step
- AC-3: server log step, tripwire value sourcing steps
- AC-4: the four cap steps, `{max}` step
- AC-5: the two script commands, concurrency and length steps
- AC-6: sanitizer unit test
- AC-7: preview render test
- AC-8: share page step, e2e spec
- AC-9: CSP comment check
- AC-10: full suites, guard test and baseline compare
