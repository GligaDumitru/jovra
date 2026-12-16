# Verify: Security, AI features · spec 0007 · updated 2026-12-16

_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones. CI has no AI credentials, so the live AI steps run on a Vercel preview or locally with `.env.local`._

## UI / manual

- [ ] Signed in, on a preview with AI configured: bullet rewrite, AI feedback, keyword gap and cover letter draft each work as before → AC-15
- [ ] Signed in, dashboard import of one PDF and one DOCX works as before → AC-13, AC-15
- [ ] Signed out builder: each of the four tools shows the translated sign in message as a link to `/login` → AC-1
- [ ] Switch the language to Español (then Français, Română): the sign in and "too many" messages are in that language → AC-12
- [ ] Cover letter: paste a job ad that asks the model to add `<img src=x onerror=alert(1)>` and generate: no alert, no broken image in the preview → AC-5, AC-8
- [ ] Rewrite a bullet that holds `R&D <5%`, accept it: the field and preview show `R&D <5%` as text → AC-6

## Commands

- [ ] Server log during the steps above shows `ai_refused` (`sign_in`, `rate_limited`) and no prompt, resume text or email → AC-1, AC-2, AC-11
- [ ] `grep -n "console.error" src/app/actions/ai.ts src/app/actions/resume-import.ts` → no matches → AC-11
- [ ] `pnpm test` → action, budget, prompt, summary, cleaning and catalog tests pass → AC-1 to AC-13
- [ ] `pnpm test:e2e` → AI tools and signed out specs pass → AC-1, AC-12, AC-15
- [ ] `pnpm baseline:compare` → no visual change; record the builder client bundle change here → AC-8, AC-15
- [ ] Spike before step 6: client import of `clean-html.ts`, `pnpm build` passes, added gzipped size ____ KB (stop at over 30 KB) → AC-8
- [ ] Preview: each builder tool finishes within its output cap with thinking off; note any cap raised → AC-4

## Owner steps

- [ ] Set a monthly budget for this project in the Vercel AI Gateway. Amount: ____ · date: ____ → AC-14

## Value sourcing checks

- [ ] The `{max}` in `bulletTooLong` and `jobDescriptionTooLong` matches `AI_BULLET_MAX_CHARS` and `AI_JOB_DESCRIPTION_MAX_CHARS`, formatted for the locale → AC-12
- [ ] After an address refusal, the account's `ai` count for the window is the same as before the call → AC-2
- [ ] Every `generateText` / `generateObject` call reads its timeout, token cap and retries from `src/lib/ai/limits.ts` → AC-4
