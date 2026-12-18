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
  const dialogHandlers: ((dialog: unknown) => void)[] = [];
  const targetHandlers: ((target: unknown) => void)[] = [];
  const ownTarget = { type: () => "page" };
  const env = {
    BLOB_PUBLIC_HOSTNAME: undefined as string | undefined,
    VERCEL: undefined as string | undefined,
    VERCEL_ENV: undefined as "production" | "preview" | "development" | undefined,
    VERCEL_URL: undefined as string | undefined,
    VERCEL_AUTOMATION_BYPASS_SECRET: undefined as string | undefined,
  };
  const page = {
    setViewport: vi.fn().mockResolvedValue(undefined),
    setExtraHTTPHeaders: vi.fn().mockResolvedValue(undefined),
    setRequestInterception: vi.fn().mockResolvedValue(undefined),
    on: vi.fn((event: string, handler: RequestHandler) => {
      if (event === "request") {
        handlers.push(handler);
      }
      if (event === "dialog") {
        dialogHandlers.push(handler);
      }
    }),
    target: vi.fn(() => ownTarget),
    setBypassServiceWorker: vi.fn().mockResolvedValue(undefined),
    evaluateOnNewDocument: vi.fn().mockResolvedValue(undefined),
    setDefaultNavigationTimeout: vi.fn(),
    goto: vi.fn().mockResolvedValue(undefined),
    addStyleTag: vi.fn().mockResolvedValue(undefined),
    waitForFunction: vi.fn().mockResolvedValue(undefined),
    pdf: vi.fn().mockResolvedValue(Buffer.from("pdf")),
  };
  // Each export gets its own context; the popup closer listens there.
  const context = {
    newPage: vi.fn().mockResolvedValue(page),
    close: vi.fn().mockResolvedValue(undefined),
    on: vi.fn((event: string, handler: (target: unknown) => void) => {
      if (event === "targetcreated") {
        targetHandlers.push(handler);
      }
    }),
  };
  const browser = {
    connected: true,
    createBrowserContext: vi.fn().mockResolvedValue(context),
    close: vi.fn().mockResolvedValue(undefined),
    process: vi.fn(() => null),
    once: vi.fn(),
    on: vi.fn(),
  };
  const launch = vi.fn<(options: Record<string, unknown>) => Promise<typeof browser>>(
    async () => browser,
  );
  return {
    handlers,
    dialogHandlers,
    targetHandlers,
    ownTarget,
    env,
    page,
    context,
    browser,
    launch,
  };
});

vi.mock("@/lib/env", () => ({ env: stub.env }));
// render-pdf.ts calls `puppeteer.launch` off the namespace import, so the
// named export is the one that has to exist; `default` mirrors it.
vi.mock("puppeteer", () => ({ launch: stub.launch, default: { launch: stub.launch } }));
// The Vercel path: puppeteer-core with @sparticuz/chromium's flags. Only
// executablePath is stubbed (it unpacks a binary); args stay the real ones.
vi.mock("puppeteer-core", () => ({ launch: stub.launch, default: { launch: stub.launch } }));
vi.mock("@sparticuz/chromium", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@sparticuz/chromium")>();
  return {
    default: {
      args: actual.default.args,
      executablePath: vi.fn().mockResolvedValue("/tmp/chromium"),
    },
  };
});
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));

import { logSecurityEvent } from "@/lib/auth/security-log";
import { EXPORT_DEADLINE_MS } from "@/lib/pdf/render-deadline";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { RenderTimeoutError } from "@/lib/pdf/render-timeout";

const ORIGIN_HOST = "jovra.example.com";
const ORIGIN = `https://${ORIGIN_HOST}`;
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
  await renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, cookieHeader, logFormat: "pdf" });
  expect(stub.handlers).toHaveLength(1);
  return stub.handlers[0];
}

function handle(handler: (request: unknown) => void, url: string) {
  const request = new FakeRequest(url);
  handler(request);
  return request;
}

