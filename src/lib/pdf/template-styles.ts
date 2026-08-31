import type { CoverLetterTemplateId, TemplateId } from "@/lib/validations/resume";

// The single source of truth for what each resume template looks like —
// consumed identically by the live browser preview (ResumePreview, wrapped
// in a `.resume-sheet` element with this injected as a <style> tag) and the
// PDF export (the same component server-rendered to static HTML via
// react-dom/server, styled with this same string). One CSS string, one JSX
// tree, both renderers — see resume-preview.tsx and
// app/api/resumes/export/route.ts. Every selector is authored scoped under
// `.resume-sheet` (safe to inject into a live page alongside the rest of
// the app's own styles without leaking onto unrelated elements) — and
// getTemplateCss further scopes each block to `[data-template="<id>"]` at
// read time, so multiple simultaneously-mounted instances (the template
// gallery) don't cross-contaminate each other via the shared class name.
//
// One-page auto-fit (useOnePageFit, ../resume/use-one-page-fit.ts) works by
// setting a `data-fit-level` attribute on this same `.resume-sheet` element
// once it measures the content overflowing a one-page budget — the
// --fit-line-height/--fit-spacing-scale/--fit-font-scale custom properties
// below are what that attribute actually controls. Line-height is set once
// at the `.resume-sheet` level and relies on normal CSS inheritance to
// reach every child; spacing and font-size are threaded through calc() on
// each rule that needs them, since neither inherits/scales globally the way
// line-height does.
const FIT_LEVEL_CSS = `
  .resume-sheet[data-fit-level="1"] { --fit-line-height: 1.15; }
  .resume-sheet[data-fit-level="2"] { --fit-line-height: 1.15; --fit-spacing-scale: 0.75; }
  .resume-sheet[data-fit-level="3"] { --fit-line-height: 1.15; --fit-spacing-scale: 0.75; --fit-font-scale: 0.92; }
`;

// True paginated preview (Epic 13) — layered on top of Epic 5's
// compression above, never a replacement for it: compression still
// decides *how much* to shrink; this only decides how to *browse*
// whatever content is left afterward. `data-paginated="true"` is set by
// resume-preview.tsx only in the interactive builder preview (an opt-in
// prop, same pattern as data-fit-level/onFitChange) — PDF export, the
// public share page, and template-picker thumbnails never get it, so they
// keep the plain vertical flow they always have (PDF export already
// paginates natively via Puppeteer). `--page-column-width`/`--page-height`
// are set imperatively by use-paged-preview.ts, not part of any React
// `style` prop — see that hook for why turning this element into a CSS
// multi-column container is what makes the browser do the actual
// height-based page-splitting, no custom pagination algorithm needed.
// Left/right padding is zeroed here deliberately — see that same hook's
// comment for why the scroll stride and column-width must be numerically
// equal to avoid bleeding a sliver of the adjacent page into view, and why
// that means page margins can't also live on this box's left/right edges
// in this specific view.
const PAGINATION_CSS = `
  .resume-sheet[data-paginated="true"] {
    height: var(--page-height);
    padding-left: 0;
    padding-right: 0;
    column-width: var(--page-column-width);
    column-gap: 0;
    column-fill: auto;
    overflow: hidden;
  }
`;

// Professional/Essential route their two columns through .sidebar-stack/
// .main-stack (resume-preview.tsx) so each flows at its own independent
// height instead of desyncing via shared CSS Grid rows — which also means
// `.resume-sheet` itself stays `display: grid` there and can never be the
// multi-column box PAGINATION_CSS above turns it into (a box can't be a
// multicol formatting context and a grid container at once, and grid always
// wins). But a *child* of a grid container is under no such restriction —
// paginating each column element individually, rather than `.resume-sheet`
// as a whole, sidesteps the conflict entirely. use-paged-preview.ts sets
// these same --page-height/--page-column-width custom properties directly
// on each column element (not `.resume-sheet`) once it's one of these two
// templates, so this rule's job is only to turn that into an actual
// multi-column box exactly like PAGINATION_CSS does above.
const COLUMN_PAGINATION_CSS = `
  .resume-sheet[data-paginated="true"] .sidebar-stack,
  .resume-sheet[data-paginated="true"] .main-stack {
    height: var(--page-height);
    column-width: var(--page-column-width);
    column-gap: 0;
    column-fill: auto;
    overflow: hidden;
  }
`;

