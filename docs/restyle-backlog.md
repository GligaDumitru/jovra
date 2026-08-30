# Jovra — Restyle Backlog (Brand Identity Rollout)

Source: `design_handoff_jovra_brand3/` (real logo assets + tokens + component/screen spec — supersedes the earlier `Jovra Brand Identity System2/` bundle, which is gone from the repo; `docs/brand-identity-backlog.md` captured that pass's findings and is superseded by this doc's Epics 1–4 below). This is the concrete, file-level version: exactly which components to restyle, which pages to rebuild, in what order.

**Status: shipped 2026-08-30** (PRs #58-#61) — every Epic 1-6 screen/component listed below is checked off. The only remaining unchecked lines are Dashboard/Empty-state (blocked on the multi-doc scope question, unrelated to styling) and a couple of small deferred sub-items (the 4px spacing scale wiring, PWA icon files, `LoadingBars`/`Chip`-on-skills/`NavItem`/`EmptyState`/`Toggle` primitive usage sites) — see each Epic's own checkboxes for detail.

**Proven feasible already**: `JovraMark`/`JovraLockup` component + `icon.svg`/`apple-icon.png` are live in the app right now (header logo + favicon), verified working in a real dev-server run. See git status for the uncommitted spike.

## Sizing key

S = under a day, M = 1–3 days, L = 3+ days / needs its own breakdown when started.

## Decisions made during analysis

- **Token layer is copy-paste ready.** `design_handoff_jovra_brand3/globals.css` isn't just a table of values (as the earlier bundle's README summarized) — it's a complete, working `:root`/`.dark` block plus `@layer base` type-scale classes (`.t-display`, `.t-h1`, etc.) and elevation classes (`.elev-1`, `.elev-2`, with the dark-mode hairline collapse already coded). Port the whole block, don't re-derive it from the README table.
- **Current token system is generic shadcn default** (`src/app/globals.css`): oklch gray scale, no accent color, Geist fonts, no `--success`/`--info`/`--canvas`/`--document`/`--primary-hover`/`--accent-foreground` tokens at all. This is a full replacement, not a tweak — every token in the new file is new or changes value.
- **Tailwind v4 confirmed**: the bundle's `@theme inline` mapping pattern in `globals.css` already matches how Jovra's own `globals.css` is structured (it also uses `@theme inline` with `--color-*` mappings) — good, the new tokens slot into the exact same mechanism already in place, just with different values and a few new ones added (`--color-success`, `--color-info`, `--color-canvas`, `--color-document`, etc. need new `@theme inline` entries, since the current file only maps the default shadcn set).
- **Only 6 of the spec's 12 primitives exist today**: `button.tsx`, `card.tsx`, `checkbox.tsx`, `input.tsx`, `label.tsx`, `textarea.tsx`. Missing entirely: Chip, Badge, Toggle, Nav item, Empty state, Loading — these are new components, not restyles.
- **`SiteHeader` renders on every route**, including `/login` and `/register` (root `layout.tsx` has no route-group split). The brand spec's Auth screen wants a header-free, always-Ink, centered 320px layout — this needs an actual layout change (route group without `SiteHeader`), not just a restyle of what's there.
- **Home page (`/`) is a minimal centered hero** (h1 + p + CTA, no split-grid, no document preview mock) — the brand spec's "Website hero" screen (sticky nav, 1.05fr/0.95fr grid, document preview panel) is a materially bigger rebuild than a restyle, confirmed by reading the current page (17 lines, `src/app/page.tsx`).
- Fonts: replace Geist/Geist Mono (`next/font/google`, wired in `src/app/layout.tsx`) with self-hosted Manrope/IBM Plex Mono/Instrument Serif — same `next/font` mechanism, different font families.

---

## Epic 1 — Token layer swap

- [x] M — Replace `src/app/globals.css`'s `:root`/`.dark` token blocks wholesale with `design_handoff_jovra_brand3/globals.css`'s values, keeping Jovra's existing `@theme inline` mapping structure but adding entries for the new tokens the current file doesn't map: `--color-success`, `--color-info`, `--color-canvas`, `--color-document`, `--color-document-rule`, `--color-primary-hover`. Shipped PR #58.
- [x] S — Port the `@layer base` type-scale utility classes (`.t-display`/`.t-h1`/`.t-h2`/`.t-body`/`.t-label`/`.t-editorial`) and elevation classes (`.elev-1`/`.elev-2` with the dark-mode hairline collapse) verbatim. Shipped PR #58.
- [x] S — Verify light/dark swap on a blank page before touching any component (this is genuinely a full repaint — every color in the app changes). Shipped PR #58.
- [ ] S — Wire the 4px-base spacing scale (`8·12·20·28·40·56`, section rhythm `88`) into Tailwind theme values. Not done — deferred, no consumer yet.