beforeEach(() => {
  // launchBrowser() branches on env.VERCEL (unset in the stub), so the
  // full puppeteer mock is used, not @sparticuz/chromium.
  stub.env.BLOB_PUBLIC_HOSTNAME = undefined;
  stub.env.VERCEL_ENV = undefined;
  stub.env.VERCEL_URL = undefined;
  stub.env.VERCEL_AUTOMATION_BYPASS_SECRET = undefined;
  // A fresh instance: no warm browser left over from the last test.
  globalThis.__jovraWarmBrowser = undefined;
  stub.launch.mockClear();
  stub.context.close.mockClear();
  stub.browser.createBrowserContext.mockClear();
  stub.page.setExtraHTTPHeaders.mockClear();
  stub.dialogHandlers.length = 0;
  stub.targetHandlers.length = 0;
  vi.mocked(logSecurityEvent).mockClear();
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

describe("renderPdf browser locks", () => {
  // covers: spec 0006 AC-8
  it("logs a blocked request by origin only, never its path or query", async () => {
    const handler = await renderAndCaptureHandler(COOKIE);

    handle(handler, "https://evil.test/collect?token=secret");

    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_request_blocked",
      origin: "https://evil.test",
    });
    expect(JSON.stringify(vi.mocked(logSecurityEvent).mock.calls)).not.toContain("secret");
  });

  // covers: spec 0006 AC-7
  it("denies downloads and bounds the launch", async () => {
    await renderAndCaptureHandler(COOKIE);

    expect(stub.launch).toHaveBeenLastCalledWith(
      expect.objectContaining({ downloadBehavior: { policy: "deny" }, timeout: 45_000 }),
    );
  });

  // covers: spec 0006 AC-7
  it("bypasses service workers and removes socket and worker constructors before page scripts", async () => {
    await renderAndCaptureHandler(COOKIE);

    expect(stub.page.setBypassServiceWorker).toHaveBeenCalledWith(true);
    const lock = stub.page.evaluateOnNewDocument.mock.calls.at(-1)?.[0] as () => void;
    const scope = globalThis as Record<string, unknown>;
    const saved = { WebSocket: scope.WebSocket, EventSource: scope.EventSource };
    const fakeGlobal = Object.create(null) as Record<string, unknown>;
    fakeGlobal.WebSocket = class {};
    fakeGlobal.RTCPeerConnection = class {};
    class FakeNavigator {
      get serviceWorker() {
        return { register: () => Promise.resolve() };
      }
    }
    const fakeNavigator = new FakeNavigator();
    fakeGlobal.Navigator = FakeNavigator;
    fakeGlobal.navigator = fakeNavigator;
    const realNavigator = scope.navigator;
    // Run the lock against a stand-in global, so the test process keeps its own.
    const run = new Function("globalThis", `(${lock.toString()})()`) as (g: unknown) => void;
    run(fakeGlobal);
    expect(scope.WebSocket).toBe(saved.WebSocket);
    expect(scope.navigator).toBe(realNavigator);
    expect(fakeGlobal.WebSocket).toBeUndefined();
    for (const name of [
      "WebSocketStream",
      "WebTransport",
      "Worker",
      "SharedWorker",
      "EventSource",
      "RTCPeerConnection",
      "webkitRTCPeerConnection",
    ]) {
      expect(fakeGlobal[name]).toBeUndefined();
      expect(() => {
        fakeGlobal[name] = class {};
      }).toThrow();
    }
    // Service worker registration is gone from the instance and the prototype.
    expect(fakeNavigator.serviceWorker).toBeUndefined();
    expect(new FakeNavigator().serviceWorker).toBeUndefined();
    expect(() => {
      Object.defineProperty(fakeNavigator, "serviceWorker", { value: {} });
    }).toThrow();
  });

  // covers: spec 0006 AC-7
  it("dismisses every dialog", async () => {
    await renderAndCaptureHandler(COOKIE);
    const dismiss = vi.fn().mockResolvedValue(undefined);

    stub.dialogHandlers.at(-1)?.({ dismiss });

    expect(dismiss).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-7
  it("closes any other page that opens, and leaves the export page and non pages alone", async () => {
    await renderAndCaptureHandler(COOKIE);
    const onTarget = stub.targetHandlers.at(-1)!;
    const popupPage = { close: vi.fn().mockResolvedValue(undefined) };
    const popup = { type: () => "page", page: vi.fn().mockResolvedValue(popupPage) };
    const worker = { type: () => "service_worker", page: vi.fn() };
    const own = Object.assign(stub.ownTarget, { page: vi.fn() });

    onTarget(popup);
    onTarget(worker);
    onTarget(own);
    await vi.waitFor(() => expect(popupPage.close).toHaveBeenCalled());

    expect(worker.page).not.toHaveBeenCalled();
    expect(own.page).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-7
  it("swallows a popup that fails to close", async () => {
    await renderAndCaptureHandler(COOKIE);
    const failing = { type: () => "page", page: vi.fn().mockRejectedValue(new Error("gone")) };

    expect(() => stub.targetHandlers.at(-1)!(failing)).not.toThrow();
    await vi.waitFor(() => expect(failing.page).toHaveBeenCalled());
  });
});

// Review 2026-12-16, finding 1: puppeteer turns Chromium's popup blocker
// off by default; both launch paths turn it back on.
describe("renderPdf popup blocker", () => {
  // covers: spec 0006 AC-13
  it.each([
    ["local puppeteer", undefined],
    ["Vercel puppeteer-core", "1"],
  ])("removes only --disable-popup-blocking on %s", async (_path, vercel) => {
    stub.env.VERCEL = vercel;
    stub.launch.mockClear();
    try {
      await renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, logFormat: "pdf" });
    } finally {
      stub.env.VERCEL = undefined;
    }

    expect(stub.launch).toHaveBeenCalledTimes(1);
    expect(stub.launch).toHaveBeenLastCalledWith(
      expect.objectContaining({ ignoreDefaultArgs: ["--disable-popup-blocking"] }),
    );
  });

  // covers: spec 0006 AC-13
  it("gets no --disable-popup-blocking back from @sparticuz/chromium's own flags", async () => {
    const chromium = (await import("@sparticuz/chromium")).default;

    expect(chromium.args.length).toBeGreaterThan(0);
    expect(chromium.args).not.toContain("--disable-popup-blocking");
  });

  // covers: spec 0006 AC-13
  it("passes chromium's flags on Vercel, which ignoreDefaultArgs does not filter", async () => {
    const chromium = (await import("@sparticuz/chromium")).default;
    stub.env.VERCEL = "1";
    stub.launch.mockClear();
    try {
      await renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, logFormat: "pdf" });
    } finally {
      stub.env.VERCEL = undefined;
    }

    expect(stub.launch).toHaveBeenLastCalledWith(
      expect.objectContaining({
        args: chromium.args.filter((arg) => arg !== "--single-process"),
        executablePath: "/tmp/chromium",
      }),
    );
  });

  // covers: spec 0009 AC-8: one process mode cannot open a context per export
  it("drops only --single-process from chromium's flags on Vercel", async () => {
    const chromium = (await import("@sparticuz/chromium")).default;
    stub.env.VERCEL = "1";
    stub.launch.mockClear();
    try {
      await renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, logFormat: "pdf" });
    } finally {
      stub.env.VERCEL = undefined;
    }

    const args = stub.launch.mock.calls.at(-1)?.[0].args as string[];
    expect(chromium.args).toContain("--single-process");
    expect(args).not.toContain("--single-process");
    expect(args).toHaveLength(chromium.args.length - 1);
  });

  // covers: spec 0006 AC-13: a gesture would let a popup through the blocker
  it("never sends input that would count as a user gesture", async () => {
    const source = (await import("node:fs")).readFileSync("src/lib/pdf/render-pdf.ts", "utf8");
    const code = source.replace(/\/\/.*$/gm, "");

    expect(code).not.toMatch(/\.click\(|\.mouse\b|\.keyboard\b|Input\.dispatch/);
  });
});

