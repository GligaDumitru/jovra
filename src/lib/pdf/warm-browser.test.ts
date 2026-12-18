import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BROWSER_CLOSE_MS } from "./browser-close";
import { acquireBrowser, BROWSER_IDLE_MS, RENDERS_PER_BROWSER } from "./warm-browser";

function fakeBrowser({ closeHangs = false } = {}) {
  let onDisconnect: () => void = () => {};
  const kill = vi.fn(() => true);
  const browser = {
    connected: true,
    close: vi.fn(() => (closeHangs ? new Promise<void>(() => {}) : Promise.resolve())),
    process: () => ({ kill }),
    kill,
    once: vi.fn((_event: "disconnected", handler: () => void) => {
      onDisconnect = handler;
    }),
    disconnect() {
      browser.connected = false;
      onDisconnect();
    },
  };
  return browser;
}

type Fake = ReturnType<typeof fakeBrowser>;

function launcher() {
  const launched: Fake[] = [];
  const launch = vi.fn(async () => {
    const browser = fakeBrowser();
    launched.push(browser);
    return browser;
  });
  return { launch, launched };
}

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.__jovraWarmBrowser = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  globalThis.__jovraWarmBrowser = undefined;
});

describe("acquireBrowser", () => {
  // covers: spec 0009 AC-8
  it("reuses one browser for renders back to back", async () => {
    const { launch } = launcher();

    const first = await acquireBrowser(launch);
    first.release();
    const second = await acquireBrowser(launch);
    second.release();

    expect(launch).toHaveBeenCalledTimes(1);
    expect(second.browser).toBe(first.browser);
  });

  // covers: spec 0009 AC-8: single flight launch
  it("launches once when two renders arrive together", async () => {
    let finish: (browser: Fake) => void = () => {};
    const launch = vi.fn(
      () =>
        new Promise<Fake>((resolve) => {
          finish = resolve;
        }),
    );

    const a = acquireBrowser(launch);
    const b = acquireBrowser(launch);
    finish(fakeBrowser());
    const [leaseA, leaseB] = await Promise.all([a, b]);

    expect(launch).toHaveBeenCalledTimes(1);
    expect(leaseA.browser).toBe(leaseB.browser);
  });

  // covers: spec 0009 AC-8
  it("relaunches after the browser disconnects", async () => {
    const { launch, launched } = launcher();

    (await acquireBrowser(launch)).release();
    launched[0].disconnect();
    const next = await acquireBrowser(launch);

    expect(launch).toHaveBeenCalledTimes(2);
    expect(next.browser).toBe(launched[1]);
  });

  // covers: spec 0009 AC-8
  it("relaunches when the browser reports itself disconnected without the event", async () => {
    const { launch, launched } = launcher();

    (await acquireBrowser(launch)).release();
    launched[0].connected = false;
    await acquireBrowser(launch);

    expect(launch).toHaveBeenCalledTimes(2);
  });

  // covers: spec 0009 AC-8
  it("leaves no browser behind after a failed launch, and tries again next time", async () => {
    const launch = vi
      .fn<() => Promise<Fake>>()
      .mockRejectedValueOnce(new Error("no chromium"))
      .mockImplementation(async () => fakeBrowser());

    await expect(acquireBrowser(launch)).rejects.toThrow("no chromium");
    await expect(acquireBrowser(launch)).resolves.toBeDefined();
    expect(launch).toHaveBeenCalledTimes(2);
  });

  // covers: spec 0009 AC-8: retire after 50 renders, with drain
  it("retires a browser after its last render, and closes it only once that render ends", async () => {
    const { launch, launched } = launcher();
    for (let i = 0; i < RENDERS_PER_BROWSER - 1; i += 1) {
      (await acquireBrowser(launch)).release();
    }

    const last = await acquireBrowser(launch);
    const fresh = await acquireBrowser(launch);

    expect(launch).toHaveBeenCalledTimes(2);
    expect(fresh.browser).toBe(launched[1]);
    expect(launched[0].close).not.toHaveBeenCalled();

    last.release();
    await vi.advanceTimersByTimeAsync(0);
    expect(launched[0].close).toHaveBeenCalledTimes(1);
    expect(launched[1].close).not.toHaveBeenCalled();
  });

  // covers: spec 0009 AC-8
  it("closes after five minutes with no render", async () => {
    const { launch, launched } = launcher();

    (await acquireBrowser(launch)).release();
    await vi.advanceTimersByTimeAsync(BROWSER_IDLE_MS - 1);
    expect(launched[0].close).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(launched[0].close).toHaveBeenCalledTimes(1);

    await acquireBrowser(launch);
    expect(launch).toHaveBeenCalledTimes(2);
  });

  // covers: spec 0009 AC-8
  it("resets the idle countdown on each render, and never closes while one runs", async () => {
    const { launch, launched } = launcher();

    (await acquireBrowser(launch)).release();
    await vi.advanceTimersByTimeAsync(BROWSER_IDLE_MS - 1000);
    const running = await acquireBrowser(launch);
    await vi.advanceTimersByTimeAsync(BROWSER_IDLE_MS * 2);

    expect(launched[0].close).not.toHaveBeenCalled();
    running.release();
    await vi.advanceTimersByTimeAsync(BROWSER_IDLE_MS);
    expect(launched[0].close).toHaveBeenCalledTimes(1);
  });

  // covers: spec 0009 AC-8
  it("kills an idle browser whose close hangs", async () => {
    const hung = fakeBrowser({ closeHangs: true });
    const launch = vi.fn(async () => hung);

    (await acquireBrowser(launch)).release();
    await vi.advanceTimersByTimeAsync(BROWSER_IDLE_MS + BROWSER_CLOSE_MS);

    expect(hung.kill).toHaveBeenCalledWith("SIGKILL");
  });

  // covers: spec 0009 AC-8: a hung close kills the browser, the next export relaunches
  it("relaunches after a lease kills the browser", async () => {
    const { launch, launched } = launcher();

    const lease = await acquireBrowser(launch);
    lease.kill();
    lease.release();
    await acquireBrowser(launch);

    expect(launched[0].kill).toHaveBeenCalledWith("SIGKILL");
    expect(launch).toHaveBeenCalledTimes(2);
  });

  it("ignores a second release", async () => {
    const { launch, launched } = launcher();

    const first = await acquireBrowser(launch);
    const second = await acquireBrowser(launch);
    first.release();
    first.release();
    await vi.advanceTimersByTimeAsync(BROWSER_IDLE_MS);

    expect(launched[0].close).not.toHaveBeenCalled();
    second.release();
  });

  it("keeps its idle timer from holding the process open", async () => {
    const { launch } = launcher();
    vi.useRealTimers();
    const unref = vi.spyOn(globalThis, "setTimeout");

    (await acquireBrowser(launch)).release();

    const timer = unref.mock.results.at(-1)?.value as { hasRef?: () => boolean };
    expect(timer.hasRef?.()).toBe(false);
    clearTimeout(timer as unknown as ReturnType<typeof setTimeout>);
    unref.mockRestore();
  });
});
