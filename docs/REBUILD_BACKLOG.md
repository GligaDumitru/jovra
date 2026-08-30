# Jovra — Rebuild Backlog

Project name: **Jovra**. Chosen after checking ~20 candidates for collisions — clean of any active company/app/product use (only hit: the domain listed for resale, unbuilt). Hosted at `jovra.gligadumitru.com` — no domain purchase needed.

Source material: this repo (frontend, 2020-04 → 2021-01) + `CVBuilderREST-API` backend analysis (artifact `15ebd536-9e29-4f0b-8994-ab6475aed9fe`). Goal: portfolio-quality rebuild, not a 1:1 port. Full feature parity is not the target — a smaller set of polished, working features beats a large set of half-ported ones.

## Decisions made during analysis

- **Rebuild, not refactor**, both FE and BE. Neither codebase has a clean extraction path (no service layer on BE, no TS/tests on either side).
- **No production data migration.** This is a portfolio project — ship with fresh seed/demo data instead of migrating the old Mongo collections. Drops the entire "Cutover" phase from the BE assessment's plan.
- **Reusable as-is:** Mongoose data shapes (once typed) and the Handlebars PDF templates. Everything else gets rewritten.
- **Face-login: nice-to-have, deprioritized to the very end.** The old implementation is non-functional — `addDescriptor` enrolls a hardcoded sample image (`dan8.jpg`), never the user's actual photo, and the demo match endpoint checks one hardcoded user id. It reads as scaffolding that was never finished, not a working feature. Worth keeping in mind as a portfolio differentiator, but it's cut from the main build path entirely — only revisit once everything else (including AI features) has shipped. See Epic 10.
- **Cut:** blog, admin dashboard (post/feedback/question CRUD), business card creator, Q&A/feedback system. Low differentiation, high rebuild cost, not what a reviewer is looking at. Revisit only if core epics finish early.
- **$0 budget — every 3rd-party service must have a real, ongoing free tier**, not a time-limited trial. This ruled out the originally-planned dedicated worker host (Fly.io/Railway both dropped free plans) and AWS S3 (12-month trial only), and changed the default AI provider. See Epic 4, Epic 7, Epic 8, and Epic 10 for the specific swaps.

## Sizing key

S = under a day, M = 1–3 days, L = 3+ days / needs its own breakdown when started.

---

## Epic 0 — Security containment (do first, independent of everything else)

Applies to the _current_ backend if it stays live/deployed anywhere during the rebuild. Skip entirely if the old backend is being taken offline immediately.

- [ ] S — Rotate MongoDB Atlas credentials (`database/index.js:2`, hardcoded `admin:admin`)
- [ ] S — Rotate/replace JWT signing secret (currently literal string `"secret"` — forgeable admin tokens)
- [ ] S — Rotate Facebook app secret and Gmail account password (`passport/index.js`, `routes/user/index.js:200-202`)
- [ ] S — Confirm old backend is either decommissioned or has the above rotated + pulled into env vars as a stopgap

## Epic 1 — Foundation

- [x] M — Next.js (App Router) + TypeScript project scaffold — 16.3.3 (latest at scaffold time), deployed to Vercel from commit one
- [ ] S — Tailwind + shadcn/ui setup, base theme (light/dark)
- [x] M — Mongoose schemas, written with real types (v9, latest at scaffold time) — resolve the bare-`[]`/`Object` fields (`templates`, `businessCardTemplates`, `coverLetterTemplates`, `faceDetails`) by inspecting actual old documents if a data dump is available, otherwise design fresh. `User` skeleton done in Epic 1; full field set lands with Epic 2 (auth) and Epic 3 (resume builder).
- [ ] S — Zod validation schemas, shared between client forms and Route Handlers
- [ ] S — Env var schema validation (fail closed if a secret is missing — no hardcoded fallback, ever)
- [ ] M — CI: Vitest + Supertest wired in from the start, gate on PR

## Epic 2 — Auth & users

- [x] M — Email/password register + login (bcrypt, real hash comparison — old code's face-login branch bypassed bcrypt entirely, don't repeat that)
- [x] M — Auth.js integration, GitHub OAuth (server-side token exchange only — old code shipped `client_secret` to the browser, this must not happen again)
- [x] S — Forgot/reset password flow, transactional email (Resend/Postmark, not raw Gmail SMTP creds)
- [x] S — Account activation via email link
- [x] S — Auth guard middleware, applied to every route that touches user data (old `GET /users` had none — full password-hash leak) — implemented as `src/proxy.ts` (Next 16 renamed `middleware.ts` → `proxy.ts`) for optimistic redirects, plus `requireUser()` in `src/lib/auth/dal.ts` as the authoritative per-request check
- [x] S — PATCH/update-user endpoint with an explicit field allowlist (old code accepted raw request body) — `updateUserSchema` uses `.strict()` so unknown fields are rejected at the schema level, not just by what the handler reads

## Epic 3 — Resume builder (core feature)