// Review 2026-12-16, finding 7: the Vercel switch comes from env.ts, not a
// raw process.env read.
describe("renderPdf browser choice", () => {
  it("reads VERCEL through env.ts", async () => {
    process.env.VERCEL = "1";
    stub.launch.mockClear();
    try {
      await renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, logFormat: "pdf" });
    } finally {
      delete process.env.VERCEL;
    }

    expect(stub.launch).toHaveBeenCalledTimes(1);
  });
});

// Spec 0008: on a preview, the print page sits behind Vercel's SSO
// protection, so Chromium sends the automation bypass header, and only to
// the app's own origin.
describe("renderPdf preview bypass", () => {
  const SECRET = "bypass-secret-value";
  const BYPASS = "x-vercel-protection-bypass";

  function bypassOf(request: FakeRequest) {
    return request.continued === "not-called" ? undefined : request.continued?.headers?.[BYPASS];
  }

  // covers: spec 0008 AC-5
  it("sends the bypass with the cookie to the app's own origin on a preview", async () => {
    stub.env.VERCEL_ENV = "preview";
    stub.env.VERCEL_URL = ORIGIN_HOST;
    stub.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
    const handler = await renderAndCaptureHandler(COOKIE);

    const request = handle(handler, `${ORIGIN}/print/resume?resumeId=abc`);

    expect(bypassOf(request)).toBe(SECRET);
    expect(request.sentCookie).toBe(COOKIE);
    expect(request.continued).not.toBe("not-called");
    expect(request.continued !== "not-called" && request.continued?.headers?.["user-agent"]).toBe(
      "chrome",
    );
  });

  // covers: spec 0008 AC-5: the bypass never depends on a cookie
  it("sends the bypass on a same origin request with no cookie", async () => {
    stub.env.VERCEL_ENV = "preview";
    stub.env.VERCEL_URL = ORIGIN_HOST;
    stub.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
    const handler = await renderAndCaptureHandler(null);

    const request = handle(handler, `${ORIGIN}/_next/static/chunk.js`);

    expect(bypassOf(request)).toBe(SECRET);
    expect(request.sentCookie).toBeUndefined();
  });

  // covers: spec 0008 AC-5: the leak case
  it("never sends the bypass to the blob host", async () => {
    stub.env.VERCEL_ENV = "preview";
    stub.env.VERCEL_URL = ORIGIN_HOST;
    stub.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
    const handler = await renderAndCaptureHandler(COOKIE);

    const request = handle(handler, BLOB_URL);

    expect(request.aborted).toBe(false);
    expect(bypassOf(request)).toBeUndefined();
    expect(request.sentCookie).toBeUndefined();
  });

  // covers: spec 0008 AC-5: never outside a preview
  it.each(["production", "development", undefined] as const)(
    "never sends the bypass when VERCEL_ENV is %s, even with the secret set",
    async (vercelEnv) => {
      stub.env.VERCEL_ENV = vercelEnv;
      stub.env.VERCEL_URL = ORIGIN_HOST;
      stub.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
      const handler = await renderAndCaptureHandler(null);

      const request = handle(handler, `${ORIGIN}/print/resume?resumeId=abc`);

      expect(bypassOf(request)).toBeUndefined();
      expect(request.continued).toBeUndefined();
    },
  );

  // covers: spec 0008 AC-5: only the preview's own deployment origin
  it.each([
    ["VERCEL_URL is missing (print page falls back to APP_URL)", undefined],
    ["the print origin is not the VERCEL_URL host", "my-app-git-branch.vercel.app"],
  ])("never sends the bypass when %s", async (_label, vercelUrl) => {
    stub.env.VERCEL_ENV = "preview";
    stub.env.VERCEL_URL = vercelUrl;
    stub.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
    const handler = await renderAndCaptureHandler(COOKIE);

    const request = handle(handler, `${ORIGIN}/print/resume?resumeId=abc`);

    expect(bypassOf(request)).toBeUndefined();
    expect(request.sentCookie).toBe(COOKIE);
  });

  // covers: spec 0008 AC-5: the secret is never logged
  it("never puts the secret in a log line", async () => {
    stub.env.VERCEL_ENV = "preview";
    stub.env.VERCEL_URL = ORIGIN_HOST;
    stub.env.VERCEL_AUTOMATION_BYPASS_SECRET = SECRET;
    const handler = await renderAndCaptureHandler(COOKIE);
    handle(handler, "https://evil.example.com/x");

    expect(JSON.stringify(vi.mocked(logSecurityEvent).mock.calls)).not.toContain(SECRET);
  });

  // covers: spec 0008 AC-6
  it.each(["pdf", "cover_letter_pdf"] as const)(
    "fails fast on a preview without the secret, before Chromium launches (%s)",
    async (logFormat) => {
      stub.env.VERCEL_ENV = "preview";

      await expect(
        renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, logFormat }),
      ).rejects.toMatchObject({ name: "RenderBypassMissingError" });

      expect(stub.launch).not.toHaveBeenCalled();
      expect(logSecurityEvent).toHaveBeenCalledWith({
        event: "render_bypass_missing",
        format: logFormat,
      });
    },
  );

  // covers: spec 0008 AC-6: production and local runs never check the secret
  it("renders without the secret outside a preview", async () => {
    stub.env.VERCEL_ENV = "production";

    await expect(
      renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, logFormat: "pdf" }),
    ).resolves.toBeInstanceOf(Buffer);
    expect(logSecurityEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: "render_bypass_missing" }),
    );
  });
});

