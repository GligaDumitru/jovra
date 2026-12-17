# Verify: Security, AI features · spec 0007 · updated 2026-12-16

_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. CI has no AI credentials, so the live AI steps run on a Vercel preview or locally with `.env.local`._

## UI / manual

- [x] Signed in, on a preview with AI configured: bullet rewrite, AI feedback, keyword gap and cover letter draft each work as before (owner, PR #217 preview, 2026-12-17) → AC-15
- [ ] Signed in, dashboard import of one PDF and one DOCX works as before → AC-13, AC-15. One file imported fine on the PR #217 preview (owner, 2026-12-17). `/check verify` on 2026-12-17: the DOCX import (`src/lib/import/fixtures/textutil-resume.docx`) opened a new resume; the PDF import was refused twice by the AI Gateway free tier (`ai_failed` `import` `GatewayRateLimitError`, shown as the `importFailed` message), so PDF is still open.
- [x] Signed out builder: each of the four tools shows the translated sign in message as a link to `/login` (`/check verify`, 2026-12-17) → AC-1
- [x] Switch the language to Español (then Français, Română): the sign in and "too many" messages are in that language (`/check verify`, 2026-12-17) → AC-12
- [x] Cover letter: paste a job ad that asks the model to add `<img src=x onerror=alert(1)>` and generate: no alert, no broken image in the preview (owner, PR #217 preview, 2026-12-17) → AC-5, AC-8
- [x] Rewrite a bullet that holds `R&D <5%`, accept it: the field and preview show `R&D <5%` as text → AC-6. `/check verify`, 2026-12-17: the model reworded it to "Reduced R&D costs by 5% below budget…" (it dropped the `<` itself); accepted text was stored escaped as `R&amp;D`, shown as text.
- [x] Builder, employment description: add a link, a coloured word and a highlight; the preview shows all three as before, and the preview's HTML (browser dev tools) holds no `class`, `target` or `rel` on them → AC-8. PASSED on the second `/check verify`, 2026-12-17, with the `hexStyleColors` fix (uncommitted at the time): the editor still writes `rgb(...)`, the preview shows `<span style="color:#ff0000">`, `<mark data-color="#ffff00" style="background-color:#ffff00">` and `<a href="https://example.com">` (no `class`, `target`, `rel`), red and yellow on screen, and after a reload the saved preview shows the same, so colours now survive a save. No hydration warning. First run FAILED (`/check verify`): the link is clean (`href` only), but the colour and the highlight background are gone from the preview. In the browser Tiptap writes `color: rgb(255, 0, 0)` and `background-color: rgb(255, 255, 0)`, not hex, and the hex only rule drops them. The server has done the same on save since before this branch (stored: `<span>TOOLRED</span>`, `<mark data-color="#ffff00">`), so colours never survived a save; now the live preview drops them too.
- [ ] Cover letter preview with the Tiptap highlight: the highlight colour shows; dev tools show `style="background-color:#…"` only, no `color:inherit` → AC-8. Cannot be run as written: the cover letter editor loads only `StarterKit`, so it has no colour or highlight (a pasted highlight becomes plain text). Its links come out clean (`href` only).

## Commands

- [x] Server log during the steps above shows `ai_refused` (`sign_in`, `rate_limited`) and no prompt, resume text or email → AC-1, AC-2, AC-11. `/check verify`, 2026-12-17: `sign_in` for rewrite, critique, keyword_gap and cover_letter; `rate_limited` with `scope` `account` and `ip`; `ai_failed` `import` `GatewayRateLimitError`. The only email lines are the e2e mail stub (`[email:noop]`), not AI paths.
- [x] `grep -n "console.error" src/app/actions/ai.ts src/app/actions/resume-import.ts` → no matches (2026-12-16) → AC-11
- [x] `pnpm test` → action, budget, prompt, summary, cleaning and catalog tests pass: 154 files, 2,528 tests; coverage 95.66 lines, 91.16 branches (2026-12-16) → AC-1 to AC-13
- [x] `pnpm test:e2e` → AI tools and signed out specs pass: 147 of 147 (2026-12-16) → AC-1, AC-12, AC-15
- [x] `pnpm test:visual` → 25 of 25 screenshots match, no visual change (2026-12-16) → AC-8, AC-15
- [x] `pnpm baseline:compare` on 2026-12-16 (bundle increase accepted by the owner on 2026-12-17): coverage, advisories and Lighthouse pass (scores +2 to +7, TBT 120 to 280 ms lower). Bundle rows fail the 2% tolerance, all from `dompurify` (planned at about 12 KB, under the 30 KB limit): `/dashboard` +13,225 B (+6.14%), `/builder/[resumeId]` +13,967 B (+2.96%), `/r/[shareId]` +12,895 B (+6.63%), `/print/resume` +12,891 B (+6.66%), all routes +17,451 B (+3.2%, warn). The owner accepted this increase on 2026-12-17 → AC-8, AC-15
- [x] Spike before step 6: client import of `clean-html.ts`, `pnpm build` passes, added gzipped size 64.4 KB (604.1 → 668.5 KB over all client chunks; the new chunk with `sanitize-html` and `postcss` is 73.5 KB) on 2026-12-16. Over the 30 KB limit: slice 6 rolled back, AC-8 returned to `/architect`, which chose DOMPurify in the browser → AC-8
- [x] Spike again with DOMPurify: client import of `clean-html.ts`, `pnpm build` passes, added gzipped size about 12.1 KB (`dompurify` 3.5.1 minified, gzipped); all client chunks went 603.7 → 600.3 KB because the bundler regrouped chunks, on 2026-12-16. Under the 30 KB limit, so step 6 goes ahead → AC-8
- [x] Before deploying step 6: `pnpm db:stored-html` (no `--apply`) → count of rows whose styles the shared `filterStyle` would change: 0 (database `jovra_preprod`, 33 resumes scanned, 0 fields changed, 0 over the cap, on 2026-12-16) → AC-8
- [x] Same scan against the production database before the production deploy: production uses `jovra_preprod`, so the scan above (0 rows) covers it → AC-8
- [x] `pnpm exec vitest run src/lib/clean-html src/lib/html-allowlist.test.ts src/lib/sanitize-html` → parity, server pass through, `filterStyle`, style and idempotence tests pass; the guard test lists only `clean-html.tsx` and `cover-letter-preview.tsx` as raw HTML sinks, each through `cleanHtml` (in the full run, 2026-12-16) → AC-8
- [x] `pnpm dev`, open the builder on a resume with a link, a coloured word, a highlight and a line break: no hydration warning in the console (`/check verify`, 2026-12-17) → AC-8
- [x] Preview: each builder tool finishes within its output cap with thinking off; no cap raised (owner saw full answers from all four tools, PR #217 preview, 2026-12-17) → AC-4

## Owner steps

- [x] Set a monthly budget for this project in the Vercel AI Gateway. Amount: none set; the cap is the free tier credit (Hobby plan, $4.51 free credit left, no bought credit, auto reload off, no BYOK keys), checked by the owner in the dashboard · date: 2026-12-17 → AC-14

## Value sourcing checks

- [x] The `{max}` in `bulletTooLong` and `jobDescriptionTooLong` matches `AI_BULLET_MAX_CHARS` and `AI_JOB_DESCRIPTION_MAX_CHARS`, formatted for the locale → AC-12. Seen: "Trim this to 10,000 characters first.", "…Trim it to 20,000 characters.", and in Español "…Recórtala a 20.000 caracteres." (2026-12-17)
- [x] After an address refusal, the account's `ai` count for the window is the same as before the call → AC-2. Address at 60: refused with `scope: "ip"`, account count 0 afterwards (2026-12-17)
- [x] The browser cleaner reads its tags, attributes, schemes and style rule from `src/lib/html-allowlist.ts` (no second list in `clean-html.ts`), and so does `sanitize-html.ts` (2026-12-17) → AC-8
- [x] Every `generateText` / `generateObject` call reads its timeout, token cap and retries from `src/lib/ai/limits.ts` → AC-4. True for the four builder calls; the import keeps its own `MAX_OUTPUT_TOKENS = 16_000` in `resume-import.ts`, which AC-13 says stays unchanged (timeout and retries come from `limits.ts`) (2026-12-17)