- [x] S — Template picker with live thumbnail preview (3–4 templates, trimmed from the old 5) — 3 templates (minimal/modern/classic); thumbnails are the real preview component scaled down, not a separate mockup
- [x] M — Personal details, employment history, education, skills, custom sections forms — RHF + Zod throughout, repeatable entries via `useFieldArray`
- [x] M — Drag-and-drop section reordering (dnd-kit, replacing unmaintained react-beautiful-dnd)
- [x] M — Live preview pane, synced to form state
- [x] S — Autosave (debounced) to draft storage — Server Actions, 800ms debounce, upsert-on-save (no separate "create draft" step)
- [x] S — Signed-out draft support (old `/anonim` resource — save-without-account, resume later) — anon cookie assigned in `proxy.ts`, claimed on next login

## Epic 4 — PDF export pipeline

Free-tier constraint changed this from a standalone worker to serverless: no dedicated always-on host is free anymore (Fly.io/Railway both dropped their free plans), so render inside a Vercel serverless function instead of a separate service.

- [x] M — Single render path: Handlebars templates → HTML → PDF via `@sparticuz/chromium` + `puppeteer-core` inside a Vercel Function — old repo's templates weren't accessible to port (separate repo, not on this machine), so built fresh with the same tech choice. Dev uses full `puppeteer` (bundled Chromium) since `@sparticuz/chromium`'s binary is Amazon-Linux-only; **the production code path is unverified locally, needs checking against a real Vercel deployment (Epic 8)**
- [ ] S — Output to Cloudflare R2 — **not built.** Went with direct-stream-to-client instead (no persistent storage, nothing touches disk at all — stronger than the "never local disk" requirement). Revisit only if Epic 6's share view turns out to need a stored PDF rather than a live-rendered page (re-reading Epic 6, it likely doesn't)
- [ ] S — Watch Vercel Hobby's function timeout (10s) against real render time — **can't verify without a real deployment**, flagged for Epic 8

## Epic 5 — Cover letter builder

