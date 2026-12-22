import type { CoverLetterTemplateId, TemplateId } from "@/lib/validations/resume";

// Single source of truth for template CSS — shared by the live preview and
// the PDF export (same component, same string), scoped under `.resume-sheet`
// so it's safe to inject alongside the app's own styles.
//
// useOnePageFit sets a `data-fit-level` attribute when content overflows one
// page; these custom properties are what that attribute controls.
// Line-height inherits from `.resume-sheet` normally, but spacing/font-size
// don't inherit that way, so they're threaded through calc() per rule.
//
// --fit-line-height/--fit-font-scale are min(compression target, user's own
// value), not a flat override — a flat override completely discards the
// Text settings panel's line-height slider and S/M/L font-size buttons the
// moment any compression kicks in (which is most of the time for a resume
// long enough to need it), so both controls looked dead: every slider
// position rendered the identical 1.15 line-height, and "S" rendered the
// identical 0.92 scale as "M"/"L". min() lets a user value already at or
// below the compression target pass through untouched (the controls become
// live again once their value is at least as compressed as the target)
// while still clamping larger/looser values down to fit, same as before.
const FIT_LEVEL_CSS = `
  .resume-sheet[data-fit-level="1"] { --fit-line-height: min(1.15, var(--user-line-height, 1.15)); }
  .resume-sheet[data-fit-level="2"] { --fit-line-height: min(1.15, var(--user-line-height, 1.15)); --fit-spacing-scale: 0.75; }
  .resume-sheet[data-fit-level="3"] { --fit-line-height: min(1.15, var(--user-line-height, 1.15)); --fit-spacing-scale: 0.75; --fit-font-scale: min(0.92, var(--user-font-scale, 0.92)); }
`;

// Paginated preview, opt-in via `data-paginated="true"` (set only by the
// interactive builder preview; PDF export/share page/thumbnails keep plain
// flow). Turns the sheet into a CSS multi-column box so the browser does
// the actual page-splitting — see use-paged-preview.ts for how
// --page-column-width/--page-height get set. Padding is zeroed here because
// the scroll stride must equal the column width exactly, or an adjacent
// page bleeds into view.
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

// Professional/Essential keep `.resume-sheet` as `display: grid` (a box
// can't be both a grid container and a multicol container), so their two
// columns (.sidebar-stack/.main-stack) get paginated individually instead —
// each is a plain block box free to become its own multi-column surface.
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

// Keeps the column engine's page-splitting from stranding an entry half on
// one page or orphaning a heading at the bottom of one. Applied
// unconditionally since PDF export's native pagination has the same
// don't-split-an-entry concern — but that's a *page* fragmentation context,
// not a *column* one, so `avoid-column` alone is a no-op there; `avoid`
// covers both. Without it, a skill/language row that lands on a real PDF
// page boundary gets its level-bar dots sliced clean in half by the page
// edge, rendering as flattened half-circles instead of round dots.
const PAGE_BREAK_CSS = `
  .resume-sheet .entry { break-inside: avoid; }
  .resume-sheet .proficiency-item { break-inside: avoid; }
  .resume-sheet h3 { break-after: avoid-column; }
`;

// Hidden by default so templates with no photo/detail-fields/etc. concept
// don't show them — resume-preview.tsx renders these unconditionally in one
// shared JSX tree, so a template's own CSS block turns them visible.
const HIDDEN_BY_DEFAULT_CSS = `
  .resume-sheet .avatar { display: none; }
  .resume-sheet .level-bar { display: none; }
  .resume-sheet .entry-location { display: none; }
  .resume-sheet .detail-fields { display: none; }
  .resume-sheet .links-list { display: none; }
`;

// overflow: hidden on the avatar (not just border-radius) is what actually
// clips the photo to the circle — border-radius alone doesn't clip a child.
const AVATAR_IMG_CSS = `
  .resume-sheet .avatar { overflow: hidden; box-sizing: border-box; }
  .resume-sheet .avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
`;

// Literal white, not var(--document) — the résumé document is always paper
// in both light and dark mode, independent of app-chrome theming. Without
// this, .resume-sheet inherited its ancestor's background and went dark
// along with the rest of the app in dark mode. .cover-letter-sheet had the
// same gap for the same reason.
const DOCUMENT_BACKGROUND_CSS = `
  .resume-sheet { background: #ffffff; }
  .cover-letter-sheet { background: #ffffff; }
`;

// `--accent-color` isn't set here — resume-preview.tsx sets it inline only
// when the resume has an override, so every `var(--accent-color, <default>)`
// below falls back to the template's built-in look otherwise.
//
// --user-line-height/--user-font-scale are threaded as the fallback inside
// each --fit-line-height/--fit-font-scale reference, not a competing
// override: useOnePageFit's compression still wins whenever active, but a
// manual choice becomes the new uncompressed baseline it steps down from.
// Font-family isn't threaded through CSS at all — resume-preview sets it as
// a plain inline style, which already outranks any class-based rule.
//
// --margin-tb/--margin-lr and --section-gap/--title-gap/--entry-gap/
// --content-gap follow the same override-as-fallback pattern, so a manual
// value becomes the new baseline auto-fit's spacing-scale multiplies down
// from, rather than a second, competing spacing mechanism.

