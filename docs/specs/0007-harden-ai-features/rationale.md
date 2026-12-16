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
- **Both (chosen).** Pros: two walls, matching spec 0004's "clean on save and on read". Cons: `sanitize-html` ships to the client, and previews spend time cleaning.

For the preview cleaner, `sanitize-html` was picked over DOMPurify because the previews also render on the server (print pages, share page, homepage), where there is no DOM; spec 0004 already moved off `isomorphic-dompurify` because jsdom broke production bundling. One shared allowlist in `clean-html.ts` keeps the server and the previews in step. A cross check on 2026-12-16 flagged that `sanitize-html` pulls in `postcss`, which has Node only imports, so the preview wall became the last build step, behind a spike that measures the client build and bundle; once AC-5 and AC-6 clean AI output on the server, this wall guards only future paths, so it can wait for that evidence.

### Cross check (2026-12-16)

An independent read on another model found 12 gaps, all applied: one error classifier (`classifyAiError`) instead of an unspecified "abort maps to timeout"; the rewrite is one line (newlines collapse); the UI error state and sign in link shape; skip the address charge when the address is unknown; one `chargeAi` helper; removing `links` and `contactLine` from the summary type; the exact `wrapUntrusted` regex repeated until nothing changes; tag echo in the rewrite; "renders the same" instead of "unchanged"; `<CleanHtml>` for hooks inside loops and inline cleaning in the server rendered cover letter preview; named limit constants plus Gemini thinking tokens counting toward the cap; `{max}` formatting and who writes the translations.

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

## Rationale

The common thread is that model output and model cost were trusted in places where everything else in this app is checked. The fix follows the patterns the earlier sections already set rather than inventing new ones: one fixed order of checks before anything expensive (spec 0006's `runExport`), two cleaning walls for HTML (spec 0004), closed log events (specs 0005 and 0006), translated messages through a server helper (spec 0005's `getUploadMessages`), and per account plus per address budgets (spec 0002 and `uploadCvAction`).

Requiring sign in was the owner's choice over a lower anonymous budget. It costs signed out visitors a feature, but it ties every paid call to an account and makes the per address ceiling a backstop rather than the only limit. Cleaning in both places costs some client bundle size; the alternative, trusting every future builder path to clean before it sets state, is exactly the gap that produced F1.

No retries and a 30 second timeout trade a little friendliness for a hard link between one charge and one call. With the Gateway budget on top, the worst case cost of abuse is bounded by settings the owner controls.