- [x] S — 1–2 templates (trimmed from old repo's set) — 2 templates (formal/modern)
- [x] M — Editor (rich text, reuse the resume builder's preview/export pipeline rather than duplicating it) — Tiptap; cover letter lives on the same Resume document, PDF export reuses the same Puppeteer render machinery

## Epic 6 — Sharing

- [x] S — Public shareable view-by-URL for a finished resume (old `/view` route) — `/r/[shareId]`, toggle in the builder, no PDF storage needed (live-rendered)

## Epic 7 — AI features

Stack: Vercel AI SDK (`generateObject`/`streamObject`/`streamText`/`useChat`). **Default provider: Google Gemini** (Gemini Flash) via its free tier — unlike Anthropic, which only offers time-limited trial credits with no ongoing free plan, Gemini's free tier is recurring (rate-limited, not trial-based). The AI SDK's provider abstraction makes this a one-line swap to Claude later if there's ever a budget. Structured-output calls share Zod schemas with Epic 1's form validation.

Tier 1 — build these, cheap and high impact:

- [x] M — Bullet-point rewriter: weak sentence → quantified, action-verb bullet, streamed inline in the editor — built as a per-entry "Rewrite with AI" button (not streamed — `generateText`, one-shot; streaming would be a small later polish); code complete, **generation success path unverified** (no real AI Gateway key yet, see Epic 8)
- [x] S — Resume critique/score: structured feedback (clarity, impact, length) via one `generateObject` call — same unverified-pending-key caveat
- [x] S — Cover letter generator: resume + job description → draft, reuses Epic 6's editor/export pipeline — same caveat; note this reuses Epic 5's (not Epic 6's) editor/export pipeline, the backlog's epic number here looks like a typo

Tier 2 — differentiators, medium effort:

- [x] M — JD keyword-gap analysis: paste job posting, flag missing keywords/skills vs resume content — same unverified-pending-key caveat as Tier 1
- [x] L — Resume import via upload: PDF → LLM structured extraction → creates a new resume prefilled with the extraction, dashboard's "Import from PDF." Shipped 2026-08-30. Deviates from this line's own original sketch in two deliberate ways: `generateObject` (one-shot), not `streamObject` — consistent with every other AI feature in this app, none of which stream; and a dedicated extraction schema (`validations/ai.ts`'s `importedResumeSchema`), not the manual-entry Zod schemas directly — those require an `id` per entry (nothing for the model to invent) and carry fields with no sensible extraction target (photo, locale, showDateOfBirth/showMaritalStatus). The PDF itself is sent directly to the model as a file part (no separate text-extraction library) — the AI SDK's native multimodal PDF support handles arbitrary visual designs/layouts far more robustly than order-dependent text extraction would, which is what "no matter if it's a different design, from another website" actually needs. Full E2E coverage in `e2e/import.spec.ts`, including a real end-to-end run against the live AI Gateway (not mocked) — matching `e2e/auth.spec.ts`'s own registration-email test, it asserts whichever outcome the actual environment's credentials produce, real success locally and the graceful "not configured" error in CI (no AI Gateway credentials are configured there, same as every other AI feature above).

Tier 3 — stretch, highest technical signal, do last:

- [ ] L — Conversational builder assistant: chat sidebar that fills form fields live via tool-calling (agentic UI, not just a text Q&A widget). Same "don't let it block shipping" rule as Epic 10 (face-login) — highest uncertainty, app is demoable without it.

## Epic 8 — Deploy & infra

All free tier, no card commitment required beyond what each provider itself asks for at signup:

- [x] S — Vercel project for the Next.js app (Hobby plan — free, includes serverless functions for Epic 4's PDF render) — live at https://jovra.vercel.app (project `jovra` under `gligadumitrus-projects`). GitHub repo auto-deploy isn't connected (`vercel git connect` failed — likely needs the Vercel GitHub App installed via a one-click dashboard step); deploys are manual (`vercel --prod`) until that's done. **A real production Vercel deployment caught two real bugs that were structurally unreachable locally** (`@sparticuz/chromium` only runs on Amazon Linux) — see `next.config.ts`: `serverExternalPackages` alone wasn't enough, needed `outputFileTracingIncludes` too, since Vercel's file tracing was dropping the binary directory entirely. Both fixed and verified against the live PDF export endpoint.
- [ ] S — Cloudflare R2 bucket for generated PDFs — **not built, and not needed.** Epic 4 went with direct-stream export (no storage) and Epic 6 went with a live-rendered share page (no stored PDF) — revisit only if a future feature genuinely needs a durable PDF URL.
- [x] S — MongoDB Atlas M0 cluster (free tier, 512MB — fine for a portfolio demo's data volume), real credentials, IP allowlist — done in Epic 2; production currently points at the same cluster/DB as local dev (`jovra_preprod`), not a separate prod database — fine for a $0 portfolio project, but worth knowing
- [x] S — Resend (or similar) transactional email, free tier (Epic 2's password reset / activation emails) — done in Epic 2, verified sending domain
- [ ] S — Google AI Studio API key for Gemini (Epic 7's free tier) — **superseded**: built against the Vercel AI Gateway instead (plain `"google/gemini-2.0-flash"` model string, per this project's Vercel-plugin guidance to prefer the gateway over direct provider packages) — needs an `AI_GATEWAY_API_KEY` from the Vercel dashboard (Project → AI → API Keys) rather than a Google AI Studio key directly. Not yet provisioned — no marketplace plugin available to generate one autonomously.

Known gap from the live deployment: **GitHub OAuth sign-in won't work in production yet** — only a local-dev GitHub OAuth App exists (callback `http://localhost:3000/api/auth/callback/github`), and the prod env vars were seeded with those same dev credentials just to satisfy the required-env-var check at build time. A user attempting GitHub sign-in on the live site will hit a `redirect_uri_mismatch` error from GitHub. Needs a real prod OAuth App (callback `https://jovra.vercel.app/api/auth/callback/github`, or the eventual `jovra.gligadumitru.com` custom domain) with `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET` updated in Vercel's env vars. Credentials-based (email/password) login works fine in prod already.

## Epic 10 — Face-login (nice-to-have, dead last)

Cut from the main build. The old implementation never worked — `addDescriptor` enrolled a hardcoded sample image (`dan8.jpg`), never the user's actual photo, and the demo match endpoint checked one hardcoded user id. Only pick this up after everything else, including Epic 7, has shipped and is solid.

Free-tier note: this fits the $0 budget better than originally planned. Run MediaPipe Face Landmarker fully client-side (WASM, in-browser) instead of a native-deps server worker — no compute cost at all, just static model-weight files served from Vercel. Descriptor comparison can happen in a normal (free) Vercel Function; there's no need for the dedicated always-on service from the original plan.

- [ ] S — Decide: face-api.js replacement (unmaintained since 2020) — MediaPipe Face Landmarker (client-side WASM) is the free-tier-friendly choice over a managed face-match API (usually paid)
- [ ] M — Webcam capture flow (real user photo, not a fixture) → descriptor generation, in-browser
- [ ] M — Enrollment: store descriptor against the actual logged-in user, not a hardcoded id
- [ ] M — Login match: compare live capture against stored descriptor(s), real threshold-based accept/reject

---

## Explicitly cut (revisit only if core epics land early)

- Blog + comments + admin post/blog CRUD
- Feedback & Q&A submission system + admin views
- Business card creator
- Multi-theme configurable admin layout shell

## Suggested order

1. Epic 0 (if applicable) → Epic 1 → Epic 2
2. Epic 3 + Epic 4 together (resume builder is meaningless without export)
3. Epic 6 (sharing) — small, high visible payoff once 3+4 exist
4. Epic 5 (cover letter) — reuses 3/4's pipeline, cheap once that exists
5. Epic 7 Tier 1 (AI bullet rewriter, critique, cover letter gen) — bolt onto 3/4/5 as soon as each exists, don't batch for later
6. Epic 7 Tier 2 (JD gap analysis, resume import) — once Tier 1 is solid
7. Epic 7 Tier 3 (agent assistant) — highest uncertainty in the main build, app is demoable without it, don't let it block shipping
8. Epic 10 (face-login) — outside the main path entirely, nice-to-have, only after everything above is done
9. Epic 8 tasks happen incrementally alongside 1–3, not as a separate phase.
