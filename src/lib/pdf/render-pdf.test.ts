import { beforeEach, describe, expect, it, vi } from "vitest";

// Launching a real Chromium per test would make this a different kind of
// suite. What matters here is which requests the export lets out and which
// of them carry the caller's cookies, and both are decided by the handler
// registered on `page.on("request")` — so the browser is a stub and the
// test drives that handler directly with the requests Chromium would make.
//
// Built inside vi.hoisted because vi.mock's factories run before the
// module body, so they cannot close over ordinary top-level consts.
const stub = vi.hoisted(() => {
  type RequestHandler = (request: unknown) => void;
  const handlers: RequestHandler[] = [];
  const env = { BLOB_PUBLIC_HOSTNAME: undefined as string | undefined };
  const page = {
    setViewport: vi.fn().mockResolvedValue(undefined),
    setExtraHTTPHeaders: vi.fn().mockResolvedValue(undefined),
    setRequestInterception: vi.fn().mockResolvedValue(undefined),
    on: vi.fn((event: string, handler: RequestHandler) => {
      if (event === "request") {
        handlers.push(handler);
      }
    }),
    setDefaultNavigationTimeout: vi.fn(),
    goto: vi.fn().mockResolvedValue(undefined),
    addStyleTag: vi.fn().mockResolvedValue(undefined),
    waitForSelector: vi.fn().mockResolvedValue(undefined),
    pdf: vi.fn().mockResolvedValue(Buffer.from("pdf")),
  };
  const browser = {
    newPage: vi.fn().mockResolvedValue(page),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return { handlers, env, page, browser };
});

vi.mock("@/lib/env", () => ({ env: stub.env }));
// render-pdf.ts calls `puppeteer.launch` off the namespace import, so the
// named export is the one that has to exist; `default` mirrors it.
vi.mock("puppeteer", () => {
  const launch = vi.fn(async () => stub.browser);
  return { launch, default: { launch } };
});

import { renderPdf } from "@/lib/pdf/render-pdf";

const ORIGIN = "https://jovra.example.com";
const COOKIE = "authjs.session-token=secret-session-value";
const BLOB_URL = "https://store.public.blob.vercel-storage.com/resume-photos/a.jpg";
const OTHER_BLOB_URL = "https://someone-else.public.blob.vercel-storage.com/x.jpg";

// Stands in for Puppeteer's HTTPRequest: records what the handler did with
// it rather than talking to a browser.
class FakeRequest {
  continued: { headers?: Record<string, string> } | undefined | "not-called" = "not-called";
  aborted = false;

  constructor(
    private readonly requestUrl: string,
    private readonly existingHeaders: Record<string, string> = { "user-agent": "chrome" },
  ) {}

  url() {
    return this.requestUrl;
  }

  headers() {
    return this.existingHeaders;
  }

  continue(overrides?: { headers?: Record<string, string> }) {
    this.continued = overrides;
    return Promise.resolve();
  }

  abort() {
    this.aborted = true;
    return Promise.resolve();
  }

  get sentCookie() {
    return this.continued === "not-called" ? undefined : this.continued?.headers?.cookie;
  }
}

// Runs an export and returns the single request handler it registered.
async function renderAndCaptureHandler(cookieHeader?: string | null) {
  stub.handlers.length = 0;
  await renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, cookieHeader });
  expect(stub.handlers).toHaveLength(1);
  return stub.handlers[0];
}

function handle(handler: (request: unknown) => void, url: string) {
  const request = new FakeRequest(url);
  handler(request);
  return request;
}

beforeEach(() => {
  // launchBrowser() branches on VERCEL and would import @sparticuz/chromium.
  delete process.env.VERCEL;
  stub.env.BLOB_PUBLIC_HOSTNAME = undefined;
  stub.page.setExtraHTTPHeaders.mockClear();
});

describe("renderPdf cookie scoping", () => {
  // setExtraHTTPHeaders({ Cookie }) applies to every request the page
  // makes, not just the navigation, so every export with a photo used to
  // hand the exporting user's session token to the blob store — a third
  // party, for a resource that needs no authentication at all.
  it("sends the caller's cookies to the app's own origin", async () => {
    const handler = await renderAndCaptureHandler(COOKIE);

    expect(handle(handler, `${ORIGIN}/print/resume?resumeId=abc`).sentCookie).toBe(COOKIE);
    expect(handle(handler, `${ORIGIN}/_next/static/css/app.css`).sentCookie).toBe(COOKIE);
  });

  it("does not send them to the blob store, the one cross-origin host it allows", async () => {
    const handler = await renderAndCaptureHandler(COOKIE);

    const request = handle(handler, BLOB_URL);
    expect(request.aborted).toBe(false);
    expect(request.sentCookie).toBeUndefined();
  });

  it("never sets them as a blanket extra header", async () => {
    await renderAndCaptureHandler(COOKIE);
    expect(stub.page.setExtraHTTPHeaders).not.toHaveBeenCalled();
  });

  it("keeps the request's own headers when adding the cookie", async () => {
    const handler = await renderAndCaptureHandler(COOKIE);

    expect(handle(handler, `${ORIGIN}/print/resume`).continued).toEqual({
      headers: { "user-agent": "chrome", cookie: COOKIE },
    });
  });

  it("passes requests through untouched when there is no cookie to forward", async () => {
    const handler = await renderAndCaptureHandler(null);

    expect(handle(handler, `${ORIGIN}/print/resume`).continued).toBeUndefined();
  });
});

describe("renderPdf request filtering", () => {
  it("still aborts a third-party host, and sends it nothing", async () => {
    const handler = await renderAndCaptureHandler(COOKIE);

    const request = handle(handler, "https://evil.test/collect");
    expect(request.aborted).toBe(true);
    expect(request.sentCookie).toBeUndefined();
  });

  it("aborts cloud metadata", async () => {
    const handler = await renderAndCaptureHandler(COOKIE);
    expect(handle(handler, "http://169.254.169.254/latest/meta-data/").aborted).toBe(true);
  });

  // Unpinned, any Vercel Blob public host is accepted: that is the shape
  // of URL this app produces, but not proof it is this store.
  it("accepts any blob store when no hostname is pinned", async () => {
    const handler = await renderAndCaptureHandler(COOKIE);

    expect(handle(handler, BLOB_URL).aborted).toBe(false);
    expect(handle(handler, OTHER_BLOB_URL).aborted).toBe(false);
  });

  it("accepts only the pinned blob store once one is configured", async () => {
    stub.env.BLOB_PUBLIC_HOSTNAME = "store.public.blob.vercel-storage.com";
    const handler = await renderAndCaptureHandler(COOKIE);

    expect(handle(handler, BLOB_URL).aborted).toBe(false);
    expect(handle(handler, OTHER_BLOB_URL).aborted).toBe(true);
  });
});