const TEMPLATE_CSS: Record<TemplateId, string> = {
  minimal: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: flex; align-items: center; gap: 16px; }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 64px; height: 64px; border-radius: 999px; flex: none; }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-color, #71717a); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; }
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
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-color, #2563eb); margin: 0 0 var(--title-gap, 8px); border-left: 2px solid var(--accent-color, #2563eb); padding-left: 8px; }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; }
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
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; text-align: left; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); text-align: left; border-top: 1px solid #e4e4e7; padding-top: 16px; }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent-color, #18181b); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .proficiency-list { display: block; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: inline; }
    .resume-sheet .proficiency-item:not(:last-child)::after { content: " · "; }
  `,
  // Main column + right sidebar. Sections are grouped into one .sidebar-
  // stack/.main-stack grid item per column (resume-preview.tsx) rather than
  // placed as individual grid items — items sharing a Grid row still share
  // that row's height, so a long entry in one column was pushing the other
  // column's content down even with room to spare. One item per column
  // sizes each independently.
  essential: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 2fr 1fr; grid-auto-flow: dense; column-gap: 32px; align-content: start; }
    .resume-sheet .main-stack { grid-column: 1; }
    .resume-sheet .sidebar-stack { grid-column: 2; }
    .resume-sheet .avatar { display: flex; align-items: center; justify-content: center; width: 56px; height: 56px; border-radius: 999px; background: var(--accent-color, #2563eb); color: #fff; font-size: 18px; font-weight: 600; margin: 0 0 8px; }
    .resume-sheet h1 { font-size: calc(22px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #52525b; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0 0 calc(16px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-color, #2563eb); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; }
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
    /* 5 discrete dashes (not a continuous fill bar) so the count itself
    reads as "level N of 5". Track + an accent-colored ::after overlay,
    revealed left-to-right via clip-path so the overlay stays pixel-aligned
    with the track underneath at any level. */
    .resume-sheet .level-bar { display: block; position: relative; height: 4px; width: 48px; margin-top: 3px; background-image: repeating-linear-gradient(to right, #e4e4e7 0 8px, transparent 8px 10px); }
    .resume-sheet .level-bar::after { content: ""; position: absolute; inset: 0; background-image: repeating-linear-gradient(to right, var(--accent-color, #2563eb) 0 8px, transparent 8px 10px); }
    .resume-sheet .level-bar[data-level="1"]::after { clip-path: inset(0 80% 0 0); }
    .resume-sheet .level-bar[data-level="2"]::after { clip-path: inset(0 60% 0 0); }
    .resume-sheet .level-bar[data-level="3"]::after { clip-path: inset(0 40% 0 0); }
    .resume-sheet .level-bar[data-level="4"]::after { clip-path: inset(0 20% 0 0); }
    .resume-sheet .level-bar[data-level="5"]::after { clip-path: inset(0 0 0 0); }
    /* .resume-sheet stays display:grid even when paginated, so it opts out
    of PAGINATION_CSS's height/overflow:hidden (pagination happens one level
    down, per-column, via COLUMN_PAGINATION_CSS) and grows to fit instead. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
  // Left sidebar, a bordered name box in the main column, labeled detail
  // fields + a real link list in the sidebar, dot-style proficiency instead
  // of the shared dash bar. Same .sidebar-stack/.main-stack mechanism as
  // Essential.
  //
  // The sidebar background is painted on .resume-sheet's own background
  // (which already covers the padding box) rather than a grid child, so it
  // bleeds to the true page edge. The gradient's stop is
  // `var(--margin-lr) + 220px` — not just 220px — since the grid's 220px
  // column width is measured from the content box, inside the padding.
  professional: `
    .resume-sheet { font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.55)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 220px 1fr; grid-auto-flow: dense; column-gap: 28px; align-content: start; background-image: linear-gradient(to right, #f1f0ee 0, #f1f0ee calc(var(--margin-lr, 48px) + 220px), #ffffff calc(var(--margin-lr, 48px) + 220px), #ffffff 100%); }
    /* Spans both columns so it claims the entire first grid row — the
    sidebar's first section should start level with Profile, not at the
    very top next to the name box. Grid auto-placement then starts
    .sidebar-stack/.main-stack from row 2 with no manual row numbering. */
    .resume-sheet [data-section="name"] { grid-column: 1 / -1; }
    .resume-sheet .sidebar-stack { grid-column: 1; }
    .resume-sheet .main-stack { grid-column: 2; }
    .resume-sheet .contact { display: none; }
    .resume-sheet .avatar:has(img) { display: flex; width: 72px; height: 72px; border-radius: 999px; margin: 0 auto calc(12px * var(--fit-spacing-scale, 1)); }
    /* justify-self: end shrinks the header to its content width and pins it
    to the main column's right edge, instead of centering across the full
    spanned row. flex-end/right alignment keeps the headline flush with the
    name box's right edge too. */
    .resume-sheet .header-block { display: flex; flex-direction: column; align-items: flex-end; text-align: right; justify-self: end; margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); }
    .resume-sheet h1 { display: inline-block; border: 1.5px solid #18181b; padding: 14px 32px; font-size: calc(20px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; margin: 0; }
    .resume-sheet .headline { margin: calc(10px * var(--fit-spacing-scale, 1)) 0 0; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); letter-spacing: 0.12em; text-transform: uppercase; color: #52525b; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.55); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    /* No <h3> exists for the summary in the shared JSX — this template's
    "Profile" label is generated as CSS content on ::before instead of
    adding a heading no other template wants. */
    .resume-sheet [data-section="summary"]::before { content: "Profile"; display: block; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent-color, #18181b); margin: 0 0 var(--title-gap, 10px); padding-bottom: 6px; border-bottom: 1.5px solid #d4d4d8; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase; color: var(--accent-color, #18181b); margin: 0 0 var(--title-gap, 10px); padding-bottom: 6px; border-bottom: 1.5px solid #d4d4d8; }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 14px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 16px; }
    .resume-sheet .entry-title { font-weight: 700; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-location { display: inline; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #52525b; }
    .resume-sheet .entry-meta { flex-basis: 100%; order: 3; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.55); margin: var(--content-gap, 6px) 0 0; }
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
    /* Dot-style proficiency — same track+::after-overlay clip-path
    technique as the shared dash design, but with explicit radial-gradient
    circles since a circle can't be expressed as a repeating linear
    pattern. */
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
  // "The safe default a first-timer reaches for" — conventional ATS-safe
  // layout, name top-left/photo top-right (row-reverse + space-between,
  // not a DOM reorder — screen readers and ATS parsers still read name
  // before photo), thin accent underline under each section label, and a
  // plain wrapping tag grid for skills (no rating bars — a rated skill is
  // a known point of recruiter skepticism, see the design brief).
  signal: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: flex; flex-direction: row-reverse; align-items: flex-start; justify-content: space-between; gap: 16px; }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 56px; height: 56px; border-radius: 999px; flex: none; }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; color: var(--accent-color, #2e4b7a); }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-color, #2e4b7a); margin: 0 0 var(--title-gap, 8px); padding-bottom: 4px; border-bottom: 1.5px solid var(--accent-color, #2e4b7a); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    /* Wrapping tag grid, not the shared inline " · "-joined list — each
    skill reads as its own small chip. */
    .resume-sheet .proficiency-list { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); background: #f4f4f5; border-radius: 4px; padding: 3px 10px; }
  `,
  // The plainest template on offer, by design — no photo (the shared
  // avatar slot simply never gets un-hidden here, see TEMPLATE_METADATA's
  // own comment), accent-colored labels with no rule/underline, generous
  // whitespace doing the separating work instead. One-per-line skills,
  // zero rating visual.
  fieldnote: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.5)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: block; }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; color: var(--accent-color, #a85f2b); }
    .resume-sheet .headline { color: #52525b; margin: calc(4px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(10px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: calc(24px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 32px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; color: var(--accent-color, #a85f2b); margin: 0 0 var(--title-gap, 12px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 16px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    /* One skill per line, no separator, no rating — the plainest possible
    treatment, matching this template's whole reason for existing. */
    .resume-sheet .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: block; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(4px * var(--fit-spacing-scale, 1)); }
  `,
  // Large serif display name, photo top-right (same row-reverse technique
  // as Signal), and a numbered-circle prefix on every real section
  // heading — a CSS counter on <h3>, not manual numbering, so it can never
  // drift out of sync with section reordering. Only real <h3> sections get
  // a number; the summary paragraph has no heading of its own in the
  // shared JSX (unlike Professional/Essential's sidebar, nothing here
  // depends on a manufactured label for it, so it stays un-numbered rather
  // than inventing one). Skills use a 5-dot rating (reusing Professional's
  // own radial-gradient-dot technique) instead of the shared dash bar.
  numeral: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.45)); overflow-wrap: break-word; word-break: break-word; counter-reset: section-num; }
    .resume-sheet .header-block { display: flex; flex-direction: row-reverse; align-items: flex-start; justify-content: space-between; gap: 16px; }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 60px; height: 60px; border-radius: 999px; flex: none; }
    .resume-sheet h1 { font-family: Georgia, "Times New Roman", serif; font-size: calc(30px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; line-height: 1.1; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: calc(6px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(10px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.45); margin: calc(20px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { display: flex; align-items: center; gap: 8px; counter-increment: section-num; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #18181b; margin: 0 0 var(--title-gap, 10px); }
    .resume-sheet h3::before { content: counter(section-num); display: inline-flex; align-items: center; justify-content: center; flex: none; width: 18px; height: 18px; border-radius: 999px; background: var(--accent-color, #7a4a5a); color: #fff; font-size: 10px; font-weight: 700; }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.45); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .level-bar { display: block; position: relative; width: 46px; height: 6px; margin-top: 4px; background-image: radial-gradient(circle 3px at 3px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 13px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 23px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 33px 3px, #d4d4d8 99%, transparent 100%), radial-gradient(circle 3px at 43px 3px, #d4d4d8 99%, transparent 100%); }
    .resume-sheet .level-bar::after { content: ""; position: absolute; inset: 0; background-image: radial-gradient(circle 3px at 3px 3px, var(--accent-color, #7a4a5a) 99%, transparent 100%), radial-gradient(circle 3px at 13px 3px, var(--accent-color, #7a4a5a) 99%, transparent 100%), radial-gradient(circle 3px at 23px 3px, var(--accent-color, #7a4a5a) 99%, transparent 100%), radial-gradient(circle 3px at 33px 3px, var(--accent-color, #7a4a5a) 99%, transparent 100%), radial-gradient(circle 3px at 43px 3px, var(--accent-color, #7a4a5a) 99%, transparent 100%); }
    .resume-sheet .level-bar[data-level="1"]::after { clip-path: inset(0 80% 0 0); }
    .resume-sheet .level-bar[data-level="2"]::after { clip-path: inset(0 60% 0 0); }
    .resume-sheet .level-bar[data-level="3"]::after { clip-path: inset(0 40% 0 0); }
    .resume-sheet .level-bar[data-level="4"]::after { clip-path: inset(0 20% 0 0); }
    .resume-sheet .level-bar[data-level="5"]::after { clip-path: inset(0 0 0 0); }
  `,
  // A full-bleed color band across the top holding photo + name + title in
  // white, then plain white body below split into a narrow left column
  // (Skills/Languages) and wide right column (Profile/Experience/
  // Education) — same .sidebar-stack/.main-stack mechanism as Essential.
  // The band bleeds to the true page edge via negative margins matching
  // .resume-sheet's own padding, same trick Professional's own background-
  // image gradient uses for the same reason (the padding box would
  // otherwise leave a plain-white margin around a "full-width" band).
  banner: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 1fr 2fr; grid-auto-flow: dense; column-gap: 32px; align-content: start; }
    .resume-sheet .header-block { grid-column: 1 / -1; display: flex; align-items: center; gap: 20px; background: var(--accent-color, #3b6e5c); color: #fff; margin: calc(-1 * var(--margin-tb, 48px)) calc(-1 * var(--margin-lr, 48px)) calc(24px * var(--fit-spacing-scale, 1)); padding: 32px var(--margin-lr, 48px); }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 72px; height: 72px; border-radius: 12px; flex: none; }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; color: #fff; }
    .resume-sheet .headline { color: rgba(255, 255, 255, 0.85); margin: calc(4px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .contact { grid-column: 1 / -1; color: #52525b; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0 0 calc(16px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .sidebar-stack { grid-column: 1; }
    .resume-sheet .main-stack { grid-column: 2; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: 0 0 calc(16px * var(--fit-spacing-scale, 1)); white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-color, #3b6e5c); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet [data-section="skills"] .proficiency-list,
    .resume-sheet [data-section="languages"] .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet [data-section="skills"] .proficiency-item,
    .resume-sheet [data-section="languages"] .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); }
    /* Same CSS-Grid/multicol-pagination incompatibility as Essential —
    see that template's own comment for the full reasoning. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
  // The photo-less counterpart to Banner — same full-bleed band mechanism,
  // opposite personality: near-black, no photo (never un-hides the
  // avatar), muted palette throughout. Single column; the band carries all
  // the visual weight so the body stays quiet.
  foundry: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: block; background: #26282b; color: #fff; margin: calc(-1 * var(--margin-tb, 48px)) calc(-1 * var(--margin-lr, 48px)) calc(24px * var(--fit-spacing-scale, 1)); padding: 32px var(--margin-lr, 48px); }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; color: #fff; }
    .resume-sheet .headline { color: rgba(255, 255, 255, 0.75); margin: calc(4px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0 0 var(--title-gap, 8px); color: #18181b; }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    /* Thick bar rating, two-column — a heavier visual than the shared dash
    bar, matching this template's bolder header treatment. */
    .resume-sheet .proficiency-list { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .level-bar { display: block; position: relative; height: 5px; width: 100%; margin-top: 4px; background: #e4e4e7; }
    .resume-sheet .level-bar::after { content: ""; position: absolute; inset: 0; background: #26282b; }
    .resume-sheet .level-bar[data-level="1"]::after { clip-path: inset(0 80% 0 0); }
    .resume-sheet .level-bar[data-level="2"]::after { clip-path: inset(0 60% 0 0); }
    .resume-sheet .level-bar[data-level="3"]::after { clip-path: inset(0 40% 0 0); }
    .resume-sheet .level-bar[data-level="4"]::after { clip-path: inset(0 20% 0 0); }
    .resume-sheet .level-bar[data-level="5"]::after { clip-path: inset(0 0 0 0); }
  `,
  // The one template where the accent color is the page background, not a
  // detail on top of it — the boldest option in the set. Overrides
  // DOCUMENT_BACKGROUND_CSS's shared white .resume-sheet background (later
  // in source order + a [data-template] attribute selector both give this
  // rule the win). Puppeteer's printBackground:true (render-pdf.ts) is what
  // actually makes a full-bleed background print reliably — a real
  // browser's own print dialog silently strips backgrounds by default,
  // but that's not the code path PDF export uses here.
  fullstop: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; background: var(--accent-color, #8a4a2e); color: #fff; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
    .resume-sheet .header-block { display: flex; align-items: center; gap: 16px; }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 56px; height: 56px; border-radius: 999px; flex: none; border: 2px solid rgba(255, 255, 255, 0.4); }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; color: #fff; }
    .resume-sheet .headline { color: rgba(255, 255, 255, 0.8); margin: 2px 0 0; }
    .resume-sheet .contact { color: rgba(255, 255, 255, 0.75); font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    /* No second color to reach for on top of the accent background — set
    apart from body text by size and letter-spacing only, per the brief. */
    .resume-sheet h3 { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.04em; color: #fff; margin: 0 0 var(--title-gap, 10px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 500; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: rgba(255, 255, 255, 0.7); white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.4); margin: var(--content-gap, 4px) 0 0; color: rgba(255, 255, 255, 0.9); }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: #fff; text-decoration: underline; }
    .resume-sheet .proficiency-list { display: block; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: inline; }
    .resume-sheet .proficiency-item:not(:last-child)::after { content: " · "; color: rgba(255, 255, 255, 0.5); }
  `,
  // "Reads as senior/executive through structure and restraint" — plain
  // bold headings, no underline/fill/counter decoration anywhere except a
  // single thin rule under Employment (a quiet nod to a timeline, not the
  // literal Gantt-style chart resume.io uses — deliberately simplified per
  // the design brief). Single column overall, but Skills and Languages sit
  // in a two-up CSS Grid row: every other section spans the full width
  // (grid-column: 1 / -1), so Grid auto-placement only ever offers the
  // narrow 1fr/1fr tracks to those two — when they're adjacent (the default
  // section order) they pair up into one row; if a user reorders them apart,
  // each still renders correctly, just alone in its own half-width row.
  council: `
    .resume-sheet { font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.45)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 1fr 1fr; column-gap: 24px; align-content: start; }
    .resume-sheet .header-block,
    .resume-sheet .summary,
    .resume-sheet [data-section="employment"],
    .resume-sheet [data-section="education"],
    .resume-sheet [data-section="custom"] { grid-column: 1 / -1; }
    .resume-sheet [data-section="skills"],
    .resume-sheet [data-section="languages"] { grid-column: span 1; }
    .resume-sheet .header-block { display: flex; align-items: center; gap: 16px; }
    .resume-sheet .name-block { flex: 1 1 auto; min-width: 0; }
    .resume-sheet .avatar:has(img) { display: flex; width: 64px; height: 64px; border-radius: 999px; flex: none; }
    .resume-sheet h1 { font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.01em; margin: 0; color: var(--accent-color, #1c1e22); }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: calc(8px * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.45); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); min-width: 0; }
    .resume-sheet h3 { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--accent-color, #1c1e22); margin: 0 0 var(--title-gap, 8px); }
    /* The one deliberate structural accent — a quiet timeline nod on
    Employment only, never a literal date-axis chart. */
    .resume-sheet [data-section="employment"] h3 { padding-bottom: 6px; border-bottom: 2px solid var(--accent-color, #1c1e22); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 600; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.45); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(6px * var(--fit-spacing-scale, 1)); }
    /* display:grid can't also be a multicol container — same escape hatch
    as Essential/Professional/Banner, for the same reason. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
  // The most overtly decorative template in the set — overlapping,
  // low-opacity circles scattered behind the header, and skill/language
  // proficiency spelled out as a word instead of a bar or dots. Same
  // left-sidebar/.sidebar-stack + .main-stack mechanism as Professional.
  confetti: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.5)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 220px 1fr; grid-auto-flow: dense; column-gap: 28px; align-content: start; }
    .resume-sheet [data-section="name"] { grid-column: 1 / -1; }
    .resume-sheet .sidebar-stack { grid-column: 1; }
    .resume-sheet .main-stack { grid-column: 2; }
    .resume-sheet .header-block { position: relative; display: flex; align-items: center; gap: 16px; padding: calc(12px * var(--fit-spacing-scale, 1)) 0; }
    /* The confetti — flat-color circles via "color 0 Rpx, transparent
    Rpx+1px" (a hard edge, not a blur), scattered at fixed positions behind
    the header content (z-index below it). Purely decorative background,
    never touches DOM order. */
    .resume-sheet .header-block::before { content: ""; position: absolute; inset: -20px -8px; z-index: 0; background-image: radial-gradient(circle at 8% 30%, rgba(224, 87, 122, 0.28) 0 22px, transparent 23px), radial-gradient(circle at 22% 78%, rgba(90, 140, 220, 0.24) 0 16px, transparent 17px), radial-gradient(circle at 92% 20%, rgba(240, 190, 80, 0.28) 0 18px, transparent 19px), radial-gradient(circle at 85% 70%, var(--accent-color, #e0577a) 0 14px, transparent 15px), radial-gradient(circle at 55% 10%, rgba(120, 200, 160, 0.24) 0 12px, transparent 13px); }
    .resume-sheet .avatar:has(img) { position: relative; z-index: 1; display: flex; width: 68px; height: 68px; border-radius: 999px; flex: none; border: 3px solid #ffffff; }
    .resume-sheet .name-block { position: relative; z-index: 1; flex: 1 1 auto; min-width: 0; }
    .resume-sheet h1 { font-size: calc(23px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #71717a; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0 0 calc(16px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-color, #e0577a); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 700; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet [data-section="skills"] .proficiency-list,
    .resume-sheet [data-section="languages"] .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet [data-section="skills"] .proficiency-item,
    .resume-sheet [data-section="languages"] .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(10px * var(--fit-spacing-scale, 1)); }
    /* Proficiency spelled out as a word, not a bar or dots — the level-bar
    slot becomes a small text pill instead of a graphical track. The
    shared aria-label ("Proficiency: N of 5") already carries the
    accessible meaning; this ::after content is decorative sugar on top. */
    .resume-sheet .level-bar { display: inline-block; margin-top: calc(4px * var(--fit-spacing-scale, 1)); padding: 2px 9px; border-radius: 999px; background: #f4f4f5; font-size: 10px; font-weight: 600; color: var(--accent-color, #e0577a); }
    .resume-sheet .level-bar[data-level="1"]::after { content: "Beginner"; }
    .resume-sheet .level-bar[data-level="2"]::after { content: "Basic"; }
    .resume-sheet .level-bar[data-level="3"]::after { content: "Intermediate"; }
    .resume-sheet .level-bar[data-level="4"]::after { content: "Advanced"; }
    .resume-sheet .level-bar[data-level="5"]::after { content: "Expert"; }
    /* Same CSS-Grid/multicol-pagination incompatibility as
    Professional/Essential — see Essential's own comment for the reasoning. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
  // Same left-sidebar/.sidebar-stack + .main-stack mechanism as
  // Professional, repainted dark — a ledger-book accent (gold-on-navy) with
  // a small square marker (an "icon") before each sidebar heading. The
  // sidebar's dark fill is painted on .resume-sheet's own background
  // (already covering the padding box) so it bleeds to the true page edge,
  // same gradient-stop technique Professional's own light sidebar uses.
  ledger: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.5)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 220px 1fr; grid-auto-flow: dense; column-gap: 28px; align-content: start; background-image: linear-gradient(to right, #1a1d24 0, #1a1d24 calc(var(--margin-lr, 48px) + 220px), #ffffff calc(var(--margin-lr, 48px) + 220px), #ffffff 100%); }
    .resume-sheet [data-section="name"] { grid-column: 1 / -1; }
    .resume-sheet .sidebar-stack { grid-column: 1; color: #d4d4d8; }
    .resume-sheet .main-stack { grid-column: 2; }
    .resume-sheet .header-block { display: flex; align-items: center; gap: 16px; margin-bottom: calc(20px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .avatar:has(img) { display: flex; width: 64px; height: 64px; border-radius: 999px; flex: none; }
    .resume-sheet h1 { font-family: Georgia, "Times New Roman", serif; font-size: calc(24px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; }
    .resume-sheet .contact { color: #a1a1aa; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0 0 calc(16px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { display: flex; align-items: center; gap: 8px; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #18181b; margin: 0 0 var(--title-gap, 10px); }
    /* The "icon" — a small square marker, not a real icon asset. Gold in
    the sidebar, ink-colored in the main column, via the sidebar's own text
    color inheriting instead of a second rule. */
    .resume-sheet h3::before { content: ""; display: block; flex: none; width: 7px; height: 7px; background: var(--accent-color, #b8935a); }
    .resume-sheet .sidebar-stack h3 { color: #e4e4e7; }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 700; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet [data-section="skills"] .proficiency-list,
    .resume-sheet [data-section="languages"] .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet [data-section="skills"] .proficiency-item,
    .resume-sheet [data-section="languages"] .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); color: #d4d4d8; }
    /* Same CSS-Grid/multicol-pagination incompatibility as
    Professional/Essential — see Essential's own comment for the reasoning. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
  // The most visually led template in the set — a large photo hero (avatar
  // always visible, not gated behind :has(img), same reasoning as
  // Essential's own initials-fallback circle) sitting in front of one
  // decorative CSS blob shape, purely a background pseudo-element that
  // never touches DOM order or reading order.
  atelier: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.5)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 220px 1fr; grid-auto-flow: dense; column-gap: 32px; align-content: start; }
    .resume-sheet .sidebar-stack { grid-column: 1; position: relative; text-align: center; }
    .resume-sheet .main-stack { grid-column: 2; }
    /* The blob — an irregular border-radius fill behind the photo hero,
    low-opacity so it reads as a backdrop, not competing with the photo. */
    .resume-sheet .sidebar-stack::before { content: ""; position: absolute; top: -16px; left: 50%; transform: translateX(-50%); width: 168px; height: 168px; background: var(--accent-color, #8a5aa8); opacity: 0.16; border-radius: 60% 40% 30% 70% / 60% 30% 70% 40%; z-index: 0; }
    .resume-sheet .header-block { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; margin-bottom: calc(16px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .avatar { display: flex; align-items: center; justify-content: center; width: 132px; height: 132px; border-radius: 999px; background: var(--accent-color, #8a5aa8); color: #fff; font-size: 40px; font-weight: 600; margin: 0 0 calc(14px * var(--fit-spacing-scale, 1)); border: 4px solid #ffffff; }
    .resume-sheet .name-block { position: relative; z-index: 1; }
    .resume-sheet h1 { font-size: calc(19px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; margin: 0; }
    .resume-sheet .headline { color: #52525b; margin: 2px 0 0; font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .contact { position: relative; z-index: 1; color: #52525b; font-size: calc(10px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0 0 calc(16px * var(--fit-spacing-scale, 1)); }
    .resume-sheet .summary { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: calc(16px * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { position: relative; z-index: 1; margin-top: calc(var(--section-gap, 24px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-color, #8a5aa8); margin: 0 0 var(--title-gap, 8px); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 12px) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
    .resume-sheet .entry-title { font-weight: 700; font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { font-size: calc(11px * var(--fit-font-scale, var(--user-font-scale, 1))); color: #71717a; white-space: nowrap; }
    .resume-sheet .entry-desc { font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.5); margin: var(--content-gap, 4px) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 4px; }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet [data-section="skills"] .proficiency-list,
    .resume-sheet [data-section="languages"] .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; text-align: left; }
    .resume-sheet [data-section="skills"] .proficiency-item,
    .resume-sheet [data-section="languages"] .proficiency-item { display: block; font-size: calc(12px * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(8px * var(--fit-spacing-scale, 1)); }
    /* Same CSS-Grid/multicol-pagination incompatibility as
    Professional/Essential — see Essential's own comment for the reasoning. */
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
  // Plain white sidebar (Details/Skills/Languages) + main column, same
  // .sidebar-stack/.main-stack split as Professional, but with the gold
  // accent confined to section headings and link text only — no boxed h1,
  // no border rules, no accent-tied rating dots.
  // Values below are sourced from resume-template-spec.md — a direct
  // pt-level measurement of the reference PDF's content stream (fonts,
  // colors, gaps), cross-checked against pdf-milan-view2.png — rather
  // than estimated from screenshots. Font sizes and gaps use pt units
  // straight from the spec to avoid compounding px-rounding error.
  milan: `
    .resume-sheet { font-family: var(--font-resume-lato), Helvetica, Arial, sans-serif; color: #000000; padding: var(--margin-tb, 30pt) var(--margin-lr, 45pt); line-height: var(--fit-line-height, var(--user-line-height, 1.5)); overflow-wrap: break-word; word-break: break-word; display: grid; grid-template-columns: 220px 1fr; grid-auto-flow: dense; column-gap: 32px; align-content: start; }
    /* Spans both columns, then re-splits itself internally with the exact
    same column widths/gap as the outer grid, so the avatar (column 1) and
    name-block (column 2) land flush with the real sidebar/main columns
    beneath it — a CSS-only way to reproduce the reference's split
    photo/name header without giving this template its own DOM shape.
    36pt margin-bottom (spec: photo bottom → first section title) is this
    template's own header-specific default for the --section-gap dial —
    section-to-section gaps further down default to a smaller 30pt. */
    .resume-sheet .header-block { grid-column: 1 / -1; display: grid; grid-template-columns: 220px 1fr; column-gap: 32px; align-items: center; margin-bottom: calc(var(--section-gap, 36pt) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .sidebar-stack { grid-column: 1; }
    .resume-sheet .main-stack { grid-column: 2; }
    .resume-sheet .avatar:has(img) { display: flex; width: 60pt; height: 60pt; border-radius: 999px; }
    .resume-sheet .name-block { min-width: 0; }
    .resume-sheet h1 { font-size: calc(20.9pt * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 400; margin: 0; }
    .resume-sheet .headline { color: #5d5d5d; margin: calc(6.58pt * var(--fit-spacing-scale, 1)) 0 0; font-size: calc(9.93pt * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .contact { display: none; }
    /* No <h3> exists for the summary in the shared JSX — "Profile" (the
    spec's own name for this section, alongside Details/Employment
    History/...) is generated as CSS content on ::before instead of
    adding a heading no other template wants. Same established technique
    Professional already uses for its own "Profile" label, styled here to
    match Milan's own h3s exactly rather than Professional's. */
    .resume-sheet .summary::before { content: "Profile"; display: block; font-size: calc(14.9pt * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 400; color: var(--accent-color, #b58e58); margin: 0 0 calc(var(--title-gap, 15pt) * var(--fit-spacing-scale, 1)); }
    /* .summary isn't wrapped in a <section> (unlike Details/Experience/
    Education), so it misses the shared section selector's margin-top
    rule below — without this, "Profile" sits flush at the top of main-stack
    while "Details" (the sidebar's first <section>) sits one section-gap
    lower, a visible top-Y mismatch between the two columns' first
    headings. Same margin-top value/var as that shared rule, so it tracks
    the same "Between sections" dial — nothing else about .summary or any
    other element changes. */
    /* line-height kept off --fit-line-height, same reasoning as
    .entry-desc below: the auto-fit clamp (min 1.15) silently overrode
    any value here whenever the page needed compression. */
    .resume-sheet .summary { color: #5d5d5d; font-size: calc(8.94pt * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.6); margin: calc(var(--section-gap, 30pt) * var(--fit-spacing-scale, 1)) 0 0; white-space: pre-line; }
    .resume-sheet section { margin-top: calc(var(--section-gap, 30pt) * var(--fit-spacing-scale, 1)); }
    .resume-sheet h3 { font-size: calc(14.9pt * var(--fit-font-scale, var(--user-font-scale, 1))); font-weight: 400; color: var(--accent-color, #b58e58); margin: 0 0 calc(var(--title-gap, 15pt) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry { margin-bottom: calc(var(--entry-gap, 25pt) * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 5pt 15pt; }
    /* Title forced onto its own line; date range then location follow
    together on the next line, same pairing and order the reference
    shows — entry-location sits before entry-meta in the shared markup,
    so the order property swaps their visual sequence without touching
    the DOM. Regular weight, not bold — confirmed against the reference:
    job/education titles are the same stroke weight as regular body text,
    only the bold inline labels inside descriptions ("Technologies:") are
    actually bold. */
    .resume-sheet .entry-title { flex-basis: 100%; font-weight: 400; font-size: calc(11pt * var(--fit-font-scale, var(--user-font-scale, 1))); }
    /* The sidebar's only possible .entry is a "Hobbies" custom section
    (see TWO_COLUMN_LAYOUT in resume-preview.tsx) — it needs to read like
    a fourth proficiency row, not like a job title, so this overrides the
    main-column entry-title rule above to match .proficiency-name's size
    (weight is already 400 on both — the reference never bolds sidebar
    labels or skill/language names, confirmed by direct comparison against
    the genuinely-bold inline description labels). */
    .resume-sheet .sidebar-stack .entry-title { font-size: calc(8.94pt * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .sidebar-stack .entry-meta,
    .resume-sheet .sidebar-stack .entry-desc { font-size: calc(8.94pt * var(--fit-font-scale, var(--user-font-scale, 1))); }
    .resume-sheet .entry-meta { order: 1; font-size: calc(8.5pt * var(--fit-font-scale, var(--user-font-scale, 1))); color: #000000; white-space: nowrap; }
    .resume-sheet .entry-location { order: 2; display: inline-flex; align-items: center; gap: 4pt; font-size: calc(8.5pt * var(--fit-font-scale, var(--user-font-scale, 1))); color: #5d5d5d; }
    /* A real location-pin icon (the reference's own path data, not a
    placeholder dot), drawn as an inline SVG background-image rather than
    a real <img>/icon font — the same technique the rating dots use below,
    confirmed crisp in the Puppeteer PDF export path. */
    .resume-sheet .entry-location::before { content: ""; width: 5pt; height: 7pt; flex: none; background-repeat: no-repeat; background-size: contain; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 14'%3E%3Cpath fill-rule='evenodd' fill='%23D6D6D6' d='M5 14C5 14 10 9.317 10 4.919C10 2.202 7.761 0 5 0C2.239 0 0 2.202 0 4.919C0 9.145 5 14 5 14Z M5 7.324C6.329 7.324 7.404 6.264 7.404 4.958C7.404 3.651 6.329 2.592 5.001 2.592C3.673 2.592 2.596 3.652 2.596 4.958C2.596 6.265 3.673 7.324 5.001 7.324Z'/%3E%3C/svg%3E"); }
    /* line-height deliberately does NOT go through --fit-line-height (the
    auto-fit compression chain) — it did in two earlier edits, and since
    this resume needs compression to fit, --fit-line-height always
    resolved to its own 1.15 floor and silently overrode whatever value
    was set here, regardless of what it was. Description text keeps a
    fixed, generous 1.6 (still respecting a smaller --user-line-height
    from the Text panel slider if the user explicitly chose one) so it
    never looks cramped, independent of page-fit compression. */
    .resume-sheet .entry-desc { color: #5d5d5d; font-size: calc(8.94pt * var(--fit-font-scale, var(--user-font-scale, 1))); line-height: var(--user-line-height, 1.6); margin: calc(var(--content-gap, 12pt) * var(--fit-spacing-scale, 1)) 0 0; }
    .resume-sheet .entry-desc p { margin: 0 0 calc(10pt * var(--fit-spacing-scale, 1)); }
    .resume-sheet .entry-desc p:last-child { margin-bottom: 0; }
    .resume-sheet .entry-desc ul { margin: 4px 0 0; padding-left: 18px; list-style-type: disc; }
    .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; list-style-type: decimal; }
    .resume-sheet .entry-desc a { color: inherit; text-decoration: underline; }
    .resume-sheet .detail-fields, .resume-sheet .links-list { display: block; }
    /* Sidebar field/skill/language spacing is a fixed template constant
    (10pt / 11pt per the spec), not tied to --entry-gap — that var's
    default is now 25pt for main-column job/education entries, a visibly
    different value from the sidebar's own rhythm. */
    .resume-sheet .detail-field { font-size: calc(8.94pt * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(10pt * var(--fit-spacing-scale, 1)); }
    .resume-sheet .detail-label { display: block; font-weight: 400; margin-bottom: calc(5pt * var(--fit-spacing-scale, 1)); }
    .resume-sheet .detail-value { display: block; color: #5d5d5d; overflow-wrap: break-word; }
    .resume-sheet .links-list-item { display: block; font-size: calc(8.94pt * var(--fit-font-scale, var(--user-font-scale, 1))); color: var(--accent-color, #b58e58); text-decoration: none; margin-bottom: calc(6pt * var(--fit-spacing-scale, 1)); }
    .resume-sheet [data-section="skills"] .proficiency-list,
    .resume-sheet [data-section="languages"] .proficiency-list { display: block; margin: 0; padding: 0; list-style: none; }
    .resume-sheet [data-section="skills"] .proficiency-item,
    .resume-sheet [data-section="languages"] .proficiency-item { display: block; font-size: calc(8.94pt * var(--fit-font-scale, var(--user-font-scale, 1))); margin-bottom: calc(11pt * var(--fit-spacing-scale, 1)); }
    /* Fixed neutral-ink dots, unlike Professional/Numeral's accent-tied
    fill — the reference keeps the gold accent on headings/links only and
    renders the sidebar's rating dots in plain ink regardless of theme.
    An inline SVG background-image, not a radial-gradient — verified by
    rendering both through the real Puppeteer PDF pipeline side by side:
    the gradient version rasterizes into a visibly blurred, jagged blob in
    the exported PDF, while the SVG one stays crisp. Geometry (6pt dots,
    12pt pitch, 54pt total width) and colors (#000000 filled, #e4e4e4
    empty) are the spec's own measured values. The clip-path insets below
    stay percentage-based so they keep revealing one dot at a time
    regardless of this template's own width/radius. background-size:100%
    100% forces the image to fill the declared pt-sized box exactly — the
    SVG's own bare width/height attributes are unitless and resolve as
    CSS px, which would otherwise mismatch a pt-sized element and misalign
    the image against the percentage clip-path (confirmed by rendering: a
    distorted sixth mark appeared where the two differently-scaled layers
    didn't line up).
    The clip-path percentages themselves are the exact midpoint between
    each dot's center and the next one (dots sit at cx 3/15/27/39/51 in
    the 54pt box, so e.g. level 3's cut sits at (27+39)/2=33pt, not a
    round 40%) — not the naive 80/60/40/20/0 generic quarter-steps. Those
    generic steps land unevenly close to a dot's edge depending on level:
    level 4's old 20% cut fell just 1.2pt past dot 4's edge, under half
    the ~3pt clearance every other level got, and since these are
    hard-edged SVG circles (no gradient feather to absorb the error the
    way Professional/Numeral's radial-gradient dots do), that sliver got
    shaved off by rasterization rounding — dot 4 rendered visibly
    flattened on its right edge while dots 1-3 stayed round. */
    .resume-sheet .level-bar { display: block; position: relative; width: 54pt; height: 6pt; margin-top: 6pt; background-repeat: no-repeat; background-size: 100% 100%; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='54' height='6'%3E%3Ccircle cx='3' cy='3' r='3' fill='%23e4e4e4'/%3E%3Ccircle cx='15' cy='3' r='3' fill='%23e4e4e4'/%3E%3Ccircle cx='27' cy='3' r='3' fill='%23e4e4e4'/%3E%3Ccircle cx='39' cy='3' r='3' fill='%23e4e4e4'/%3E%3Ccircle cx='51' cy='3' r='3' fill='%23e4e4e4'/%3E%3C/svg%3E"); }
    .resume-sheet .level-bar::after { content: ""; position: absolute; inset: 0; background-repeat: no-repeat; background-size: 100% 100%; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='54' height='6'%3E%3Ccircle cx='3' cy='3' r='3' fill='%23000000'/%3E%3Ccircle cx='15' cy='3' r='3' fill='%23000000'/%3E%3Ccircle cx='27' cy='3' r='3' fill='%23000000'/%3E%3Ccircle cx='39' cy='3' r='3' fill='%23000000'/%3E%3Ccircle cx='51' cy='3' r='3' fill='%23000000'/%3E%3C/svg%3E"); }
    .resume-sheet .level-bar[data-level="1"]::after { clip-path: inset(0 83.33% 0 0); }
    .resume-sheet .level-bar[data-level="2"]::after { clip-path: inset(0 61.11% 0 0); }
    .resume-sheet .level-bar[data-level="3"]::after { clip-path: inset(0 38.89% 0 0); }
    .resume-sheet .level-bar[data-level="4"]::after { clip-path: inset(0 16.67% 0 0); }
    .resume-sheet .level-bar[data-level="5"]::after { clip-path: inset(0 0 0 0); }
    .resume-sheet[data-paginated="true"] { height: auto; overflow: visible; }
  `,
};

// Spec 0010, AC-7: the CSS for a template never changes at runtime, so build
// it once per id instead of on every preview render.
const templateCssCache = new Map<TemplateId, string>();

export function getTemplateCss(templateId: TemplateId) {
  const cached = templateCssCache.get(templateId);
  if (cached !== undefined) {
    return cached;
  }
  const css = buildTemplateCss(templateId);
  templateCssCache.set(templateId, css);
  return css;
}

// Scopes every rule to `.resume-sheet[data-template="<id>"]` instead of the
// bare `.resume-sheet` each block is authored with — without this, multiple
// mounted instances (the template gallery) all target the same unscoped
// selector, and the browser applies whichever <style> tag is last in the
// DOM to every matching element, not just its own.
function buildTemplateCss(templateId: TemplateId) {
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

// Same shared-CSS pattern as TEMPLATE_CSS above, for CoverLetterPreview.
// No one-page-fit here — auto-compression is a resume-specific concern.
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
