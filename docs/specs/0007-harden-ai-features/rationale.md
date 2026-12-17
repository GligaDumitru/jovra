# 0007. Harden the AI features in place: rationale

## Context

Jovra calls one model (`google/gemini-2.5-flash` through the Vercel AI Gateway, `src/lib/ai/client.ts`) from six Server Actions: four builder tools in `src/app/actions/ai.ts` and two import paths in `src/app/actions/resume-import.ts`. Server Actions are public endpoints: anyone can call them with any arguments, not only through the UI. Each call costs money, sends user data to an outside provider, and returns text that the app shows to the user.

The import paths were hardened in spec 0005 (file checks first, output clamped and sanitized before it is stored). The builder tools were not reviewed beyond a per caller rate limit and input length caps. Two app parts render HTML raw: `resume-preview.tsx` and `cover-letter-preview.tsx` use `dangerouslySetInnerHTML`, and they trust that stored HTML was cleaned on save and read (spec 0004). Unsaved values typed or generated in the builder skip both of those walls.

The model reads text the user did not write: a job ad pasted from another site, and for import a document that may come from anywhere. That text can hold instructions aimed at the model (prompt injection). The model's answer has to be treated as untrusted input like any other.

### Findings (read from the code on 2026-12-16)

- **F1, script through model output.** `generateCoverLetterAction` returns model HTML as is; `cover-letter-shell.tsx` puts it in state and `cover-letter-preview.tsx:56` renders it raw before any save. A job ad that tells the model to emit `<img src=x onerror=…>` runs script in the user's session. The bullet rewrite returns plain text that `acceptSuggestion` writes into a rich text field, which `resume-preview.tsx` also renders raw.
- **F2, personal data in logs.** All six actions `console.error(error)`. The AI SDK's `APICallError` carries `requestBodyValues`, the full request: resume summary with email and phone, the job ad, and for a PDF import the file bytes. Vercel keeps these logs.
- **F3, unbounded cost per call.** The builder calls set no `maxOutputTokens`, no timeout, and keep the default `maxRetries` of 2, so one rate limit unit can buy three billed calls of any length.
- **F4, signed out spend.** All four builder tools work for signed out visitors, keyed on the address only; signed in budgets are per account, and a new account is a new budget, with no ceiling per address.
- **F5, more data than needed.** Every builder call sends email, phone, location and link URLs in `contactLine`; none of the tools uses them.
- **F6, charged for nothing.** The rate limit is charged before the "not configured", empty input and missing resume checks.
- **F7, messages.** Builder AI messages are hardcoded English; the "not configured" one shows users `AI_GATEWAY_API_KEY` and `docs/REBUILD_BACKLOG.md`.
- **F8, unbounded strings.** Critique feedback, suggestions and keywords have list caps but no length caps.
- **F9, no trail.** AI refusals and failures leave no searchable log line (the `ai` bucket is not a security bucket).

## Options considered

### Signed out access (F4)

- **Keep, with a lower separate budget per address** (like `export-anon` in spec 0006). Pros: no visible change. Cons: addresses are shared and cheap to rotate; it keeps a free AI path open to anyone.
- **Require sign in (chosen).** Pros: every call is tied to an account; simplest to reason about; removes the cheapest abuse path. Cons: a visible change for signed out visitors.
- **Keep as is.** Pros: nothing to build. Cons: leaves F4 open.

### Model output (F1)

- **Clean on the server only.** Pros: one place, small change. Cons: any future path that puts unsaved HTML in builder state is unprotected.
- **Clean in the previews only.** Pros: covers every source of HTML. Cons: the action still hands raw HTML to the client, and anything else that reads it is exposed.
- **Both (chosen).** Pros: two walls, matching spec 0004's "clean on save and on read". Cons: a cleaner ships to the client (DOMPurify, see _Preview cleaner size_), and previews spend time cleaning.

For the preview cleaner, `sanitize-html` was picked over DOMPurify because the previews also render on the server (print pages, share page, homepage), where there is no DOM; spec 0004 already moved off `isomorphic-dompurify` because jsdom broke production bundling. One shared allowlist in `clean-html.ts` keeps the server and the previews in step. A cross check on 2026-12-16 flagged that `sanitize-html` pulls in `postcss`, which has Node only imports, so the preview wall became the last build step, behind a spike that measures the client build and bundle; once AC-5 and AC-6 clean AI output on the server, this wall guards only future paths, so it can wait for that evidence. The spike then measured 64.4 KB gzipped; see _Preview cleaner size_ below for what replaced it.

### Preview cleaner size (decided 2026-12-16)

The spike built fine but added 64.4 KB gzipped to the builder's client chunks (604.1 → 668.5 KB; the new chunk with `sanitize-html` and `postcss` was 73.5 KB), more than twice the 30 KB limit. Every input that reaches the previews today is already cleaned or escaped (AC-5, AC-6, the spec 0004 read wall, and Tiptap's schema), so the wall guards future paths only.

