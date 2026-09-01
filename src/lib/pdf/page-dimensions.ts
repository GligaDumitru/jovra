import type { PageFormat } from "@/lib/validations/resume";

// The single source of truth for "how wide is one physical page," in CSS
// px at 96dpi (the web's own reference pixel density — the same
// assumption layoutSettings.marginTopBottom's inch-to-px conversion
// already makes, see src/app/actions/resume.ts's *96 conversion).
//
// Every place that renders `.resume-sheet` — the builder's live preview,
// the public share page, and Puppeteer's PDF-export capture
// (render-pdf.ts) — must render it at this exact width for the paginated
// preview (use-paged-preview.ts) to show the same page count as the
// actual exported PDF. `.resume-sheet` has no intrinsic width of its own
// (confirmed directly: no width/max-width rule on it anywhere in
// template-styles.ts) — it simply fills whatever container it's placed
// in, so without a shared constant these three sites silently drift
// (historically: ~820px builder wrapper, ~672px share-page wrapper,
// Puppeteer's unset default 800px viewport — three different numbers,
// none of them this one). Confirmed empirically, not assumed: the same
// resume rendered via Puppeteer at a 672px viewport produced a real,
// literal 1-page PDF; the identical content at an 800px+ viewport
// produced 2 pages — page.pdf() genuinely reflows text at the page's
// on-screen viewport width, not some print-media-only physical width
// independent of it. Text wrapping is fundamentally width-dependent, so
// no amount of page-*height* math (PAGE_FORMAT_ASPECT_RATIO,
// use-one-page-fit.ts) can fix a page-*count* mismatch caused by a width
// mismatch — that one only ever guaranteed "fits on one page: yes/no"
// stays consistent across widths, never the exact count once it doesn't.
export const PAGE_FORMAT_WIDTH_PX: Record<PageFormat, number> = {
  a4: 794, // 210mm at 96dpi (210 / 25.4 * 96 = 793.7, rounded up)
  letter: 816, // 8.5in at 96dpi
};

// The matching full physical page height, in the same px-at-96dpi terms.
// Used by use-paged-preview.ts directly (not derived from a runtime
// clientWidth * PAGE_FORMAT_ASPECT_RATIO the way use-one-page-fit.ts's
// one-page-fits-or-not check still is) — that hook only ever runs in the
// two contexts now guaranteed to render at PAGE_FORMAT_WIDTH_PX (the
// builder's own live preview and the public share page), so there's no
// need for the width-invariant aspect-ratio trick there; a fixed height
// is more correct, not less. Confirmed empirically why the aspect-ratio
// approach broke once width-invariance was no longer needed:
// .resume-sheet's own clientWidth in paginated mode is *not* the full
// page width — resume-preview.tsx's `resume-sheet-page-frame` wrapper
// deliberately zeroes .resume-sheet's left/right padding and moves that
// margin onto itself instead (see that file's own comment), so
// `.resume-sheet.clientWidth * aspectRatio` was computing a page height
// from an already-margin-reduced width, systematically undershooting the
// real page height and splitting pages more often than the physical page
// actually requires.
export const PAGE_FORMAT_HEIGHT_PX: Record<PageFormat, number> = {
  a4: 1123, // 297mm at 96dpi (297 / 25.4 * 96 = 1122.5, rounded up)
  letter: 1056, // 11in at 96dpi
};