// Spec 0009: one warm browser per instance, a context per export, and a
// page wait that needs no fixed network quiet.
describe("renderPdf warm browser", () => {
  const url = `${ORIGIN}/print/resume?resumeId=abc`;

  // covers: spec 0009 AC-8
  it("reuses one browser for exports back to back, each in its own context", async () => {
    await renderPdf({ url, cookieHeader: COOKIE, logFormat: "pdf" });
    await renderPdf({ url, cookieHeader: "authjs.session-token=other", logFormat: "pdf" });

    expect(stub.launch).toHaveBeenCalledTimes(1);
    expect(stub.browser.createBrowserContext).toHaveBeenCalledTimes(2);
    expect(stub.context.close).toHaveBeenCalledTimes(2);
    expect(stub.browser.close).not.toHaveBeenCalled();
  });

  // covers: spec 0009 AC-8
  it("denies downloads on each export's own context", async () => {
    await renderPdf({ url, logFormat: "pdf" });

    expect(stub.browser.createBrowserContext).toHaveBeenCalledWith({
      downloadBehavior: { policy: "deny" },
    });
  });

  // covers: spec 0009 AC-8: popups are closed per context, never browser wide
  it("listens for popups on the context, not the browser", async () => {
    await renderPdf({ url, logFormat: "pdf" });

    expect(stub.context.on).toHaveBeenCalledWith("targetcreated", expect.any(Function));
    expect(stub.browser.on).not.toHaveBeenCalledWith("targetcreated", expect.anything());
  });

  // covers: spec 0009 AC-8: a browser that hangs opening a context is
  // killed at the deadline, so the next export launches a fresh one
  it("kills a browser that never opens the context, and launches a fresh one next", async () => {
    vi.useFakeTimers();
    try {
      const kill = vi.fn(() => true);
      stub.browser.process.mockReturnValue({ kill } as never);
      stub.browser.createBrowserContext.mockReturnValueOnce(new Promise<never>(() => {}));

      const stuck = renderPdf({ url, logFormat: "pdf" });
      const outcome = expect(stuck).rejects.toBeInstanceOf(RenderTimeoutError);
      await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS);
      await outcome;

      expect(kill).toHaveBeenCalledWith("SIGKILL");

      await renderPdf({ url, logFormat: "pdf" });
      expect(stub.launch).toHaveBeenCalledTimes(2);
    } finally {
      stub.browser.process.mockReturnValue(null);
      vi.useRealTimers();
    }
  });

  // covers: spec 0009 AC-8: a launch that ends after the deadline is healthy,
  // so it is given back, not killed, and the next export reuses it
  it("keeps a browser whose launch finishes after the deadline", async () => {
    vi.useFakeTimers();
    try {
      const kill = vi.fn(() => true);
      stub.browser.process.mockReturnValue({ kill } as never);
      let launched: (browser: typeof stub.browser) => void = () => {};
      stub.launch.mockReturnValueOnce(
        new Promise((resolve) => {
          launched = resolve;
        }),
      );

      const late = renderPdf({ url, logFormat: "pdf" });
      const outcome = expect(late).rejects.toBeInstanceOf(RenderTimeoutError);
      await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS);
      await outcome;
      launched(stub.browser);
      await vi.advanceTimersByTimeAsync(0);

      expect(kill).not.toHaveBeenCalled();
      expect(stub.browser.createBrowserContext).not.toHaveBeenCalled();

      await renderPdf({ url, logFormat: "pdf" });
      expect(stub.launch).toHaveBeenCalledTimes(1);
    } finally {
      stub.browser.process.mockReturnValue(null);
      vi.useRealTimers();
    }
  });

  // covers: spec 0009 AC-8: once the context is open, a deadline during the
  // render closes that context only; the open path never kills the browser
  it("does not kill the browser when a render with an open context runs past the deadline", async () => {
    vi.useFakeTimers();
    try {
      const kill = vi.fn(() => true);
      stub.browser.process.mockReturnValue({ kill } as never);
      stub.page.goto.mockReturnValueOnce(new Promise<never>(() => {}));

      const slow = renderPdf({ url, logFormat: "pdf" });
      const outcome = expect(slow).rejects.toBeInstanceOf(RenderTimeoutError);
      await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS);
      await outcome;

      expect(stub.context.close).toHaveBeenCalledTimes(1);
      expect(kill).not.toHaveBeenCalled();

      await renderPdf({ url, logFormat: "pdf" });
      expect(stub.launch).toHaveBeenCalledTimes(1);
    } finally {
      stub.browser.process.mockReturnValue(null);
      vi.useRealTimers();
    }
  });

  // covers: spec 0009 AC-9
  it("navigates to load and waits for the settled sheet inside the 10 s bound", async () => {
    await renderPdf({ url, logFormat: "pdf" });

    expect(stub.page.goto).toHaveBeenLastCalledWith(url, {
      waitUntil: "load",
      timeout: 20_000,
    });
    expect(stub.page.waitForFunction).toHaveBeenLastCalledWith(expect.any(Function), {
      timeout: 10_000,
    });
  });
});

