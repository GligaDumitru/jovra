import type { Browser } from "puppeteer-core";
import "server-only";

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
}: {
  url: string;
  cookieHeader?: string | null;
}): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    if (cookieHeader) {
      await page.setExtraHTTPHeaders({ Cookie: cookieHeader });
    }
    await page.goto(url, { waitUntil: "networkidle0" });
    // The print page still renders inside the app's normal root layout
    // (single shared layout.tsx, site-wide header) — hide the chrome that
    // belongs to the browsable app, not the exported document.
    await page.addStyleTag({ content: "header { display: none !important; }" });
    const pdf = await page.pdf({ format: "a4", printBackground: true });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
