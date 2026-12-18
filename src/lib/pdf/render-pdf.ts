import type { Browser, BrowserContext, Page } from "puppeteer-core";
import "server-only";

import { type ExportLogFormat, logSecurityEvent } from "@/lib/auth/security-log";
import { env } from "@/lib/env";

import { isAllowedRenderRequest, isSameOriginRequest } from "./allowed-render-request";
import { PAGE_FORMAT_WIDTH_PX } from "./page-dimensions";
import { RenderBypassMissingError } from "./render-bypass-missing";
import { type RenderLease, withRenderDeadline } from "./render-deadline";
import { acquireBrowser } from "./warm-browser";

// Every wait in this function is bounded, and withRenderDeadline puts one
// ceiling over all of them together (spec 0006, AC-5). An export spawns a
// Chromium process, and the endpoint is reachable by anonymous visitors
// through the anon-draft cookie, so an unbounded render is a way to pin a
// function instance open for as long as the platform allows.
const NAVIGATION_TIMEOUT_MS = 20_000;
const PDF_TIMEOUT_MS = 30_000;
// The sheet must be settled (fonts, fit pass, images) within this bound.
const READY_TIMEOUT_MS = 10_000;

// The print page never downloads a file (spec 0006, AC-7). Set at launch and
// again on every export's own context (spec 0009, AC-8).
const DENY_DOWNLOADS = { policy: "deny" } as const;

// Puppeteer adds --disable-popup-blocking to its default flags. Removing
// just that one turns Chromium's own popup blocker back on, so a page
// script cannot open a tab without a user gesture, and an export never
// makes one (spec 0006, AC-13). Never `true`: that drops every default,
// --headless included. renderPdf must not call page.click, page.mouse,
// page.keyboard or CDP Input.dispatch*, which would grant a gesture.
const POPUP_BLOCKER_ON = ["--disable-popup-blocking"];

// @sparticuz/chromium runs Chromium as one process, and in that mode a
// second browser context closes its page at once (TargetCloseError; the
// package's README lists it). Every export needs its own context (spec
// 0009, AC-8), so this one flag is dropped and Chromium runs its normal
// processes.
const SINGLE_PROCESS = "--single-process";

// A preview sits behind Vercel's SSO protection, so the print page loads
// only with the automation bypass header (spec 0008, AC-5).
const BYPASS_HEADER = "x-vercel-protection-bypass";

// The secret to send, or null outside a preview. Production and local runs
// never send it, even when it is set. It goes only to the preview's own
// deployment origin: if VERCEL_URL were missing, appUrl() falls back to
// APP_URL (production), which needs no bypass, so the header is skipped.
function previewBypassSecret(pageOrigin: string): string | null {
  if (env.VERCEL_ENV !== "preview" || !env.VERCEL_URL) {
    return null;
  }
  if (pageOrigin !== `https://${env.VERCEL_URL}`) {
    return null;
  }
  return env.VERCEL_AUTOMATION_BYPASS_SECRET ?? null;
}

// @sparticuz/chromium's binary only runs on Vercel/Lambda, not local
// `next start` — gate on VERCEL, not NODE_ENV, since both are "production"
// locally too. Everything else falls through to full "puppeteer".
async function launchBrowser(timeout: number): Promise<Browser> {
  if (env.VERCEL) {
    const chromium = (await import("@sparticuz/chromium")).default;
    const puppeteer = await import("puppeteer-core");
    return puppeteer.launch({
      args: chromium.args.filter((arg) => arg !== SINGLE_PROCESS),
      executablePath: await chromium.executablePath(),
      headless: true,
      timeout,
      downloadBehavior: DENY_DOWNLOADS,
      ignoreDefaultArgs: POPUP_BLOCKER_ON,
    });
  }

  const puppeteer = await import("puppeteer");
  const browser = await puppeteer.launch({
    headless: true,
    timeout,
    downloadBehavior: DENY_DOWNLOADS,
    ignoreDefaultArgs: POPUP_BLOCKER_ON,
    ...(env.CI && process.platform === "linux"
      ? { args: ["--no-sandbox", "--disable-setuid-sandbox"] }
      : {}),
  });
  return browser as unknown as Browser;
}

// Scheme and host only: a blocked URL's path or query can carry anything
// the document held.
function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "invalid";
  }
}

// Locks for things the print page never needs (spec 0006, AC-7): other
// tabs and popups (a second layer behind the popup blocker, AC-13), service workers, WebSockets and workers (request
// interception does not see sockets) and dialogs. Downloads are denied on
// the context. The popup closer listens on this export's own context, never
// on the shared browser, so it cannot close another export's page (spec
// 0009, AC-8).
async function lockDown(context: BrowserContext, page: Page) {
  const ownTarget = page.target();
  context.on("targetcreated", (target) => {
    if (target === ownTarget || target.type() !== "page") {
      return;
    }
    void target
      .page()
      .then((popup) => popup?.close())
      .catch(() => {});
  });
  await page.setBypassServiceWorker(true);
  // Network.setBlockedURLs does not stop WebSockets in Chromium (the e2e
  // fixture showed a socket still reaching its server), so the
  // constructors that open sockets or background connections are removed
  // from every frame before any page script runs. The print page uses none
  // of them. Workers go too, since a worker has its own WebSocket, and so
  // does WebRTC, which opens peer connections the allowlist never sees.
  await page.evaluateOnNewDocument(() => {
    const lock = (target: object, name: string) => {
      try {
        Object.defineProperty(target, name, {
          value: undefined,
          configurable: false,
          writable: false,
        });
      } catch {
        // Not defined in this frame.
      }
    };
    for (const name of [
      "WebSocket",
      "WebSocketStream",
      "WebTransport",
      "Worker",
      "SharedWorker",
      "EventSource",
      "RTCPeerConnection",
      "webkitRTCPeerConnection",
    ]) {
      lock(globalThis, name);
    }
    // Service worker registration lives on navigator (its getter on the
    // prototype), so both are locked. Read through globalThis so the
    // lock only touches the frame it runs in.
    const scope = globalThis as { navigator?: object; Navigator?: { prototype: object } };
    if (scope.Navigator) {
      lock(scope.Navigator.prototype, "serviceWorker");
    }
    if (scope.navigator) {
      lock(scope.navigator, "serviceWorker");
    }
  });
  page.on("dialog", (dialog) => void dialog.dismiss().catch(() => {}));
}

