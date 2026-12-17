# Review, feat/security-ai-features, 2026-12-17

**Reviewed by**: Sonnet 5.5 (author on a different model)
**Scope**: 62 files, branch vs main (merge base 039c2ae), including uncommitted edits
**Verdict**: Approve with nits

## Summary

Spec 0007 is implemented faithfully. Builder AI calls need a sign in, refuse in a fixed order before any charge, and go through one shared `chargeAi` (account first, then address, with a refund). Model calls have no retries, a timeout and token caps. Output is cleaned on the server and again in the browser, and logs carry only closed event names. The uncommitted edits since the first review fix every finding that mattered, including the unmetered signed in import. What is left is minor. I ran the 14 related test files (406 tests) and they all pass.

## Status of the earlier review findings

- Major, signed in import had no rate limit: **fixed**. `importResumeAction` now calls `chargeAi("import", user.id, { account: "upload", address: "upload" })` after every free check and before the model call (`src/app/actions/resume-import.ts:138`). It shares the `upload` budget with the homepage upload, the key shape matches (`user:<id>` and `ip:<ip>`), and it returns `tooManyUploads`. Spec AC-16 records it and `resume-import.test.ts` covers it.
- Minor, cover letter may keep attacker links: **accepted and recorded** in `rationale.md` (line 112). The reasoning holds: links cannot run script after both cleaners, and the user edits the letter before sending it.
- Minor, `mark data-color` unvalidated: **fixed**. A shared `filterDataColor` (hex only) is used by both cleaners, and `hexStyleColors` now also rewrites `rgb(...)` inside `data-color`. Tests added in the allowlist, parity, server and DOM test files.
- Minor, `htmlToPlainText` decodes twice: **fixed as documentation**. A comment now states the limits and says the output is only shown as text or escaped again.
- Minor, second session read in the charge: **fixed**. `chargeAi` takes the user id from the action, so the session is never read again and the key can no longer fall back to `ip:`.
- Minor, `rgba(` dropped: **accepted and documented** in the `hexStyleColors` comment.
- Nit, `AI_NO_THINKING` comment about the Gateway: still open.
- Nit, regex built from a string in `clean-html.ts`: still open (the existing comment explains the shape but not the resulting pattern).

## Minor

### 🟡 Import reads the file before any budget applies, `src/app/actions/resume-import.ts:127`

**Problem**: In `importResumeAction`, `checkImportFile` (which includes mammoth text extraction for a DOCX) runs before `chargeAi`. `uploadCvAction` meters first, then checks the file.
**Why it matters**: A signed in account can loop the action with 4 MB DOCX files and cost CPU without ever spending budget. It is bounded by the size cap and the zip checks, and a signed in caller is a known account, so this is low risk.
**Suggested fix**: Either move the charge before the file check (accepting that a bad file spends one unit) or note the CPU cost as accepted, the way `uploadCvAction` already does in its comment.

### 🟡 Client only cleaning can differ from the server markup, `src/components/builder/clean-html.tsx:12`

**Problem**: On the server `cleanHtml` returns its input unchanged, in the browser DOMPurify rewrites it. Where the two serialisations differ (for example a literal non breaking space versus `&nbsp;`, or quote and entity forms), the hydrated HTML will not match the server HTML. This also applies to `cover-letter-preview.tsx:57` and to the print pages that Chromium renders for PDF.
**Why it matters**: React may warn about a hydration mismatch in development, and the printed text could in rare cases be re serialised after hydration. Spec 0007 accepts that the first paint is covered by the read wall, so this is about noise and PDF consistency, not safety. I did not reproduce a mismatch, so treat it as a risk to check.
**Suggested fix**: Open a resume containing `&nbsp;`, a link and a highlight in dev and watch the console, and compare one PDF before and after. If it warns, add `suppressHydrationWarning` on the two containers or document it as accepted.

### 🟡 A bullet containing `<` can lose text, `src/app/actions/ai.ts:158`

**Problem**: The rewrite output goes through `htmlToPlainText`, whose tag stripper removes anything from a `<` to the next `>`. A bullet such as "cut latency to <50ms and grew usage >20%" loses the span between them.
**Why it matters**: The comment in `rich-text.ts` documents this, but the user would see a silently altered suggestion. The safety property still holds.
**Suggested fix**: Accept and keep the note, or strip only known tag names for this one path. Add a test that pins whichever behaviour you choose.

## Nits

- ⚪ `src/lib/ai/limits.ts:30`, add a one line comment that the `google` provider key was checked through the Gateway, or the provider option may be silently ignored.
- ⚪ `src/lib/clean-html.ts:20`, write the resulting regex in a comment, since the string built version with doubled escapes is hard to read.
- ⚪ `src/lib/rich-text.ts:60`, the early exit tests `rgb(` case sensitively, while `RGB_COLOR` is case insensitive, so `RGB(1,2,3)` is skipped. Browsers write lower case, so this is cosmetic.

## Strengths

- Ordering is exactly as specified: nothing before `chargeAi` costs the caller, and an address refusal refunds the account unit at the same charge time so the refund finds the right window.
- The charge helper is now pure in its inputs (user id and bucket pair), which made reusing it for the import clean and the tests simple.
- Error handling is closed: `classifyAiError` logs only the error name and numeric status, so an `APICallError` request body (resume text, PDF bytes) never reaches the logs.
- Model output is untrusted at every sink: server `sanitizeHtml` with empty and over cap checks for letters, plain text with escape on accept for bullets, schema caps for structured output, a browser DOMPurify wall, and a guard test listing the raw HTML sinks.
- One shared allowlist, including the new `data-color` rule, with a parity test between the two cleaners.
- Contact details no longer reach the model, and `wrapUntrusted` strips split tag forms repeatedly.
- The spec, rationale and verify docs were updated with each review round, including the new AC-16.

## Test coverage

Good. Unit tests sit next to every new module (charge, errors, prompt, summarize, ai messages, allowlist, both cleaners with parity and server pass through, validations, actions, components), plus two e2e specs. The new edits are covered: import charge and refusal in `resume-import.test.ts`, the user id handoff and refund in `charge.test.ts`, `data-color` in the allowlist, sanitize, parity and DOM tests. Gaps are small: no test for a mixed `<`/`>` bullet (see the third minor) and nothing exercises hydration of `CleanHtml` against server markup.
