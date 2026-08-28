import type { Browser } from "puppeteer-core";
import "server-only";

// @sparticuz/chromium ships an Amazon-Linux binary meant for Vercel/Lambda —
// it won't run on a local dev machine, so dev uses full "puppeteer" (bundled
// Chromium) instead. Only the dev path has been exercised locally; the
// production path needs verifying against an actual Vercel deployment
// (Epic 8) before relying on it.
async function launchBrowser(): Promise<Browser> {
  if (process.env.NODE_ENV === "production") {
    const chromium = (await import("@sparticuz/chromium")).default;
    const puppeteer = await import("puppeteer-core");
    return puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    });
  }

  const puppeteer = await import("puppeteer");
  const browser = await puppeteer.launch({ headless: true });
  return browser as unknown as Browser;
}

export async function renderPdf(html: string): Promise<Buffer> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const pdf = await page.pdf({ format: "a4", printBackground: true });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