// The browser is shared by every export on this instance (warm-browser.ts);
// each export gets its own isolated context, so its cookies and storage
// never meet another export's (spec 0009, AC-8).
//
// A browser that never finishes opening a context is wedged, though it still
// reports itself connected: at the deadline it is killed, so it is never
// handed to the next export (spec 0009, AC-8).
async function openRenderContext(
  timeoutMs: number,
  signal: AbortSignal,
): Promise<RenderLease<BrowserContext>> {
  const lease = await acquireBrowser(() => launchBrowser(timeoutMs));
  const killWedged = () => {
    lease.kill();
    lease.release();
  };
  signal.addEventListener("abort", killWedged, { once: true });
  try {
    signal.throwIfAborted();
    const context = await lease.browser.createBrowserContext({ downloadBehavior: DENY_DOWNLOADS });
    return {
      context,
      close: () => context.close(),
      kill: lease.kill,
      release: lease.release,
    };
  } catch (error) {
    lease.release();
    throw error;
  } finally {
    signal.removeEventListener("abort", killWedged);
  }
}

// Runs in the page: true once web fonts are in, the fit pass has finished
// (data-fit-ready; a cover letter has no such pass) and every image inside
// the sheet has finished loading or failing.
async function sheetIsReady() {
  await document.fonts.ready;
  const sheet = document.querySelector('.resume-sheet[data-fit-ready="true"], .cover-letter-sheet');
  if (!sheet) {
    return false;
  }
  return Array.from(sheet.querySelectorAll("img")).every((image) => image.complete);
}

// Navigates to a real page (src/app/print/*) rather than feeding Puppeteer a
// hand-built HTML string. cookieHeader forwards the session/anon-draft
// cookie so the print page's getActiveResume() resolves the same resume —
// to this app's own origin only, see the request handler below. The caller
// passes it through renderCookieHeader, so it holds only the cookies the
// print page reads.
export async function renderPdf({
  url,
  cookieHeader,
  logFormat,
  format = "a4",
  topBottomMarginPx = 48,
}: {
  url: string;
  cookieHeader?: string | null;
  // Which export this is, for the log line a preview without the bypass
  // secret writes (spec 0008, AC-6).
  logFormat: Exclude<ExportLogFormat, "docx">;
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
  if (env.VERCEL_ENV === "preview" && !env.VERCEL_AUTOMATION_BYPASS_SECRET) {
    logSecurityEvent({ event: "render_bypass_missing", format: logFormat });
    throw new RenderBypassMissingError();
  }

  return withRenderDeadline(openRenderContext, async (context) => {
    const page = await context.newPage();
    await lockDown(context, page);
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
    const bypassSecret = previewBypassSecret(pageOrigin);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const requestUrl = request.url();
      if (!isAllowedRenderRequest(requestUrl, pageOrigin, env.BLOB_PUBLIC_HOSTNAME)) {
        logSecurityEvent({ event: "export_request_blocked", origin: originOf(requestUrl) });
        void request.abort();
        return;
      }

      // One header set for a same origin request: the cookie and the
      // preview bypass are each added on their own, so the bypass never
      // depends on a cookie being present. Neither ever goes to the blob
      // host or any other origin.
      if (isSameOriginRequest(requestUrl, pageOrigin)) {
        const extra: Record<string, string> = {};
        if (cookieHeader) {
          extra.cookie = cookieHeader;
        }
        if (bypassSecret) {
          extra[BYPASS_HEADER] = bypassSecret;
        }
        if (Object.keys(extra).length > 0) {
          void request.continue({ headers: { ...request.headers(), ...extra } });
          return;
        }
      }
      void request.continue();
    });

    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
    // "load" instead of networkidle0, which always waited a fixed 500 ms of
    // quiet; the sheet check below waits for what the PDF actually needs
    // (spec 0009, AC-9).
    await page.goto(url, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT_MS });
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
    // Waits for fonts, then ResumePreview's one-page auto-fit to finish its
    // post-hydration measurement pass (data-fit-ready) so the PDF captures
    // the settled layout, not a pre-compression flash, then for the sheet's
    // images (a photo can start loading after hydration). CoverLetterPreview
    // has no fit pass, so its sheet matches as soon as it is there.
    await page.waitForFunction(sheetIsReady, { timeout: READY_TIMEOUT_MS });
    const margin = `${topBottomMarginPx}px`;
    const pdf = await page.pdf({
      format,
      printBackground: true,
      margin: { top: margin, bottom: margin, left: "0", right: "0" },
      timeout: PDF_TIMEOUT_MS,
    });
    return Buffer.from(pdf);
  });
}
