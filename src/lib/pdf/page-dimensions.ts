import type { PageFormat } from "@/lib/validations/resume";

// Single source of truth for "how wide is one physical page," in CSS px at
// 96dpi. `.resume-sheet` has no intrinsic width — it fills whatever
// container it's in — so every render site (builder preview, share page,
// Puppeteer export) must use this exact constant or their page counts
// silently drift apart, since PDF text reflows at the render width and no
// amount of height math can fix a width-caused page-count mismatch.
export const PAGE_FORMAT_WIDTH_PX: Record<PageFormat, number> = {
  a4: 794, // 210mm at 96dpi (210 / 25.4 * 96 = 793.7, rounded up)
  letter: 816, // 8.5in at 96dpi
};

// Matching full physical page height, in the same px-at-96dpi terms. Used
// directly (not derived from clientWidth * aspect ratio) — .resume-sheet's
// clientWidth in paginated mode isn't the full page width, since its
// left/right padding moves onto a wrapper element, so deriving height from
// it undershot the real page height and over-split pages.
export const PAGE_FORMAT_HEIGHT_PX: Record<PageFormat, number> = {
  a4: 1123, // 297mm at 96dpi (297 / 25.4 * 96 = 1122.5, rounded up)
  letter: 1056, // 11in at 96dpi
};