// covers: spec 0009 AC-9: the check the page runs before pdf()
describe("renderPdf sheet readiness", () => {
  async function readinessCheck() {
    await renderPdf({ url: `${ORIGIN}/print/resume?resumeId=abc`, logFormat: "pdf" });
    return stub.page.waitForFunction.mock.calls.at(-1)?.[0] as () => Promise<boolean>;
  }

  function withDocument(sheet: { querySelectorAll: () => { complete: boolean }[] } | null) {
    const fonts = { ready: Promise.resolve() };
    const doc = { fonts, querySelector: vi.fn(() => sheet) };
    vi.stubGlobal("document", doc);
    return doc;
  }

  it("is not ready before the fit pass marks the sheet", async () => {
    const check = await readinessCheck();
    const doc = withDocument(null);

    await expect(check()).resolves.toBe(false);
    expect(doc.querySelector).toHaveBeenCalledWith(
      '.resume-sheet[data-fit-ready="true"], .cover-letter-sheet',
    );
    vi.unstubAllGlobals();
  });

  it("waits for every image in the sheet, a photo included", async () => {
    const check = await readinessCheck();

    withDocument({ querySelectorAll: () => [{ complete: true }, { complete: false }] });
    await expect(check()).resolves.toBe(false);

    withDocument({ querySelectorAll: () => [{ complete: true }] });
    await expect(check()).resolves.toBe(true);

    withDocument({ querySelectorAll: () => [] });
    await expect(check()).resolves.toBe(true);
    vi.unstubAllGlobals();
  });
});