// So the column engine's automatic page-splitting never strands a single
// Employment/Education/custom entry half on one page and half on the
// next, or leaves a section heading orphaned at the very bottom of a page
// with none of its content following. Applied unconditionally (not only
// under [data-paginated="true"]) — it's a free improvement for the real
// PDF export's own native pagination too, which has the identical
// don't-split-an-entry concern and shares this exact CSS via the same
// render path (Epic 1).
const PAGE_BREAK_CSS = `
  .resume-sheet .entry { break-inside: avoid-column; }
  .resume-sheet h3 { break-after: avoid-column; }
`;

// Epic 14 — hidden by default so a template with no photo/proficiency-bar
// concept at all (minimal/modern/classic) never shows these elements;
// resume-preview.tsx renders them unconditionally in the one shared JSX
// tree (per this file's own "template = CSS only" invariant), only
// Essential's own TEMPLATE_CSS block below turns them visible.
const HIDDEN_BY_DEFAULT_CSS = `
  .resume-sheet .avatar { display: none; }
  .resume-sheet .level-bar { display: none; }
  .resume-sheet .entry-location { display: none; }
  .resume-sheet .detail-fields { display: none; }
  .resume-sheet .links-list { display: none; }
`;

// Epic 10 — universal once an .avatar actually contains a photo <img>,
// regardless of which template's own rules gave the circle its size:
// object-fit: cover crops the (already-square, server-resized) photo to
// fill it without distortion, and overflow: hidden on the avatar itself
// (not just border-radius) is what actually clips the image to the
// circle — border-radius alone doesn't clip a child element on its own.
const AVATAR_IMG_CSS = `
  .resume-sheet .avatar { overflow: hidden; box-sizing: border-box; }
  .resume-sheet .avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
`;

// Brand identity rollout — the résumé document is a genuinely separate
// design system from the app-chrome brand tokens (docs/restyle-backlog.md
// explicitly excludes /print/resume and /print/cover-letter from that
// rollout), so this is a literal white, not var(--document) — deliberately
// not coupling this file to the new token layer. Needed because
// .resume-sheet itself never set its own background; it silently inherited
// whichever ancestor container happened to wrap it, which meant the live
// builder preview went dark along with the rest of the app in dark mode —
// a real correctness bug once app-chrome dark mode became this different
// from Paper, not just a cosmetic mismatch (the doc's own explicit rule:
// "the résumé page itself — ALWAYS paper, in both modes").
// Same bug, same fix, one line added 2026-08-30 during the Resume Builder
// restyle's manual verification: .cover-letter-sheet had the identical gap
// (color set, no background) — invisible dark-on-dark text once the
// builder's cover-letter preview column got the same --canvas dark
// treatment as the resume preview.
const DOCUMENT_BACKGROUND_CSS = `
  .resume-sheet { background: #ffffff; }
  .cover-letter-sheet { background: #ffffff; }
`;

// Accent color (Epic 8a) — `--accent-color` is deliberately NOT set here.
// resume-preview.tsx sets it as an inline style on `.resume-sheet` itself,
// only when the resume has a real accentColor override; every `var(
// --accent-color, <template's own default>)` reference below falls back to
// that template's original built-in look otherwise, so this stays fully
// backward-compatible with every resume that predates the field.
//
// Text customization (Epic 8b) — `--user-line-height`/`--user-font-scale`
// follow the identical pattern, threaded as the *fallback* inside each
// `var(--fit-line-height, ...)`/`var(--fit-font-scale, ...)` reference
// rather than a competing override: useOnePageFit's compression levels
// still win outright whenever they're active (their own data-fit-level
// rules set --fit-line-height/--fit-font-scale directly, so those take
// precedence over any fallback chain), but the *uncompressed* baseline a
// manual choice describes now becomes what compression measures from and
// steps down out of, instead of always being the template's original
// hardcoded default — a user who manually picks a larger font simply
// reaches max-compression (and a second page) sooner, the same way a real
// word processor would behave, per the backlog's own recommendation.
// Font-family itself isn't threaded through here at all — resume-preview
// sets it as a plain inline `fontFamily` style, which already outranks
// any class-based rule's `font-family` declaration by CSS's normal
// cascade, without this file needing to know about font choices at all.
//
// Layout customization (Epic 8c) — --margin-tb/--margin-lr (page padding,
// inches) and --section-gap/--title-gap/--entry-gap/--content-gap
// (internal spacing, pt) follow the identical override-as-fallback
// pattern as --user-line-height/--user-font-scale above: each one is the
// *fallback* inside the property that already existed (page padding, or a
// `calc(<default>px * var(--fit-spacing-scale, 1))` expression), so a
// manual value becomes the new uncompressed baseline auto-fit's own
// spacing-scale level still multiplies down from when compression is
// active, rather than a second, competing spacing mechanism.

