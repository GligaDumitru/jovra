---
version: 1.0
name: Jovra-design-system
description: A warm, editorial resume-builder interface built on a Clay accent seed (#b0552e) against Paper/Ink neutrals. The system anchors on a tinted-cream light canvas (never pure white) with a matching true-black Ink dark mode, mono (IBM Plex Mono) metadata labels, a Manrope sans workhorse for everything else, and Instrument Serif reserved for at most one editorial statement per page. The résumé/cover-letter document itself is a deliberately separate design system — always literal paper-white, never inverting with the app's theme — since it's the artifact the product produces, not the product's own chrome.

colors:
  clay: "#b0552e"
  clay-press: "color-mix(in oklab, var(--clay) 88%, #000)"
  clay-lift: "color-mix(in oklab, var(--clay) 78%, #faf9f7)"
  clay-hi: "color-mix(in oklab, var(--clay) 62%, #faf9f7)"
  clay-wash: "color-mix(in oklab, var(--clay) 18%, #faf9f7)"
  clay-deep: "color-mix(in oklab, var(--clay) 42%, #171614)"
  background-light: "#faf9f7"
  background-dark: "#171614"
  foreground-light: "#171614"
  foreground-dark: "#faf9f7"
  card-light: "#ffffff"
  card-dark: "#211f1c"
  primary-light: "{colors.clay}"
  primary-dark: "{colors.clay-lift}"
  primary-foreground-light: "#faf9f7"
  primary-foreground-dark: "#14100e"
  primary-hover-light: "{colors.clay-press}"
  primary-hover-dark: "{colors.clay-hi}"
  secondary-light: "#f1efeb"
  secondary-dark: "#211f1c"
  muted-light: "#f1efeb"
  muted-dark: "#2a2825"
  muted-foreground-light: "#6b6a66"
  muted-foreground-dark: "#9b9994"
  accent-light: "{colors.clay-wash}"
  accent-dark: "{colors.clay-deep}"
  accent-foreground-light: "{colors.clay-deep}"
  accent-foreground-dark: "{colors.clay-hi}"
  destructive-light: "#a63b3b"
  destructive-dark: "#d06a6a"
  success-light: "#3f7d53"
  success-dark: "#7fb393"
  info-light: "#5478c8"
  info-dark: "#8ba6e0"
  border-light: "#dcd9d3"
  border-dark: "#34322e"
  ring-light: "color-mix(in oklab, var(--clay) 32%, transparent)"
  ring-dark: "color-mix(in oklab, var(--clay) 45%, transparent)"
  canvas-light: "#f1efeb"
  canvas-dark: "#100f0e"
  document: "#ffffff"
  document-rule: "#eae7e2"

typography:
  t-display:
    fontFamily: "Manrope"
    fontSize: 64px
    fontWeight: 800
    lineHeight: 68px
    letterSpacing: -0.04em
  t-h1:
    fontFamily: "Manrope"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.03em
  t-body-sm:
    fontFamily: "Manrope"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: normal
  t-label:
    fontFamily: "IBM Plex Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.14em
  t-editorial:
    fontFamily: "Instrument Serif"
    fontSize: 34px
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: -0.01em

rounded:
  2xs: 3px
  xs: 5px
  sm: 6px
  md: 8px
  lg: 10px
  xl: 14px
  2xl: 18px
  canvas: 16px
  3xl: 20px
  4xl: 26px

components:
  button-default:
    backgroundColor: "{colors.primary-light}"
    textColor: "{colors.primary-foreground-light}"
    rounded: 10px
    height: 38px
  button-sm:
    rounded: 8px
    height: 32px
  button-lg:
    rounded: 10px
    height: 44px
  input:
    backgroundColor: "{colors.card-light}"
    borderColor: "{colors.border-light}"
    rounded: 6px
    height: 38px
    fontSize: 13px
  checkbox:
    rounded: 5px
    size: 18px
  card:
    backgroundColor: "{colors.card-light}"
    rounded: 14px
  dialog:
    backgroundColor: "{colors.card-light}"
    rounded: 20px
  chip:
    rounded: 9999px
    padding: "5px 11px"
    fontSize: 11.5px
  badge:
    rounded: 5px
    padding: "4px 9px"
    fontSize: 10px
  toggle:
    width: 38px
    height: 22px
    knobSize: 18px
  nav-item:
    rounded: 8px
    padding: "9px 11px"
    fontSize: 12.5px
  empty-state:
    rounded: 14px
---

## Overview

Jovra runs on one accent seed — **Clay** (`--clay`, #b0552e) — with every tint, hover, press, and dark-mode variant derived from it via `color-mix(in oklab, ...)` rather than hand-picked hex values. That single-seed derivation is the system's real backbone: change `--clay` and six other tokens (`clay-press`/`clay-lift`/`clay-hi`/`clay-wash`/`clay-deep`) follow automatically.

The light mode is a **tinted cream canvas** (`#faf9f7`, not pure white) with near-black Ink text (`#171614`). Dark mode is the literal inverse pairing (`#171614` background, `#faf9f7` foreground) — not a desaturated gray theme, a true swap of the same two anchor colors. Three tokens are the load-bearing distinction the rest of the system hangs off:

- **`--background`** — the app-chrome floor. Flips with theme.
- **`--canvas`** (#f1efeb light / #100f0e dark) — a surface a _document sits on_ (the résumé builder's preview panel, the dashboard, the marketing hero's preview mock). One step removed from `--background`, still theme-aware.
- **`--document`** (#ffffff, identical in both modes) — the résumé/cover-letter page itself. **Never inverts.** This is the system's one deliberate rule-break: the document is the artifact the product produces, not the product's own UI, so it stays literal paper regardless of the app's theme. `template-styles.ts` enforces this with literal hex, not CSS variables, on purpose — it's a genuinely separate design system, not an oversight.

Typography runs three self-hosted families with clear, non-overlapping jobs: **Manrope** for everything structural (headings, body, UI), **IBM Plex Mono** for metadata/data labels only (never general copy), and **Instrument Serif** reserved for at most one editorial statement per page (the 404 digit, the marketing hero headline treatment) — italic use within it is reserved for a single accent word, never a whole phrase.

Elevation follows a strict **shadow-in-light, hairline-in-dark** rule — dark mode never carries a glow; every `.elev-*` class collapses its box-shadow to `border: 1px solid var(--border)` under `.dark`. There is no exception to this anywhere in the codebase.

## Colors

### Brand & Accent

- **Clay** (`--clay` — #b0552e): The one seed color. Used directly only as the light-mode `--primary`; every other accent use is a derived variant, never a second hand-picked hex.
- **Clay Press** (`--clay-press` — `color-mix(clay 88%, black)`): Hover/press state for the light-mode primary button.
- **Clay Lift** (`--clay-lift` — `color-mix(clay 78%, Paper)`): The dark-mode `--primary` — lifted toward Paper so Clay stays legible against Ink rather than muddying.
- **Clay Hi** (`--clay-hi` — `color-mix(clay 62%, Paper)`): Dark-mode primary hover, and dark-mode `--accent-foreground`.
- **Clay Wash** (`--clay-wash` — `color-mix(clay 18%, Paper)`): Light-mode `--accent` — the AI-suggestion-card surface, disabled-button fill.
- **Clay Deep** (`--clay-deep` — `color-mix(clay 42%, Ink)`): Light-mode `--accent-foreground`; dark-mode `--accent`.

### Surface

- **Background** (`--background` — #faf9f7 light / #171614 dark): App-chrome floor.
- **Card** (`--card` — #ffffff light / #211f1c dark): Cards, dialogs, popovers.
- **Secondary / Muted** (`--secondary`/`--muted` — #f1efeb light / #211f1c–#2a2825 dark): Secondary button fill, muted surfaces. **Note:** `--secondary` and `--muted` share the identical light-mode value (#f1efeb) and only diverge in dark mode — see Known Gaps.
- **Canvas** (`--canvas` — #f1efeb light / #100f0e dark): The surface a document preview sits on.
- **Document** (`--document` — #ffffff, both modes): The résumé/cover-letter page. Never inverts.
- **Document Rule** (`--document-rule` — #eae7e2, both modes): Hairlines inside the document itself.
- **Border / Input** (`--border`/`--input` — #dcd9d3 light / #34322e dark): Identical values, two names — `--input` exists as a distinct token but has never diverged from `--border` since the tokens were introduced.

### Text

- **Foreground** (`--foreground` — #171614 light / #faf9f7 dark): Primary text, headings.
- **Muted Foreground** (`--muted-foreground` — #6b6a66 light / #9b9994 dark): Secondary text, captions, mono labels.
- **Primary Foreground** (`--primary-foreground` — #faf9f7 light / #14100e dark): Text on the primary button. The dark-mode value is a deliberate exception — Ink-on-lifted-Clay, not Paper, because Paper-on-`clay-lift` only hits ~2.9:1 contrast (see the token's own inline comment in `globals.css`).

### Semantic

- **Success** (`--success` — #3f7d53 light / #7fb393 dark): Match-score / positive states. Per the brand spec, this is the _only_ color a keyword-match score is allowed to use at ≥80% — never red for a low score, just `--muted-foreground`.
- **Info** (`--info` — #5478c8 light / #8ba6e0 dark): Defined, currently has no real consumer in the app (see Known Gaps).
- **Destructive** (`--destructive` — #a63b3b light / #d06a6a dark): Errors, delete actions.
- **Ring** (`--ring` — Clay at 32%/45% alpha over transparent): Focus rings, app-wide.

## Typography

### Font Family

Three self-hosted `next/font/google` families, each with exactly one job:

- **Manrope** (400/500/600/700/800) — the workhorse. Headings, body, buttons, form fields, everything that isn't metadata or a single editorial accent.
- **IBM Plex Mono** (400/500) — metadata and data labels _only_: autosave status, section eyebrows, chip/badge text, the résumé match-score styling. Never general UI copy — this rule is enforced by convention/code review, not by a lint rule.
- **Instrument Serif** (400, normal + italic) — reserved for at most one editorial statement per page (the 404 digit, the marketing hero's display treatment). Italic within it is reserved for a single accent word, never a full phrase.

### Named Scale

| Token          | Family           | Size | Weight | Line height | Letter spacing    | Real usage sites                                        |
| -------------- | ---------------- | ---- | ------ | ----------- | ----------------- | ------------------------------------------------------- |
| `.t-display`   | Manrope          | 64px | 800    | 68px        | -0.04em           | 1 (marketing hero headline)                             |
| `.t-h1`        | Manrope          | 32px | 700    | 38px        | -0.03em           | 3 (page-level headings: My resumes, error.tsx, account) |
| `.t-body-sm`   | Manrope          | 13px | 400    | 20px        | normal            | 9 (auth/error/404 footer copy, account field values)    |
| `.t-label`     | IBM Plex Mono    | 11px | 500    | 14px        | 0.14em, uppercase | 16 (the system's real workhorse label style)            |
| `.t-editorial` | Instrument Serif | 34px | 400    | 1.35        | -0.01em           | 1 (404 digit, `aria-hidden` decorative)                 |

### Consolidated (formerly: the parallel-scale problem)

`.t-h2` and `.t-body` were fully dead code — ported verbatim from the brand bundle in the tokens epic, never actually consumed anywhere — and have been deleted (their values are preserved in git history if a screen ever needs 20px/700 or 15px/400). In their place, `.t-body-sm` formalizes what was already the app's real, dominant flowing-body-copy size: 9 sites that used a bare `text-[13px]` arbitrary literal now use the named class instead, with zero visual change (identical 13px size; the new 20px line-height matches what those sites already rendered at with the browser default).

Two categories of `text-[13px]` were deliberately **not** migrated onto `.t-body-sm`, since folding them in would be a category error, not a consistency fix:

- **Input/Textarea/Select** (`ui/input.tsx`, `ui/textarea.tsx`, `ui/select.tsx`) — their 13px is form-control internal sizing tied to a fixed control height, not flowing body copy. Bundling a fixed line-height onto them risks shifting text vertical-centering inside the control.
- **`cover-letter-editor.tsx`, `rewrite-suggestion-card.tsx`** — both already carry a deliberately custom `leading-[1.7]`/`leading-[1.55]` override for their specific reading context (document text, an AI-suggestion card), not `.t-body-sm`'s generic 20px.

What's still genuinely unresolved: Tailwind's own default type scale (`text-sm`/`text-xs`/`text-base`) remains the actual dominant sizing mechanism at **113 usages** — most builder forms, dialogs, and panels never got migrated onto the named `.t-*` scale during the restyle epics, and this pass didn't attempt that (a mechanical rewrite of 113 call sites across ~40 files for a purely internal-consistency win was judged too large/risky to do blindly — see Known Gaps). A handful of other arbitrary literals (`text-[22px]`, `text-[11.5px]`, `text-[12.5px]`, `text-[10px]`) also remain un-named, each with too few real call sites (2-5) to justify a dedicated token yet.

### Principles

Weight carries hierarchy more than size does — display/h1/h2 all sit at 700-800, never 400/500 for a heading. `.t-label` is always uppercase mono with wide tracking (0.14em) and is the one place the whole system reaches for a different font family mid-page. `.t-editorial`'s serif is a genuine tone shift (regular weight, tighter line-height) and is explicitly capped at once-per-page by convention.

## Layout

### Spacing

There is **no named/semantic spacing token scale** in this system — unlike colors, typography, and radius, spacing is consumed directly from Tailwind v4's default 4px-based scale (`gap-1`=4px, `gap-1.5`=6px, `gap-2`=8px, `gap-3`=12px, `gap-4`=16px, `gap-6`=24px, `gap-8`=32px, `gap-12`=48px, etc.) with no aliasing layer on top. `docs/restyle-backlog.md` explicitly scoped a semantic scale (`8·12·20·28·40·56`, section rhythm `88`) as a to-do item during the tokens epic — it was never wired. See Known Gaps.

### Grid & Container

No fixed max-width container convention — pages compose flex/grid layouts directly per-screen (the builder is a two-pane flex split; the dashboard is a `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` card grid; the marketing hero is a `1.05fr/0.95fr` two-column grid capped at `max-w-6xl`). There is no shared `<Container>` primitive.

### Breakpoints

Standard, unmodified Tailwind v4 defaults — no `--breakpoint-*` overrides exist anywhere in `globals.css`: `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px, `2xl` 1536px.

## Elevation & Depth

| Class         | Light mode                                                  | Dark mode                                    | Use                                                                                                                    |
| ------------- | ----------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `.elev-1`     | `0 1px 2px rgb(23 22 20/.06), 0 6px 16px rgb(23 22 20/.06)` | `border: 1px solid var(--border)`, no shadow | Small elevated surfaces                                                                                                |
| `.elev-2`     | `0 2px 4px rgb(23 22 20/.06), 0 18px 40px rgb(23 22 20/.1)` | same hairline collapse                       | Marketing hero preview panel, share-page card                                                                          |
| `.elev-paper` | `0 12px 28px rgb(23 22 20/.08)`                             | same hairline collapse                       | The résumé/cover-letter _paper page_ specifically — its own distinct shadow value, not reused from `.elev-1`/`.elev-2` |

The rule with zero exceptions: **dark mode never carries a shadow-based glow.** Every elevation class collapses to a 1px `--border` hairline under `.dark`. This is the system's most consistently-applied rule — verified with zero counter-examples across the codebase.

## Shapes

### Border Radius Scale (defined and, as of this pass, fully consumed)

| Token                        | Value | Real consumers                                                                                                                                                                                                                     |
| ---------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--radius-2xs`               | 3px   | LoadingSkeleton, EmptyState's dashed page glyphs                                                                                                                                                                                   |
| `--radius-xs`                | 5px   | Checkbox, Badge                                                                                                                                                                                                                    |
| `--radius-sm`                | 6px   | Input, Textarea, Select                                                                                                                                                                                                            |
| `--radius-md`                | 8px   | Button (sm/xs/icon-sm/icon-xs), NavItem, builder/hero inner paper page                                                                                                                                                             |
| `--radius-lg` (= `--radius`) | 10px  | Button (default/lg), plus 14 pre-existing `rounded-lg` sites elsewhere in the app                                                                                                                                                  |
| `--radius-xl`                | 14px  | Card, EmptyState                                                                                                                                                                                                                   |
| `--radius-2xl`               | 18px  | Toast (`ui/toast.tsx`) — the one pre-existing named-class consumer this audit's first pass missed, since it was reading the arbitrary-literal grep only. Its value was never touched during consolidation for exactly this reason. |
| `--radius-canvas`            | 16px  | Builder/hero/dashboard canvas preview panels — a deliberate one-off outside the xs..4xl ladder, same reasoning as `.elev-paper`: a spec-specific value gets its own name rather than being forced onto the nearest generic step.   |
| `--radius-3xl`               | 20px  | Dialog                                                                                                                                                                                                                             |
| `--radius-4xl`               | 26px  | None yet — reserved                                                                                                                                                                                                                |

**Resolved.** Every distinct radius value actually rendered anywhere in the app is now a named token, consumed by its real Tailwind class (`rounded-xs`, `rounded-canvas`, etc.) rather than a bare arbitrary literal. `--radius-2xl` (18px) was left untouched throughout, since Toast already depended on it before this pass. Of the two remaining orphan values, Dialog's 20px landed on `--radius-3xl` (repointed from a 0-consumer 22px, so nothing else moved), and the canvas panels' 16px got a genuinely new, purpose-named token (`--radius-canvas`) rather than being squeezed into the existing xs..4xl ladder — `--radius-4xl` (26px) was left alone and still has zero consumers. `--radius` is now genuinely the one knob that moves the whole scale.

## Components

### Button (`src/components/ui/button.tsx`)

Five variants: `default` (primary, Clay fill), `outline`, `secondary`, `ghost`, `destructive`, plus `link`. Sizes: `xs`/`sm`(32px)/`default`(38px)/`lg`(44px), plus matching `icon`/`icon-xs`/`icon-sm`/`icon-lg` square variants. Weight 600 (`font-semibold`) always. Transitions `color, background-color, border-color, box-shadow, transform` explicitly (not `transition-all`).

**A real naming quirk, not a bug**: the brand spec names two roles, "primary" and "secondary." In code, `default` = spec's "primary," and — deliberately — `outline` (not the component's own literal `secondary` variant) carries the spec's "secondary" visual definition, since `outline` is the de facto default-action button everywhere in this app (used at ~5x the call sites `secondary` has). The literal `secondary` variant is kept visually distinct on purpose, reserved for "this is the selected option in a group" semantics (font-size picker, template picker, toolbar toggles) — collapsing it into `outline`'s look would silently remove that signal. Documented in the component's own comment; worth knowing before assuming `variant="secondary"` is "the secondary button."

### Input / Textarea / Select (`ui/input.tsx`, `ui/textarea.tsx`, `ui/select.tsx`)

38px height (32px `sm` on Select), `rounded-sm` (6px), `bg-card`, 13px text, `border-input`. Focus: `border-ring` + `ring-3 ring-ring/50`. All three share this exact recipe — the one part of the primitive layer with zero drift between related components.

### Checkbox (`ui/checkbox.tsx`)

18×18px, `rounded-xs` (5px), 3.2-stroke `CheckIcon`. Base UI `Root`/`Indicator`, wired via RHF `Controller` (never `register()` — its `checked`/`onCheckedChange` shape doesn't match a native input's `onChange`).

### Card (`ui/card.tsx`)

`rounded-xl` (14px), `ring-1 ring-foreground/10` (not a border), `bg-card`. `size="sm"` tightens internal spacing via a `--card-spacing` custom property rather than a second set of hardcoded paddings.

### Dialog (`ui/dialog.tsx`)

`rounded-3xl` (20px) — the spec's own distinct dialog radius, its own token rather than shared with any other component. `overscroll-behavior: contain` on the popup.

### Chip (`ui/chip.tsx`)

Pill, `5px/11px` padding, 11.5px/500 text. `default` (bordered) and `add` (dashed border, for a "+ add" affordance) variants. **Real usage sites**: the cover-letter tone-chips row, skills-list "+ Add" trigger, template-filter chips. Individual skill _pills_ deliberately reuse this visual recipe on a plain `<span>` rather than the real Chip component — they host nested interactive children (proficiency dots, remove button) that can't legally nest inside Chip's underlying `<button>`.

### Badge (`ui/badge.tsx`)

`rounded-xs` (5px), `4px/9px` padding, mono 10px/500 at 0.08em tracking. Three variants: `neutral` (default), `success`, `draft`. **Zero real usage sites anywhere in the app** — shipped as a primitive with no consumer, since nothing in Jovra currently has a draft/sent status or a persisted score to badge.

### Toggle (`ui/toggle.tsx`)

38×22px pill switch, 18px knob, Base UI `Switch`. One real usage site: `ShareToggle`. Since the switch alone (a knob, no text) can't communicate on/off, the "Sharing on"/"Sharing off" copy stays as a visible sibling label, with a matching `aria-label` on the switch itself.

### NavItem (`ui/nav-item.tsx`)

`rounded-md` (8px), `9px/11px` padding, 12.5px/500 text. Active state: `--muted` fill + weight 600. Built on `next/link` (not a plain `<a>`) since its only real usage — `SiteHeader`'s "Builder" link — needs client-side navigation. One real usage site.

### EmptyState (`ui/empty-state.tsx`)

`rounded-xl` (14px), dashed `--border`, three ascending dashed page-outline glyphs at 35%/50% opacity (light/dark). One real usage site: the Dashboard's zero-resumes state.

### Loading (`ui/loading.tsx`)

`LoadingBars` — three-bar `jrise` rise animation (1.4s, staggered 0/0.18/0.36s), one real usage site (`HeaderAuthSection`'s Suspense fallback). `LoadingSkeleton` — plain `--muted` block, three real usage sites (account, share page, dashboard Suspense fallbacks).

### Toast (`ui/toast.tsx`)

Base UI `Toast`, one consolidated toast id shared by every `useAutosave` call site app-wide — editing two sections within the same debounce window still shows one toast, refreshed, not two. This is the _only_ real consumer of the Toast primitive in the entire app.

## Do's and Don'ts

### Do

- Derive every accent color from `--clay` via `color-mix`. Never hand-pick a second accent hex.
- Keep the résumé/cover-letter document (`--document`, `template-styles.ts`) on literal hex, decoupled from the app-chrome token layer. It must never inherit the app's dark mode.
- Reserve IBM Plex Mono (`.t-label` / `font-mono`) for metadata and data labels only. Never set it as body copy.
- Cap Instrument Serif (`.t-editorial`) at one editorial statement per page; italic inside it at one accent word.
- Collapse every elevation class to a 1px `--border` hairline in dark mode — never carry a shadow-based glow across the theme boundary.
- Match/keyword-gap scores: `--success` at ≥80%, `--muted-foreground` when absent. Never red for a low score.

### Don't

- Don't assume `variant="secondary"` on Button is "the secondary button" — `outline` carries that role. `secondary` means "selected in a group."
- Don't reach for a new arbitrary `rounded-[Npx]` value — every real radius in the app now has a named token (`rounded-2xs` through `rounded-4xl`, plus `rounded-canvas`); if a genuinely new value is needed, add it as a token in `globals.css` first, the same way `--radius-canvas` was added, rather than dropping a bare literal into a component.
- Don't use `text-[13px]` as a fresh arbitrary literal — use `.t-body-sm`, its named form. Do keep using a bare `text-[13px]` (deliberately, not `.t-body-sm`) for genuine form-control sizing (Input/Textarea/Select) or when a field already has its own custom line-height, matching the two documented exceptions above.
- Don't introduce a fourth text-sizing mechanism on top of the named scale and Tailwind's defaults. If a screen's copy doesn't fit an existing `.t-*` token, that's a signal to add one, not to reach for another one-off literal.

## Responsive Behavior

Standard Tailwind v4 breakpoints, unmodified (`sm` 640 / `md` 768 / `lg` 1024 / `xl` 1280 / `2xl` 1536). No custom breakpoint tokens exist. The Resume Builder and Cover Letter Builder both collapse from a two-pane `lg:flex-row` split to a single stacked column below `lg` — independent-scroll behavior (each pane scrolling separately, not the page) only applies at `lg` and above; below that, the page reverts to normal single-column scroll, since two independent panes don't make sense stacked on a phone.

## Iteration Guide

1. Before adding a new hardcoded radius, spacing, or font-size value, check this document's audit tables first — there's a real chance the value you need already exists as an unnamed orphan elsewhere.
2. `.t-h2` and `.t-body` were deleted as dead code (see Typography above) — if a future screen genuinely needs a 20px/700 heading step or a 15px/400 body size, re-add them from git history rather than reinventing new values from scratch.
3. New color needs: derive from `--clay` via `color-mix` if it's an accent variant; if it's a genuinely new semantic color (not yet covered by `--success`/`--info`/`--destructive`), add both a light and dark value to `:root`/`.dark` and a `@theme inline` mapping, matching the existing token's own naming pattern.
4. The résumé/cover-letter document (`template-styles.ts`, `/print/*`) is out of scope for every rule in this document except "Do: keep it decoupled." It is intentionally a second, separate design system.
5. When building a new primitive, check whether an existing one (Badge, Toggle, NavItem — all shipped with real usage gaps) already covers the need before adding a fourth unused component.

## Known Gaps — Consistency Audit

This section originally documented three load-bearing gaps between what's _defined_ and what's _actually used_. A consolidation pass fixed two of them; the third (spacing) is intact and still open.

1. ~~**Typography: three uncoordinated sizing systems.**~~ **Partially resolved.** The two dead tokens (`.t-h2`/`.t-body`, zero real usages) are deleted; the real dominant 13px body-copy size now has a name (`.t-body-sm`), migrated at all 9 genuine body-copy call sites with zero visual change. **Still open**: Tailwind's own default scale (`text-sm`/`text-xs`) remains the actual dominant sizing mechanism at 113 usages across ~40 files — a full migration of those onto the named `.t-*` scale was judged too large and too low-value to do as a mechanical sweep (see "Consolidated" under Typography above for the reasoning). A few smaller arbitrary literals (`text-[22px]`, `text-[11.5px]`, `text-[12.5px]`, `text-[10px]`) also remain un-named — each has only 2-5 real call sites, not yet enough to justify a dedicated token.
2. ~~**Border radius: a defined 7-step token scale that almost nothing actually references.**~~ **Resolved.** Every distinct radius value in the app is now a named token consumed by its real Tailwind class — see the Shapes section above for the full before/after. The original version of this finding also missed that `Toast` already had one real named-class consumer (`rounded-2xl`) — a reminder that even this audit's own numbers should be spot-checked against `grep`, not trusted on faith.
3. **Spacing has no semantic scale at all.** Colors, typography, and radius all have a named token layer now; spacing does not — it's raw Tailwind default values used directly, with the semantic scale from `docs/restyle-backlog.md` (`8·12·20·28·40·56`, section rhythm `88`) analyzed but never wired. Untouched by this pass — a spacing consolidation would mean auditing spacing usage across the entire app (hundreds of `gap-*`/`p-*`/`m-*` call sites) with far less confidence that every value maps to an intentional, nameable step, unlike radius where the real value set was small (9 distinct values) and cleanly separable.

Smaller, lower-stakes gaps (unchanged by this pass):

- `--secondary` and `--muted` share an identical light-mode value (#f1efeb) and only diverge in dark mode — not necessarily wrong, but worth a deliberate decision rather than a coincidence if a future light-mode redesign touches either.
- `--border` and `--input` have never diverged in value since introduction — `--input` may be vestigial.
- `--info` is defined (light/dark) with no real consumer anywhere in the app yet.
- Four primitives shipped with markedly thin usage: `Badge` (zero sites — no draft/sent-status or score concept exists to badge yet), `NavItem` and `Toggle` (one site each), `LoadingBars` (one site; `LoadingSkeleton` has three).
- No documented max-content-width or shared `<Container>` convention — every screen composes its own grid/flex layout from scratch.

None of the remaining gaps are "broken" — the app looks and behaves consistently to a user today. The risk was always compounding drift, not a visible bug: each new screen having several equally "normal-looking" ways to size something, with no way to tell from the code alone which one was intentional. Radius and the worst of typography's dead weight are now closed off; spacing and the Tailwind-default/`.t-*` split remain the two real open threads.
