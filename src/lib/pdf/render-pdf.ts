import type { Browser } from "puppeteer-core";
import "server-only";

import { env } from "@/lib/env";

import { isAllowedRenderRequest, isSameOriginRequest } from "./allowed-render-request";
import { PAGE_FORMAT_WIDTH_PX } from "./page-dimensions";

// Every wait in this function is bounded. An export spawns a Chromium
// process, and the endpoint is reachable by anonymous visitors through
// the anon-draft cookie, so an unbounded navigation is a way to pin a
// function instance open for as long as the platform allows.
const NAVIGATION_TIMEOUT_MS = 20_000;
const PDF_TIMEOUT_MS = 30_000;

// @sparticuz/chromium's binary only runs on Vercel/Lambda, not local
// `next start` — gate on VERCEL, not NODE_ENV, since both are "production"
// locally too. Everything else falls through to full "puppeteer".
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

// Navigates to a real page (src/app/print/*) rather than feeding Puppeteer a
// hand-built HTML string. cookieHeader forwards the session/anon-draft
// cookie so the print page's getActiveResume() resolves the same resume —
// to this app's own origin only, see the request handler below.
export async function renderPdf({
  url,
  cookieHeader,
  format = "a4",
  topBottomMarginPx = 48,
}: {
  url: string;
  cookieHeader?: string | null;
  // Cover letters don't get page-format control — only resume export
  // passes its own pageFormat through; this defaults to "a4" otherwise.
  format?: "a4" | "letter";
  // The sheet's own CSS padding only wraps the whole flow once, so
  // top/bottom breathing room at internal page breaks (a multi-page résumé)
  // has to come from Puppeteer's native per-page margin instead — it
  // repeats every page, CSS padding can't. Left/right stays real CSS
  // padding since it also anchors Professional's sidebar background split.
  topBottomMarginPx?: number;
}): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    // page.pdf() reflows text at this viewport's width, not an independent
    // print-media width, so every render of .resume-sheet must agree on
    // this exact number or the paginated preview's page count won't match
    // the real export — see page-dimensions.ts.
    await page.setViewport({ width: PAGE_FORMAT_WIDTH_PX[format], height: 1200 });

    // The print page needs this app's own origin, and the only other host
    // it legitimately reaches is the blob store the avatar comes from.
    // Everything else is refused, so a URL that reaches the rendered
    // markup cannot turn the export into a server-side fetch of the
    // attacker's choosing.
    //
    // The caller's cookies are attached here, per request, and only to
    // this app's own origin. setExtraHTTPHeaders would have been simpler
    // but applies to every request the page makes, not just the
    // navigation — which sent the exporting user's session token to
    // *.public.blob.vercel-storage.com on every export with a photo, for
    // a resource that needs no authentication, and would have made any
    // future widening of what can land in a photo URL a one-step session
    // leak to a store of the attacker's choosing.
    const pageOrigin = new URL(url).origin;
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const requestUrl = request.url();
      if (!isAllowedRenderRequest(requestUrl, pageOrigin, env.BLOB_PUBLIC_HOSTNAME)) {
        console.warn("Blocked a cross-origin request during PDF render", requestUrl);
        void request.abort();
        return;
      }

      if (cookieHeader && isSameOriginRequest(requestUrl, pageOrigin)) {
        void request.continue({ headers: { ...request.headers(), cookie: cookieHeader } });
        return;
      }
      void request.continue();
    });

    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
    await page.goto(url, { waitUntil: "networkidle0", timeout: NAVIGATION_TIMEOUT_MS });
    // The print page still renders inside the app's normal root layout —
    // hide the app chrome and zero the sheet's top/bottom padding (now
    // owned by Puppeteer's native margin instead), print-only overrides
    // that never touch the live, browsable app.
    await page.addStyleTag({
      content:
        // Forces white behind any page shorter than a full physical page
        // (most visibly a multi-page resume's short last page), so it reads
        // as one continuous sheet instead of the app's own background
        // showing through as a visible seam.
        "html, body { background: #ffffff !important; } header { display: none !important; } .resume-sheet, .cover-letter-sheet { padding-top: 0 !important; padding-bottom: 0 !important; }",
    });
    // Waits for ResumePreview's one-page auto-fit to finish its post-
    // hydration measurement pass (data-fit-ready) so the PDF captures the
    // settled layout, not a pre-compression flash. CoverLetterPreview has
    // no such pass, so this selector matches immediately there.
    await page.waitForSelector('.resume-sheet[data-fit-ready="true"], .cover-letter-sheet', {
      timeout: 10_000,
    });
    const margin = `${topBottomMarginPx}px`;
    const pdf = await page.pdf({
      format,
      printBackground: true,
      margin: { top: margin, bottom: margin, left: "0", right: "0" },
      timeout: PDF_TIMEOUT_MS,
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