## Epic 2 — Typography swap

- [x] S — Replace `Geist`/`Geist_Mono` (`src/app/layout.tsx`) with self-hosted `next/font` loads for Manrope (400/500/600/700/800), IBM Plex Mono (400/500), and Instrument Serif (regular + italic) — same file, same mechanism, different `next/font/google` imports. Shipped PR #58.
- [x] S — Enforce the two non-obvious usage rules in code review, not just docs: Instrument Serif at most once per page (italic reserved for one accent-colored word); IBM Plex Mono for data/metadata labels only, never general UI copy. Shipped PR #58 (no violations introduced; rules to keep enforcing on future page work).

## Epic 3 — Logo rollout (foundation already proven)

- [x] S — Header/navbar: **done** (spike already live — `JovraMark` in `site-header.tsx`, verified reading correctly with Epic 1's tokens live).
- [ ] S — Favicon/app icons: **mostly done** (`icon.svg`, `apple-icon.png` live). Still missing from the full set in `design_handoff_jovra_brand3/logo/`: `app-icon-512.png` (PWA `icons[512]`), `icon-maskable-512.png` (PWA maskable), `app-icon-192.png` (Android) — only needed if/when a PWA manifest gets added; not currently present in the app (`src/app/manifest.ts` doesn't exist — confirm before wiring these in).
- [x] S — Auth pages get the vertical lockup / plain `JovraMark`, per the spec's centered-column auth layout. Shipped PR #58 (`AuthShell` renders `JovraMark`).
- [ ] S — Loading screen uses the accent-colored bars, not the mark itself. `LoadingBars` primitive shipped PR #58; not yet wired to any real loading screen.

## Epic 4 — New component primitives (6 don't exist yet)

- [x] S — **Chip**: pill, 5/11 padding, 11.5px/500. Default `--card` + border; selected inverts to `--foreground` bg; "+ add" variant uses dashed border. Component shipped PR #58 (`chip.tsx`); wired PR #59 as the skills list's "+ Add" trigger. Individual skill pills reuse Chip's visual recipe on a plain `<span>` rather than the `Chip` component itself, since they host nested interactive children (proficiency dots, remove) that can't legally nest inside a `<button>`.
- [ ] S — **Badge**: radius 5, 4/9 padding, mono 10px, `0.08em` tracking. Success and Draft variants with light/dark-specific fill+text pairs. Component shipped PR #58 (`badge.tsx`); no usage site yet.
- [ ] S — **Toggle**: 38×22 pill, 18px knob — no current usage in the app (sharing on/off currently uses a plain button, "Sharing off"/"Sharing on" text toggle — could adopt this once built). Component shipped PR #58 (`toggle.tsx`, Base UI `Switch`); usage not yet wired.
- [ ] S — **Nav item**: radius 8, active = `--muted` fill + weight 600. No current nav-item component exists — `SiteHeader`'s links are plain `<Link>` with hover-only text-color change. Component shipped PR #58 (`nav-item.tsx`); `SiteHeader` migration deferred (needs an "active route" design decision).
- [x] M — **Empty state**: dashed `--border` container, three ascending dashed page outlines (35%/50% opacity light/dark), headline + one action. Component shipped PR #58 (`empty-state.tsx`); wired PR #62 into the Dashboard's zero-resumes state.
- [ ] M — **Loading**: three-bar `jrise` keyframe (1.4s ease-in-out infinite, staggered 0/0.18/0.36s, translateY 0→-6px, opacity 0.55→1) + `--muted` skeleton blocks. No current loading-state component — Suspense fallbacks today are plain empty divs sized to prevent layout shift (e.g. `<div className="h-8 w-32" />` in `site-header.tsx`), not a styled skeleton. Component shipped PR #58 (`loading.tsx`: `LoadingBars` + `LoadingSkeleton`); `LoadingSkeleton` is in use on `/account` and `/r/[shareId]` fallbacks, `LoadingBars` has no usage site yet.

## Epic 5 — Existing primitives (restyle only, markup mostly unchanged)

- [x] M — **Button**: add/verify `primary | secondary | ghost | destructive` variants (current `button.tsx` uses shadcn defaults — audit against the spec's exact sizes `sm 32px/md 38px/lg 44px`, radius 10 (8 at sm), weight 600, and the specific disabled-state colors per mode). Shipped PR #58.
- [x] S — **Input**: 38px height, radius 6, focus/error/disabled states — token-only restyle, markup unchanged. Shipped PR #58.
- [x] S — **Checkbox**: 18×18, radius 5, 3.2-stroke check — verify the existing Base UI-backed component's visual output matches after the token swap; functionally unchanged (still wired via RHF `Controller`, per the standing forms convention). Shipped PR #58.
- [x] S — **Card**: radius 14 — token-only restyle. Shipped PR #58.
- [x] S — **Label**, **Textarea**, **Select**: not named as their own primitives in the spec's twelve, but styled implicitly via the Input/type-scale tokens. Shipped PR #58 (Textarea, Select restyled to match Input; Label unchanged, already token-driven).

## Epic 6 — Page rebuilds/restyles

Ordered by the bundle's own suggested sequence (auth → dashboard\* → builder → cover letter → hero), adjusted for what actually exists.

- [ ] M — **Auth pages** (`/login`, `/register`, `/forgot-password`, `/reset-password`) — **structural change, not just restyle**: needs a header-free route group (new layout without `SiteHeader`), forced-Ink background regardless of site theme, centered 320px column. Current pages (`login/page.tsx` is 51 lines, already a centered column with `LoginForm` + GitHub button + footer links) are close in _structure_ but need the header removed and the Ink-always treatment added. Copy also needs a pass — the spec's sample copy ("Pick up where you left off") assumes magic-link auth; Jovra's actual mechanism is password + GitHub OAuth + anon-draft claiming, so adapt copy to what the product actually does, don't imply passwordless.
- [x] L — **Resume Builder** (`/builder`) — Shipped PR #59. Preview column sits on `--canvas` with the paper page's exact shadow (new `.elev-paper` class). Personal details/Links/Employment/Education field labels go mono via a new `FieldLabel` wrapper (scoped to builder forms only, per Epic 5's own "not app-wide" note). Skills render as pill chips with a dashed "+ Add" trigger (Epic 4's `Chip`) — the skill pill itself stays a styled `<span>`, not a real `Chip`, since it hosts nested interactive children (proficiency dots, remove) that can't legally nest inside a `<button>`. The **suggestion card** pattern shipped as a real idle → generating → suggested → accepted/rejected flow: `rewriteBulletAction`'s result now lands in an `--accent` card (Accept/Reword) instead of overwriting the description outright; a manual edit while a suggestion is pending is treated as an implicit reject. Autosave's already-consolidated toast (a prior epic's decision) picked up the mono `SAVING…`/`SAVED`/`COULDN'T SAVE` copy convention. Customize-tab panels (Template/Text/Layout) were deliberately left out of this pass — not part of the spec's own Resume Builder mock.
- [x] M — **Cover Letter Builder** (`/builder/cover-letter`) — Shipped PR #60. The **tone chips row** (`Direct | Warm | Formal | Brief`) went with the real tone-aware-prompt option, not UI-only decoration: selecting a tone threads an extra instruction line into `generateCoverLetterAction`'s system prompt, verified end-to-end against the real AI Gateway (a genuinely warmer draft came back when "Warm" was selected). Tone is ephemeral component state, not persisted — no schema/migration needed. Draft body restyled to read as the document itself (`bg-document`, radius 10, 13px/1.7); footer restyled to mono word counter + Regenerate (secondary) + Export PDF (primary), replacing the old bare "Export PDF" toolbar. Real bug found and fixed: `.cover-letter-sheet` had the same missing-background gap `.resume-sheet` had before PR #59's fix — invisible dark-on-dark text once the preview column got the `--canvas` dark treatment.
- [x] M — **Auth pages** (`/login`, `/register`, `/forgot-password`, `/reset-password`) — shipped PR #58 via `AuthShell` (forced-Ink `.dark` wrapper, centered 320px column, `JovraMark`); header removed via `SiteHeaderGate` route check, not a full route-group split. Copy adapted to Jovra's actual password + GitHub OAuth mechanism, not magic-link.
- [x] S — **Account page** (`/account`, 47 lines) — restyle only. Shipped PR #58.
- [x] S — **404 page** (`not-found.tsx`, 17 lines) — restyle to Instrument Serif "404" at 76px in accent + spec copy ("This page didn't make the cut"). Shipped PR #58.
- [x] S — **Error pages** (`error.tsx`, `global-error.tsx`) — token/type restyle for consistency. Shipped PR #58.
- [x] S — **Share page** (`/r/[shareId]`, 85 lines) — token restyle only; the resume/cover-letter document itself stays `--document` (always paper, never inverts) regardless of site theme, per the spec's explicit rule. Shipped PR #58.
- [x] L — **Website hero / marketing page** (`/`) — Shipped PR #61, last item in this backlog. Rebuilt as a 1.05fr/0.95fr two-column grid: mono eyebrow + `.t-display` headline + body + primary/secondary CTAs + mono trust line, static illustrative document-preview panel on `--canvas`/`elev-2` with a literal-white paper page (accent section rules, never inverts). **Scope decision**: the spec's 5-nav-item sticky header assumes a multi-page marketing site (Features/Pricing/Templates/etc.) Jovra doesn't have — reused the existing global `SiteHeader` as-is (Builder link + auth section), just made it `sticky`, rather than inventing nav links to pages that don't exist.
- [x] — **Dashboard, Empty state screens** — **unblocked and shipped, PR #62.** The multi-document scope question this line originally referred to was resolved independently by Epic 7 (`/dashboard`, PR #55) before the restyle backlog was ever revisited — this note was simply stale. Restyled the document list (`Card`/`CardContent`, mono meta date row, `.t-h1` heading) and wired the real `EmptyState` primitive into the zero-resumes state, doubling as the spec's own "Empty state" screen (CTA adapted to the real "New resume" action, not the spec's job-posting-paste flow Jovra doesn't have). **Still not built, deliberately**: the spec's own DRAFTS/SENT/REPLIES stat cards, per-document match score, and Ink sidebar nav — those are fictional application-tracking features, not a styling gap.
- [ ] — **`/print/resume`, `/print/cover-letter`** — **not in scope for this backlog.** These are Puppeteer-only render targets (PDF export source), never browsed by a human — the resume/cover-letter _document_ templates they render (`--document`, always paper) are a separate design system (the actual résumé templates: minimal/modern/classic) that this brand identity bundle doesn't cover at all. Don't restyle these against the app-chrome brand spec by mistake.

---

## Cross-cutting interaction rules (apply during every epic above, not their own line item)

- Transitions: 150ms ease-out (color/background), 200ms (transform) — nothing longer. Audit any existing `transition-*` utility usage against this during restyle, don't just leave defaults.
- Focus always visible: 3px `--ring` at 2px offset, never removed — check current focus-visible styles aren't relying on browser default outlines that the new token system might visually clash with.
- Hit targets ≥ 44px on touch — relevant for Button `sm` (32px) and Chip — spec explicitly sizes these below 44px, so touch-target padding needs to come from surrounding layout, not the element box itself.
- Autosave indicator: spec wants mono text (`V4 · AUTOSAVED`), **replacing** Jovra's current per-section "Saved"/"Saving…" labels (each builder section shows its own status today — personal details, employment, education, skills all render separately). Decide during the Builder page item (Epic 6) whether to consolidate to one global indicator like the mock implies, or keep per-section indicators in the new mono style — this is a real UX decision, not just a font swap.
- Match/keyword-gap score color: `--success` at ≥80, `--muted-foreground` when absent, never red. Jovra's existing `analyzeJobDescriptionAction` (JD keyword-gap) already produces a percentage — this rule only matters once/if that gets a visual score treatment using this token; no change needed until that UI exists.

## Suggested build order (mirrors the bundle's own, adjusted for Jovra's actual page set)

1. Epic 1 (tokens) + Epic 2 (typography) — verify light/dark on a blank page first, nothing else depends on anything until this lands.
2. Epic 3 (logo) — mostly already done, just needs Epic 1's tokens to look right everywhere.
3. Epic 4 (new primitives) + Epic 5 (existing primitive restyles) — as one block, per the bundle's own advice to do all twelve before any screen work.
4. Epic 6, in order: auth → 404/error/share (small, low-risk) → resume builder → cover letter builder → account → hero (largest, most net-new).