- **DOMPurify in the browser, `sanitize-html` on the server, one shared allowlist (chosen).** Pros: keeps the second wall where HTML becomes live DOM, for about 9 KB; DOMPurify is the most used browser HTML cleaner and uses the browser's own parser, so it cleans what the browser will actually build. The jsdom problem from spec 0004 does not apply, since the plain `dompurify` package in the browser never loads jsdom. Cons: two cleaners and one small hook for the per tag rules DOMPurify lacks; a parity test keeps them in step. Server renders get no third pass, which is fine because their data comes through `sanitizeStoredResume`.
- **Drop the preview wall**, with a test that fails if `dangerouslySetInnerHTML` appears outside the two preview files. Pros: 0 KB, simplest. Cons: no second wall in the browser; the next path that puts unsaved HTML in builder state is exposed until someone notices. Runner up.
- **Accept 64.4 KB.** Pros: one cleaner, one config. Cons: about 11% more for every builder visit, to guard paths that do not exist yet.
- **DOMPurify for parsing only, with our own walk over the nodes** (raised by the cross check). Pros: the rules are written once as data. Cons: about 30 more lines we own; the hook plus the parity test already keep the cleaners in step. Not chosen.
- **Browser Sanitizer API (`Element.setHTML`).** Pros: 0 KB, built in. Cons: not in every browser the app supports yet. Kept as a follow up.

### One style rule for both cleaners (decided 2026-12-16)

While building step 6, `/develop` ran the parity style fixtures through `sanitize-html` and found it does not follow the rules the spec gave `filterStyle`. Its CSS parser (`postcss`) treats property names as case sensitive (`COLOR` is dropped), keeps `!important` when the value passes, keeps every repeat of a property, and strips comments, then keeps what is left. So the spec asked for two things that cannot both hold: `filterStyle` with those rules, and parity with an unchanged server.

- **One shared filter (chosen).** `sanitize-html` calls `filterStyle` in `transformTags` for `span` and `mark`, which it runs before its own style check (checked by a probe), so both cleaners apply the same function and match by design, not only on the fixtures the test lists. Pros: one rule written once; the stricter rules (`!important`, comments, repeats) now hold on the server too. Cons: server output changes for four inputs, none of which an editor produces; a stored row holding one is cleaned again on read and logged, which spec 0004's read wall already handles.
- **Make `filterStyle` copy `sanitize-html`.** Pros: no server change. Cons: a hand written copy of how `postcss` reads CSS (comments anywhere, escapes, quotes) matches only where the test looks; edge cases could still differ. Runner up.
- **List the four as accepted differences.** Pros: least work. Cons: the parity guard checks less, and the browser would be stricter than the server for no recorded reason.

A cross check on another model found the design sound and 9 open points, all applied: validity before repeats (the first valid pair wins); `filterStyle` lowercases the tag; the exact `transformTags` contract (keep other attributes, no empty `style`); one `HEX_COLOR` check replacing the drop list; a fifth changed input (`/*;*/color:#f00`) and the rules for pieces with no `:` and for value case; no `g` flag on `HEX_COLOR`; more parity fixtures (`mark`, hostile `data-color`, duplicate and empty `style`, uppercase tags); an idempotence test and one `db:stored-html` scan before deploy; `mark` coverage in the server tests.

### Cross check (2026-12-16)

An independent read on another model found 12 gaps, all applied: one error classifier (`classifyAiError`) instead of an unspecified "abort maps to timeout"; the rewrite is one line (newlines collapse); the UI error state and sign in link shape; skip the address charge when the address is unknown; one `chargeAi` helper; removing `links` and `contactLine` from the summary type; the exact `wrapUntrusted` regex repeated until nothing changes; tag echo in the rewrite; "renders the same" instead of "unchanged"; `<CleanHtml>` for hooks inside loops and inline cleaning in the server rendered cover letter preview; named limit constants plus Gemini thinking tokens counting toward the cap; `{max}` formatting and who writes the translations.

### Cross check of the DOMPurify change (2026-12-16)

A second read on another model found 8 gaps, all applied: the first paint is covered by the read wall, not the browser wall (stated, accepted); DOMPurify's `aria-*` default and the exact config; the hook runs before the link check (pinned by a test); the exact link regex with a two slash backstop; a pure `filterStyle`; DOMPurify's stricter removal of tag content kept as accepted differences; how the parity test loads `sanitize-html.ts`; a private DOMPurify instance so hot reload cannot stack hooks.

### Overall ceiling (F3)

- **AI Gateway budget (chosen).** Pros: no code, enforced at the provider, covers every path. Cons: a dashboard setting outside the repo, so it is recorded in `verify.md` rather than tested.
- **App level daily counter.** Pros: visible in code and tests. Cons: another counter to tune; duplicates what the Gateway already offers.
- **None.** Cons: per caller limits multiply by the number of accounts.

