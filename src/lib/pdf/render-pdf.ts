import type { Browser } from "puppeteer-core";
import "server-only";

import { PAGE_FORMAT_WIDTH_PX } from "./page-dimensions";

// @sparticuz/chromium ships an Amazon-Linux binary meant for Vercel/Lambda —
// it won't run on a local dev machine or a local `next start` (NODE_ENV is
// "production" in both, but neither is the Lambda environment this binary
// targets), so gate on Vercel's own VERCEL env var instead — the only
// reliable signal for "this process is actually running on Vercel". Local
// dev and local E2E (against a production build) both fall through to the
// full "puppeteer" package (bundled Chromium).
async function launchBrowser(): Promise<Browser> {
  if (process.env.VERCEL) {
    const chromium = (await import("@sparticuz/chromium")).default;
    const puppeteer = await import("puppeteer-core");
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    });
  }

  const puppeteer = await import("puppeteer");
  const browser = await puppeteer.launch({
    headless: true,
    ...(process.env.CI && process.platform === "linux"
      ? { args: ["--no-sandbox", "--disable-setuid-sandbox"] }
      : {}),
  });
  return browser as unknown as Browser;
}

// Navigates to a real page (src/app/print/*) instead of feeding Puppeteer a
// hand-built HTML string — see that page's own comment for why. cookieHeader
// forwards the exporting request's session/anon-draft cookie so the print
// page's own getActiveResume() call resolves the same resume.
export async function renderPdf({
  url,
  cookieHeader,
  format = "a4",
  topBottomMarginPx = 48,
}: {
  url: string;
  cookieHeader?: string | null;
  // Epic 8c — cover letters don't get this control (Epic 5's auto-fit was
  // already scoped to resumes only, same reasoning), so this defaults to
  // "a4" and only the resume export route ever passes a resume's own
  // pageFormat through.
  format?: "a4" | "letter";
  // The exported sheet's own top/bottom padding (--margin-tb, or the
  // cover letter's fixed 56px) only wraps the *whole* flow once — real
  // top/bottom breathing room at every internal page break, on a résumé
  // long enough to span multiple physical pages, has to come from
  // Puppeteer's own native per-page margin instead (it repeats on every
  // page for free; a single element's CSS padding fundamentally can't).
  // Left/right stays exactly as it already was — the sheet's own
  // padding-left/right already renders identically on every physical page
  // (it insets the one tall box's edges, which never move across a page
  // break), and for the Professional template that padding also anchors
  // the sidebar background-image's own calc() split point, so it must
  // stay real CSS padding rather than move here.
  topBottomMarginPx?: number;
}): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    // Confirmed empirically, not assumed: page.pdf() genuinely reflows
    // text at this viewport's width, not some print-media-only physical
    // width independent of it (the same content at a 672px viewport
    // produced a real 1-page PDF; at 800px+, 2 pages). Puppeteer's own
    // default viewport (800x600, unset otherwise) doesn't match either
    // page format's true physical width, and every render site of
    // .resume-sheet must agree on this exact number for the paginated
    // preview (use-paged-preview.ts) to show the same page count as the
    // real export — see page-dimensions.ts.
    await page.setViewport({ width: PAGE_FORMAT_WIDTH_PX[format], height: 1200 });
    if (cookieHeader) {
      await page.setExtraHTTPHeaders({ Cookie: cookieHeader });
    }
    await page.goto(url, { waitUntil: "networkidle0" });
    // The print page still renders inside the app's normal root layout
    // (single shared layout.tsx, site-wide header) — hide the chrome that
    // belongs to the browsable app, not the exported document. Also zero
    // the sheet's own top/bottom padding here (print-only override) now
    // that Puppeteer's native margin below owns that spacing instead —
    // left/right is untouched, see the param comment above.
    await page.addStyleTag({
      content:
        // body's own background (--background, a warm off-white/near-black
        // depending on theme) shows through below .resume-sheet/
        // .cover-letter-sheet's actual content on any page shorter than a
        // full physical page — most visibly the last page of a multi-page
        // resume that doesn't happen to fill it. Both sheets are always
        // #ffffff (template-styles.ts's DOCUMENT_BACKGROUND_CSS), so
        // forcing the same white on body/html for this print-only capture
        // makes a short final page read as one continuous white sheet
        // instead of a visible seam — never touches the live, browsable app.
        "html, body { background: #ffffff !important; } header { display: none !important; } .resume-sheet, .cover-letter-sheet { padding-top: 0 !important; padding-bottom: 0 !important; }",
    });
    // ResumePreview's one-page auto-fit (use-one-page-fit.ts) runs a
    // client-side measurement pass after hydration and marks itself ready
    // via data-fit-ready — wait for that specifically so the PDF captures
    // the settled, compressed layout rather than whatever pre-compression
    // state happened to be on screen at networkidle0. CoverLetterPreview has
    // no such pass (cover letters don't get the same auto-fit, see
    // template-styles.ts), so this selector matches immediately there.
    await page.waitForSelector('.resume-sheet[data-fit-ready="true"], .cover-letter-sheet', {
      timeout: 10_000,
    });
    const margin = `${topBottomMarginPx}px`;
    const pdf = await page.pdf({
      format,
      printBackground: true,
      margin: { top: margin, bottom: margin, left: "0", right: "0" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