const TEMPLATE_CSS: Record<TemplateId, string> = {
  minimal: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: flex; align-items: center; gap: 16px; }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 64px; height: 64px; border-radius: 999px; flex: none; }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-color, #71717a); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .proficiency-list { display: block; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: inline; }
    .resume-sheet .proficiency-item:not(:last-child)::after { content: " · "; }
  `,
  modern: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: flex; align-items: center; gap: 16px; }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 64px; height: 64px; border-radius: 999px; flex: none; border: 2px solid var(--accent-color, #2563eb); }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; margin: 0; color: var(--accent-color, #2563eb); }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-color, #2563eb); margin: 0 0 var(--title-gap, 8px); border-left: 2px solid var(--accent-color, #2563eb); padding-left: 8px; }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .proficiency-list { display: block; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: inline; }
    .resume-sheet .proficiency-item:not(:last-child)::after { content: " · "; }
  `,
  classic: `
    .resume-sheet { font-family: Georgia, "Times New Roman", serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); text-align: center; line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: flex; flex-direction: column; align-items: center; gap: 8px; }
    .resume-sheet .name-block { width: 100%; }
    .resume-sheet .avatar:has(img) { display: flex; width: 64px; height: 64px; border-radius: 999px; }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; margin: 0; text-transform: uppercase; letter-spacing: 0.05em; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; text-align: left; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); text-align: left; border-top: 1px solid #e4e4e7; padding-top: 16px; }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent-color, #18181b); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .proficiency-list { display: block; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: inline; }
    .resume-sheet .proficiency-item:not(:last-child)::after { content: " · "; }
  `,
  // Epic 14 — the first template with a genuinely different *arrangement*
  // (a main column + a right-hand sidebar), not just different colors or
  // fonts.
  //
  // Originally routed each data-section straight to grid-column 1 or 2 as
  // individual grid items (relying on grid-auto-flow: dense to backfill
  // each column's own earliest open row). That produced a real bug: CSS
  // Grid items sharing a row still share that row's *height* — a long
  // Employment entry in the main column inflates whichever row Skills or
  // Languages happened to land in, pushing them down (sometimes onto a
  // second page) even with plenty of room left in the sidebar. No amount
  // of dense-packing fixes this: it only ever changes *which* row an item
  // starts in, never lets two columns' rows disagree on height.
  // resume-preview.tsx now groups each column's sections into one
  // .sidebar-stack/.main-stack element instead (the one deliberate
  // exception to "template = CSS only": those two wrapper elements exist
  // in the shared JSX only for this template and Professional). Each stack
  // is a single grid item, so its internal block flow sizes it completely
  // independently of the other column — no shared rows left to desync.
  essential: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 2fr 1fr; grid-auto-flow: dense; column-gap: 32px; align-content: start; }
    .resume-sheet .main-stack { grid-column: 1; }
    .resume-sheet .sidebar-stack { grid-column: 2; }
    .resume-sheet .avatar { display: flex; align-items: center; justify-content: center; width: 56px; height: 56px; border-radius: 999px; background: var(--accent-color, #2563eb); color: #fff; font-size: 18px; font-weight: 600; margin: 0 0 8px; }
    .resume-sheet h1 { font-size: calc(22px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #52525b; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0 0 calc(16px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-color, #2563eb); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet [data-section="skills"] .proficiency-list,
    .resume-sheet [data-section="languages"] .proficiency-list,
    .resume-sheet [data-section="custom"] .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet [data-section="skills"] .proficiency-item,
    .resume-sheet [data-section="languages"] .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); }
    /* Direct user feedback (2026-08-30): a continuous fill bar doesn't
    communicate "which level out of 5" at a glance — split into 5 discrete
    dashes instead, resume.io-style, so the count itself is the reading.
    One track element (repeating-linear-gradient draws 5 muted 8px dashes
    with 2px gaps, in fixed px so the pattern never depends on the box's
    own width) plus one same-size ::after overlay drawing the identical
    dash pattern in the accent color, revealed left-to-right per level via
    clip-path — clip-path only masks what's visible, it doesn't resize the
    box, so the overlay's own gradient stays pixel-aligned with the track
    underneath regardless of which level is showing. */
    .resume-sheet .level-bar { display: block; position: relative; height: 4px; width: 48px; margin-top: 3px; background-image: repeating-linear-gradient(to right, #e4e4e7 0 8px, transparent 8px 10px); }
    .resume-sheet .level-bar::after { content: ""; position: absolute; inset: 0; background-image: repeating-linear-gradient(to right, var(--accent-color, #2563eb) 0 8px, transparent 8px 10px); }
    .resume-sheet .level-bar[data-level="1"]::after { clip-path: inset(0 80% 0 0); }
    .resume-sheet .level-bar[data-level="2"]::after { clip-path: inset(0 60% 0 0); }
    .resume-sheet .level-bar[data-level="3"]::after { clip-path: inset(0 40% 0 0); }
    .resume-sheet .level-bar[data-level="4"]::after { clip-path: inset(0 20% 0 0); }
    .resume-sheet .level-bar[data-level="5"]::after { clip-path: inset(0 0 0 0); }
    /* .resume-sheet itself stays display:grid even when paginated (a box
    can't be a multicol formatting context and a grid container at once,
    and grid always wins) — so it must opt out of PAGINATION_CSS's own
    height/overflow:hidden, which would otherwise clip it to one page's
    height outright. Pagination instead happens one level down, on
    .sidebar-stack/.main-stack individually (COLUMN_PAGINATION_CSS) — each
    is a plain block box, not a grid container itself, so each is free to
    become its own multi-column page-flip surface. This rule just lets
    .resume-sheet grow to whatever height its now individually-paginated
    children need. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
  // Pixel-matched to the user's own reference résumé (design-reference/
  // Gliga_Dumitru_-_Senior_Software_Engineer-3.pdf, kept locally, never
  // committed): a left sidebar (Essential's is on the right), a bordered
  // name box in the main column, individually labeled detail fields and a
  // real clickable link list in the sidebar (not the shared flat `.contact`
  // line), and a dot-style proficiency rating instead of the dash bar every
  // other template shares. Same .sidebar-stack/.main-stack independent-
  // column-flow mechanism Essential established — see that block's own
  // comment for why (a real CSS Grid row-height-desync bug the wrapper
  // elements exist to fix).
  //
  // The sidebar's background needs to bleed to the true left/top/bottom
  // edge of the page, not just the padding-inset content area (the
  // reference's own gray reaches every edge) — achieved without any extra
  // wrapper element by painting the split directly on .resume-sheet's own
  // background (which, by CSS's own default background-origin:padding-box,
  // already covers the full box including its padding) rather than on a
  // grid child. The split point has to fall exactly on the sidebar
  // column's own right edge for the color change to land where the grid
  // actually breaks: grid-template-columns' fixed 220px is measured from
  // the *content* box (inside the padding), so the gradient's stop is
  // `var(--margin-lr) + 220px` from the *padding* box's edge — not just
  // 220px — to account for that offset. Confirmed by direct measurement in
  // Chrome (not assumed), including with a non-default margin set via
  // Customize > Layout.
  professional: `
    .resume-sheet { font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.55)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 220px 1fr; grid-auto-flow: dense; column-gap: 28px; align-content: start; background-image: linear-gradient(to right, #f1f0ee 0, #f1f0ee calc(var(--margin-lr, 48px) + 220px), #ffffff calc(var(--margin-lr, 48px) + 220px), #ffffff 100%); }
    /* Spans both columns (not just column 2) so it occupies the *entire*
    first grid row — the reference shows the sidebar's first section
    (Details) starting level with Profile, not at the very top of the
    page next to the name box. Grid auto-placement always looks for the
    next open cell: once row 1 is fully claimed by this spanning item,
    .sidebar-stack/.main-stack (auto-placed, no explicit grid-row of their
    own) naturally start from row 2 in both columns — no manual
    row-numbering needed. Confirmed by direct comparison against the
    reference in Chrome, not assumed. */
    .resume-sheet [data-section="name"] { grid-column: 1 / -1; }
    .resume-sheet .sidebar-stack { grid-column: 1; }
    .resume-sheet .main-stack { grid-column: 2; }
    .resume-sheet .contact { display: none; }
    .resume-sheet .avatar:has(img) { display: flex; width: 72px; height: 72px; border-radius: 999px; margin: 0 auto calc(12px * var(--fit-spacing-scale, 1)); }
    /* justify-self: end — the header spans the full row (both columns)
    now, but the reference's box sits only in the white/main portion,
    right-aligned to the page's own right margin, with the gray sidebar
    empty beside it at that height. Shrinks the item to its own content
    width and pins it to the row's end edge, rather than centering across
    the full page width. align-items/text-align: flex-end/right (not
    center) so the headline underneath right-aligns flush with the name
    box's own right edge too, instead of centering under it — a real user-
    reported mismatch against the reference, confirmed by comparing an
    exported PDF side-by-side with it. */
    .resume-sheet .header-block { display: flex; flex-direction: column; align-items: flex-end; text-align: right; justify-self: end; margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); }
    .resume-sheet h1 { display: inline-block; border: 1.5px solid #18181b; padding: 14px 32px; font-size: calc(20px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; margin: 0; }
    .resume-sheet .headline { margin: calc(10px * var(--fit-spacing-scale, 1)) 0 0; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); letter-spacing: 0.12em; text-transform: uppercase; color: #52525b; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    /* No <h3> exists for the summary paragraph in the shared JSX (every
    other template just runs straight from the header into an unlabeled
    paragraph) — the reference needs a real "Profile" section label there,
    so this is generated as CSS content on a ::before pseudo-element rather
    than adding a heading no other template wants, keeping the change
    scoped to this one template's own CSS block. */
    .resume-sheet [data-section="summary"]::before { content: "Profile"; display: block; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent-color, #18181b); margin: 0 0 var(--title-gap, 10px); padding-bottom: 6px; border-bottom: 1.5px solid #d4d4d8; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent-color, #18181b); margin: 0 0 var(--title-gap, 10px); padding-bottom: 6px; border-bottom: 1.5px solid #d4d4d8; }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 14px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 16px; }
    .resume-sheet .entry-title { font-weight: 700; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-location { display: inline; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #52525b; }
    .resume-sheet .entry-meta { flex-basis: 100%; order: 3; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: var(--content-gap, 6px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .detail-fields, .resume-sheet .links-list { display: block; }
    .resume-sheet .detail-field { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(10px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .detail-label { display: block; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; font-size: calc(9px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; margin-bottom: 2px; }
    .resume-sheet .detail-value { display: block; overflow-wrap: break-word; }
    .resume-sheet .links-list-item { display: block; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: var(--accent-color, #18181b); text-decoration: underline; margin-bottom: calc(6px * var(--fit-spacing-scale, 1)); }
    .resume-sheet [data-section="skills"] .proficiency-list,
    .resume-sheet [data-section="languages"] .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet [data-section="skills"] .proficiency-item,
    .resume-sheet [data-section="languages"] .proficiency-item { display: block; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); }
    /* Dot-style proficiency rating, matching the reference's own filled/
    hollow-circle scale — same two-layer track+::after-overlay clip-path
    technique the shared dash design (minimal/modern/classic/essential)
    uses, just with five explicit radial-gradient circles standing in for
    the dashes' single repeating-linear-gradient, since a circle can't be
    expressed as a repeating *linear* pattern the way a dash can. */
    .resume-sheet .level-bar { display: block; position: relative; width: 46px; height: 6px; margin-top: 4px; background-image: radial-gradient(circle 3px at 3px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 13px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 23px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 33px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 43px 3px, #d4d4d8 99%, transparent 100%); }
    .resume-sheet .level-bar::after { content: ""; position: absolute; inset: 0; background-image: radial-gradient(circle 3px at 3px 3px, var(--accent-color, #18181b) 99%, transparent 100%), radial-gradient(circle 3px at 13px 3px, var(--accent-color, #18181b) 99%, transparent 100%), radial-gradient(circle 3px at 23px 3px, var(--accent-color, #18181b) 99%, transparent 100%), radial-gradient(circle 3px at 33px 3px, var(--accent-color, #18181b) 99%, transparent 100%), radial-gradient(circle 3px at 43px 3px, var(--accent-color, #18181b) 99%, transparent 100%); }
    .resume-sheet .level-bar[data-level="1"]::after { clip-path: inset(0 80% 0 0); }
    .resume-sheet .level-bar[data-level="2"]::after { clip-path: inset(0 60% 0 0); }
    .resume-sheet .level-bar[data-level="3"]::after { clip-path: inset(0 40% 0 0); }
    .resume-sheet .level-bar[data-level="4"]::after { clip-path: inset(0 20% 0 0); }
    .resume-sheet .level-bar[data-level="5"]::after { clip-path: inset(0 0 0 0); }
    /* Same CSS-Grid/multicol-pagination incompatibility as Essential —
    see that template's own comment for the full reasoning. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
};

// Scopes every rule to `.resume-sheet[data-template="<id>"]` rather than
// the bare `.resume-sheet` each TEMPLATE_CSS block is authored with — a
// real bug, found via Epic 8a's new template gallery (multiple
// ResumePreview instances mounted at once for the first time): every
// instance injects its own <style> tag, but since they all target the
// identical unscoped `.resume-sheet h1` selector, the browser's cascade
// applies whichever <style> tag is *last in the DOM* to every matching
// element on the page, not just its own — e.g. modern's h1 color was
// winning for every thumbnail regardless of that thumbnail's own
// template, confirmed via getComputedStyle in a live page, not assumed.
// PDF export/share page only ever render one instance, so it never
// surfaced there — this is the resume-preview.tsx `data-template`
// attribute's other half; see that file for where it's actually set.
export function getTemplateCss(templateId: TemplateId) {
  const scoped = TEMPLATE_CSS[templateId].replaceAll(
    ".resume-sheet",
    `.resume-sheet[data-template="${templateId}"]`,
  );
  return (
    DOCUMENT_BACKGROUND_CSS +
    scoped +
    FIT_LEVEL_CSS +
    PAGE_BREAK_CSS +
    HIDDEN_BY_DEFAULT_CSS +
    AVATAR_IMG_CSS +
    PAGINATION_CSS +
    COLUMN_PAGINATION_CSS
  );
}

// Same reasoning as TEMPLATE_CSS above, for CoverLetterPreview /
// export-cover-letter/route.ts. No one-page-fit here — the PRD's
// auto-compression is specifically a resume best practice (§5.5/§5.6/§17.1),
// not something cover letters need the same way.
const COVER_LETTER_CSS: Record<CoverLetterTemplateId, string> = {
  formal: `
    .cover-letter-sheet { font-family: Georgia, "Times New Roman", serif; color: #18181b; padding: 56px; font-size: 13px; line-height: 1.6; }
    .cover-letter-sheet .sender { font-weight: 600; }
    .cover-letter-sheet .contact { color: #52525b; font-size: 12px; margin: 2px 0 0; }
    .cover-letter-sheet .date { margin: 24px 0; color: #52525b; }
    .cover-letter-sheet .body p { margin: 0 0 14px; }
    .cover-letter-sheet .body ul { margin: 0 0 14px; padding-left: 20px; list-style-type: disc; }
    .cover-letter-sheet .body ol { margin: 0 0 14px; padding-left: 20px; list-style-type: decimal; }
  `,
  modern: `
    .cover-letter-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 56px; font-size: 13px; line-height: 1.6; }
    .cover-letter-sheet .sender { font-weight: 600; color: #2563eb; }
    .cover-letter-sheet .contact { color: #52525b; font-size: 12px; margin: 2px 0 0; }
    .cover-letter-sheet .date { margin: 24px 0; color: #52525b; }
    .cover-letter-sheet .body p { margin: 0 0 14px; }
    .cover-letter-sheet .body ul { margin: 0 0 14px; padding-left: 20px; list-style-type: disc; }
    .cover-letter-sheet .body ol { margin: 0 0 14px; padding-left: 20px; list-style-type: decimal; }
  `,
};

export function getCoverLetterCss(templateId: CoverLetterTemplateId) {
  return DOCUMENT_BACKGROUND_CSS + COVER_LETTER_CSS[templateId];
}