### Per caller budget

- **20 per hour per account plus 60 per hour per address (chosen).** Making new accounts from one place no longer mints fresh budget, the same idea `uploadCvAction` already uses.
- **Add a daily cap per account.** Cons: does nothing against many accounts.
- **Keep 20 per hour per account only.** Cons: the Gateway budget becomes the only stop for account farming.

### One call

- **Output cap, 30 s timeout, no retries (chosen).** One charge is one paid call; the user can click again.
- **One retry.** Cons: a charge can buy two calls.
- **Output cap only.** Cons: a hung provider holds a function for the full duration.

### Refunds

- **Check before charging, keep the charge on model failure (chosen).** Same rule as a failed render in spec 0006: the provider did work. Moving the cheap checks before the charge removes the need for most refunds.
- **Also refund provider failures.** Cons: a caller who can cause failures spends model time for free.

### Logging (F2, F9)

- **Closed security events (chosen)**, the same pattern as `export_failed` in spec 0006: a fixed set of fields that cannot hold personal data.
- **Error name only, no event.** Cons: not searchable with the other events.

### Prompt injection

- **Delimit untrusted text and label it as data (chosen).** Cheap; lowers the success rate of injection. Not a guarantee, so output cleaning stays the real defense.
- **Leave prompts.** Cons: gives up an easy layer.

### Data sent (F5)

- **Name only, drop contact details (chosen).** None of the four tools needs them; the cover letter header comes from the resume, not the model.
- **Drop email and phone only.** Cons: location and links still go out for little gain.

### Review follow ups (2026-12-17)

The fresh model review (`docs/reviews/2026-12-17-feat-security-ai-features.md`) found one major gap and five minor points. The owner decided each:

- **Signed in import budget (AC-16).** AC-13 had kept the import budgets as they were, which left `importResumeAction` as the one paid AI call with no budget. Options: the `upload` buckets (chosen), or the builder's `ai` buckets through `chargeAi`. The `upload` buckets won because the homepage upload runs the same extraction and already uses them (20 per hour per account and per address), the message `tooManyUploads` already exists in four languages, and import is roughly ten times the cost of a builder call, so sharing the builder budget (and its 60 per hour address cap) would let imports eat the builder tools' room at a higher ceiling. `chargeAi` gains a bucket pair so the order, refund and logging are written once.
- **File check before the import charge (AC-16, second review).** The reviewer noted that `checkImportFile` (mammoth on a DOCX) runs before the charge, so a signed in caller can loop bad files for free CPU. Options: charge first, as `uploadCvAction` does, or accept the cost. Charging first was built and then dropped: the cost is small (most bad files stop at the type, size or signature check; only a DOCX is unpacked, within the size cap and zip checks; no model call; a known account), it broke the rule that a refusal before the charge is free, and in CI, which has no AI credentials, the "AI not configured" check would have hidden the file check from the import e2e test. Accepted and noted in the action.
- **User id passed into the charge (AC-2).** `chargeAi` used to read the session a second time; if the session ended in between, the account charge fell onto an `ip:` key. Passing `user.id` from the check removes the second read.
- **`data-color` value rule (AC-8).** Options: hex only (chosen), or drop the attribute. Hex only keeps Tiptap's highlight output unchanged and makes every allowed attribute carry a value rule; dropping it would change every stored highlight on its next read.
- **Model written links in the cover letter.** Options: keep and record (chosen), or strip `<a>` from drafts. Kept: links cannot run script after the two cleaners, the user edits the letter before sending it, and real links are useful. Recorded in Consequences.
- **Double decode in `htmlToPlainText` and `rgba(` in `hexStyleColors`.** Both accepted with a pinning test, since neither reaches the page as HTML and the pickers give opaque hex.

## Rationale

The common thread is that model output and model cost were trusted in places where everything else in this app is checked. The fix follows the patterns the earlier sections already set rather than inventing new ones: one fixed order of checks before anything expensive (spec 0006's `runExport`), two cleaning walls for HTML (spec 0004), closed log events (specs 0005 and 0006), translated messages through a server helper (spec 0005's `getUploadMessages`), and per account plus per address budgets (spec 0002 and `uploadCvAction`).

Requiring sign in was the owner's choice over a lower anonymous budget. It costs signed out visitors a feature, but it ties every paid call to an account and makes the per address ceiling a backstop rather than the only limit. Cleaning in both places costs some client bundle size; the alternative, trusting every future builder path to clean before it sets state, is exactly the gap that produced F1.

No retries and a 30 second timeout trade a little friendliness for a hard link between one charge and one call. With the Gateway budget on top, the worst case cost of abuse is bounded by settings the owner controls.
