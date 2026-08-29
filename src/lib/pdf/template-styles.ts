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
    .resume-sheet .entry-desc ul, .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; }
    .resume-sheet .entry-desc a { color: inherit; }
    .resume-sheet .text { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; }
  `,
  modern: `
    .resume-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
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
    .resume-sheet .entry-desc ul, .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; }
    .resume-sheet .entry-desc a { color: inherit; }
    .resume-sheet .text { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; }
  `,
  classic: `
    .resume-sheet { font-family: Georgia, "Times New Roman", serif; color: #18181b; padding: var(--margin-tb, 48px) var(--margin-lr, 48px); text-align: center; line-height: var(--fit-line-height, var(--user-line-height, 1.4)); overflow-wrap: break-word; word-break: break-word; }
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
    .resume-sheet .entry-desc ul, .resume-sheet .entry-desc ol { margin: 4px 0 0; padding-left: 18px; }
    .resume-sheet .entry-desc a { color: inherit; }
    .resume-sheet .text { font-size: calc(13px * var(--fit-font-scale, var(--user-font-scale, 1))); margin: 0; }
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
  return scoped + FIT_LEVEL_CSS + PAGE_BREAK_CSS + PAGINATION_CSS;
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
    .cover-letter-sheet .body ul, .cover-letter-sheet .body ol { margin: 0 0 14px; padding-left: 20px; }
  `,
  modern: `
    .cover-letter-sheet { font-family: Helvetica, Arial, sans-serif; color: #18181b; padding: 56px; font-size: 13px; line-height: 1.6; }
    .cover-letter-sheet .sender { font-weight: 600; color: #2563eb; }
    .cover-letter-sheet .contact { color: #52525b; font-size: 12px; margin: 2px 0 0; }
    .cover-letter-sheet .date { margin: 24px 0; color: #52525b; }
    .cover-letter-sheet .body p { margin: 0 0 14px; }
    .cover-letter-sheet .body ul, .cover-letter-sheet .body ol { margin: 0 0 14px; padding-left: 20px; }
  `,
};

export function getCoverLetterCss(templateId: CoverLetterTemplateId) {
  return COVER_LETTER_CSS[templateId];
}
