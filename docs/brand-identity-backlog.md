# Jovra — Brand Identity Implementation Backlog

Source: `Jovra Brand Identity System2/design_handoff_jovra_brand/` (Claude-generated design handoff — logo, tokens, typography, component primitives, eight product-surface mocks, nine marketing formats). High-fidelity design reference, not production code — the task is to recreate it in this codebase's actual stack (Next.js + Tailwind v4 + shadcn/ui), not copy the bundled files verbatim.

**Status: deferred.** Do not start until `docs/features-resume-io-backlog.md` (resume.io PRD parity gaps) is done — user's explicit ordering. This doc exists so the work isn't lost in the meantime, not to schedule it now.

## Sizing key

S = under a day, M = 1–3 days, L = 3+ days / needs its own breakdown when started.

## Decisions made during analysis

- **Tailwind version mismatch**: the bundle's `tailwind.config.ts` is written for Tailwind v3. Jovra is on Tailwind v4 (`"tailwindcss": "^4"` in `package.json`), which has no JS config file — the same mappings need to go into `@theme inline { --color-primary: var(--primary); ... }` inside `globals.css` instead, per the bundle's own README note. Use `globals.css`'s token block as the source of truth, not the `.ts` file.
- **Existing shadcn install conflict**: Jovra already has shadcn/ui installed (`base-nova` style, `@base-ui/react` primitives, plain default theme — see `jovra-rebuild-status.md` memory, 2026-08-28 shadcn entry). This rebrand replaces that theme's token values, not the component library itself — the twelve primitives below are _restyles_ of existing shadcn components via the new token layer, not a new component system.
- **Screen/scope mismatch — flag before building, don't silently skip**: mocked screens **2 (Dashboard)** and **7 (Empty state)** assume a multi-document product (draft/sent counts, per-document match score, a document list) that doesn't exist in Jovra's current single-resume scope — this is the exact gap `docs/features-resume-io-backlog.md`'s "Out of scope unless the project's goals change" section already names (multi-document/dashboard). Building those two screens pixel-accurately requires that epic first, or a deliberate decision to adapt them to a single-document reality (e.g., no document list, no match-score-per-row). Revisit when this epic starts, don't guess now.
- Fonts: Manrope, Instrument Serif, IBM Plex Mono, currently loaded via Google Fonts `@import` in the bundle's `globals.css` — README explicitly says self-host for production, matching this project's existing `next/font` self-hosting convention (see Auth epic reference in `jovra-rebuild-status.md`) rather than a runtime Google Fonts fetch.
- No bitmap assets needed — logo is a React component (`JovraMark.tsx`, 48×48 viewBox, `currentColor`), icons come from Lucide at `strokeWidth={1.75}` (already Jovra's icon library, per the shadcn adoption).

---

## Epic 1 — Design tokens foundation

- [ ] M — Port the token block from the bundle's `globals.css` into Jovra's actual `src/app/globals.css`, converting the v3 `tailwind.config.ts` mappings into Tailwind v4 `@theme inline` syntax (see decision above) — light + dark, full semantic layer (`--background`, `--card`, `--muted`, `--border`/`--input`, `--foreground`, `--primary`, `--accent`, `--destructive`, `--success`, `--info`, `--canvas`, `--document`, `--ring`).
- [ ] S — Verify light/dark swap on a blank page before touching any component (bundle's own suggested build order, step 1) — dark mode collapses both elevation shadows to a `1px solid var(--border)` hairline, a real behavioral difference from light mode's two-shadow system, not just a palette swap.
- [ ] S — Wire the 4px-base spacing scale (`8·12·20·28·40·56`, section rhythm `88`) and radius scale (`6` input / `10` button / `14` card / `20` sheet-dialog / `full` chip-only) as Tailwind theme values, not ad hoc arbitrary values in components.

## Epic 2 — Logo system

- [ ] S — Bring in `JovraMark.tsx` as-is (already a finished React component, `currentColor`, no bitmap dependency) — mark, horizontal lockup (primary), vertical + tagline (secondary), wordmark, brandmark, monogram tile, app tile variants.
- [ ] S — Apply clearspace (X = width of the rising bar, 11 units) and the fixed 0.28× lockup gap wherever the mark is placed — don't eyeball spacing per usage site.
- [ ] S — Use the `flat` prop below 32px (the opacity-step geometry stops resolving at small sizes) — audit every existing usage of the current logo/favicon for sizes under that threshold.
- [ ] M — Generate the full icon set from `JovraTile`: `favicon.ico` (16/32/48 bundled), 16/32/48/64/96/128/180 (Apple Touch)/192 (Android)/512 (PWA)/maskable (mark at 80% safe zone)/Safari pinned tab (single-path SVG, monochrome, no tile background). Tile radius = 22% of size.
- [ ] S — Replace whatever favicon/app-icon set currently ships (check `src/app/icon.*`, `apple-icon.*` per Next.js file conventions) with the generated set.

## Epic 3 — Typography

- [ ] S — Self-host Manrope (400/500/600/700/800), Instrument Serif (regular + italic), IBM Plex Mono (400/500) via `next/font`, matching the project's existing self-hosted-fonts convention — not the bundle's Google Fonts `@import`.
- [ ] S — Set up the six type roles as reusable Tailwind text styles or components: Display (64/68, 800, -0.04em), H1 (32/38, 700, -0.03em), H2 (20/26, 700, -0.02em), Body (15/24, 400–500), Eyebrow/label (IBM Plex Mono, 11/14, 500, 0.14em uppercase), Editorial (Instrument Serif, 34/1.35, 400, -0.01em).
- [ ] S — Enforce the two usage rules that aren't self-evident from just having the fonts loaded: Instrument Serif appears **at most once per page**, italic reserved for a single accent-colored word; IBM Plex Mono is for data/metadata labels only (`MATCH 92`, `V4 · AUTOSAVED`), not general UI text.

## Epic 4 — Twelve component primitives (shadcn restyles)

Bundle's own suggested build order treats this as one unit before any screen work — do the same. Each below is a restyle of an existing (or near-existing) shadcn component via the Epic 1 token layer, not a new component from scratch.

- [ ] M — **Button**: `primary | secondary | ghost | destructive` variants, `sm/md/lg` sizes (32/38/44px), radius 10 (8 at sm), weight 600, full state set (hover/focus/disabled per variant, focus ring `0 0 0 2px var(--background), 0 0 0 5px var(--ring)`).
- [ ] S — **Input**: 38px height, radius 6, focus/error/disabled states per spec (already have a base `Input` from prior shadcn adoption — this is a token restyle, not new markup).
- [ ] S — **Chip**: pill shape, default/selected/dashed-"+add" states — new primitive, not currently in Jovra (skills currently render as plain tags, no chip component).
- [ ] S — **Badge**: success/draft variants with dark-mode-specific fill/text pairs.
- [ ] S — **Toggle** (38×22 pill, 18px knob) and **Checkbox** (18×18, radius 5, 3.2-stroke check) — checkbox already exists (Base UI primitive, per memory); toggle is new.
- [ ] S — **Card**: radius 14, existing shadcn `Card` component needs a token-only restyle.
- [ ] S — **Nav item**: radius 8, active state = `--muted` fill + weight 600; sidebar sits on Ink in both modes — new primitive, no current nav-item component (site header is a flat link row today).
- [ ] M — **Empty state**: dashed container, three ascending dashed page outlines at 35%/50% opacity (light/dark), headline + one action — new primitive.
- [ ] M — **Loading**: three-bar `jrise` keyframe animation (1.4s ease-in-out infinite, staggered 0/0.18/0.36s) + `--muted` skeleton blocks — new primitive, replaces whatever loading affordance exists today (if any).

## Epic 5 — Screen recreation

Bundle's suggested order: auth → dashboard → resume builder → cover letter → hero. Adjusted below for what actually exists in Jovra today; dashboard is flagged per the scope-mismatch decision above.

- [ ] M — **Authentication** (`/login`, `/register`) — centered 320px column, Ink background, mark + headline + subline + email input + primary CTA + Google outline button + mono privacy line. Jovra's current auth uses email+password+GitHub OAuth, not the bundle's magic-link-flavored copy ("Pick up where you left off") — adapt copy to the actual auth mechanism, don't imply passwordless.
- [ ] L — **Resume Builder** (`/builder`) — split editor/preview restyle: mono field labels, the **suggestion card** pattern (`--accent` surface, Accept/Reword actions) is new UI not currently in Jovra's AI-rewrite flow (today's `rewriteBulletAction` has no dedicated accept/reword card treatment), skills as dashed-chip-add list (depends on Epic 4's new Chip primitive), preview pane on `--canvas` with the paper page centered.
- [ ] M — **Cover Letter Builder** (`/builder/cover-letter`) — tone chips row (`Direct | Warm | Formal | Brief`) is a **new feature surface**, not just a restyle — Jovra's cover letter generation today has no tone selector, just a one-shot generate action. Scope this as UI-first (chips exist, wire to the existing single-tone generation) or hold for a real tone-aware prompt change — decide when this item starts.
- [ ] M — **404 page** — Instrument Serif "404" at 76px in accent, matches Jovra's existing `not-found.tsx` (needs restyle only, page already exists per the Next.js best-practices pass).
- [ ] L — **Website hero / marketing page** — sticky header, 1.05fr/0.95fr grid hero, document preview mock — **entirely new page**, Jovra currently has no marketing landing page distinct from the builder itself (confirm current `/` route's actual content before scoping this).
- [ ] L — **Dashboard** — **blocked on the multi-document epic** (`docs/features-resume-io-backlog.md`'s out-of-scope list) or requires deliberate adaptation to single-document reality (drop the document list/stat-card-per-doc framing entirely). Do not build against the mock as-is without resolving this first.
- [ ] S — **Loading screen** — three-bar rise + mono "SETTING YOUR PAGE…" — depends on Epic 4's Loading primitive.
- [ ] S — **Empty state screen** — "No documents yet" — same multi-document dependency as Dashboard above; may not apply at all to a single-resume product (there's never a zero-document state once an account exists, only a zero-_content_ state within the one resume).

## Epic 6 — Marketing/OG asset generation

- [ ] M — Nine formats (OG 1200×630, X 1200×675, LinkedIn preview 1200×627, GitHub social 1280×640, YouTube 2560×1440, LinkedIn banner 1128×191, Product Hunt 1270×760, email header 600×140, blog 1600×900) via `next/og`'s `ImageResponse` (Satori) — Jovra already uses this for the `/r/[shareId]` share page's dynamic OG image (per the Next.js best-practices pass), so the rendering mechanism is proven, just needs the new brand formula applied: dark-or-Bone field, one line of Manrope 800 at -0.04em, the lockup, exactly one accent element. Type sized in `cqw` against the card to hold proportion at any render size.

---

## Interaction/behavior rules to carry into every epic above (not their own epic — cross-cutting)

- Transitions: 150ms ease-out (color/background), 200ms (transform) — nothing longer.
- Focus always visible: 3px `--ring` at 2px offset, never removed.
- Hit targets ≥ 44px on touch.
- Autosave surfaces as mono text (`V4 · AUTOSAVED`) — **replaces** Jovra's current per-section "Saved"/"Saving…" text label pattern; decide during Epic 5's builder screen whether to keep per-section indicators in this new mono style or consolidate to one global indicator like the mock implies.
- Match/score color is `--success` at ≥80, `--muted-foreground` when absent — never red. (No match-score feature exists in Jovra today — this rule only becomes relevant if/when JD-keyword-gap scoring, already shipped as a % via `analyzeJobDescriptionAction`, gets a visual treatment using this token.)
