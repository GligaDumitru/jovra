import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BROWSER_CLOSE_MS, EXPORT_DEADLINE_MS, withRenderDeadline } from "./render-deadline";
import { RenderTimeoutError } from "./render-timeout";

function fakeBrowser({ closeHangs = false } = {}) {
  const kill = vi.fn(() => true);
  const close = vi.fn(() => (closeHangs ? new Promise<void>(() => {}) : Promise.resolve()));
  return { close, kill, process: () => ({ kill }) };
}

const never = () => new Promise<never>(() => {});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("withRenderDeadline", () => {
  // covers: spec 0006 AC-5
  it("returns the render's result and closes the browser without killing it", async () => {
    const browser = fakeBrowser();

    const result = await withRenderDeadline(
      () => Promise.resolve(browser),
      () => Promise.resolve("pdf"),
    );

    expect(result).toBe("pdf");
    expect(browser.close).toHaveBeenCalledTimes(1);
    expect(browser.kill).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("gives the launch the whole deadline as its own timeout", async () => {
    const launch = vi.fn(() => Promise.resolve(fakeBrowser()));

    await withRenderDeadline(launch, () => Promise.resolve("pdf"));

    expect(launch).toHaveBeenCalledWith(EXPORT_DEADLINE_MS);
    expect(EXPORT_DEADLINE_MS).toBe(45_000);
  });

  // covers: spec 0006 AC-5
  it("kills a render whose page never becomes ready at the deadline", async () => {
    const browser = fakeBrowser();

    const rendering = withRenderDeadline(() => Promise.resolve(browser), never);
    const outcome = expect(rendering).rejects.toBeInstanceOf(RenderTimeoutError);
    await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS);
    await outcome;

    expect(browser.kill).toHaveBeenCalledWith("SIGKILL");
    expect(browser.close).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("kills the process when close() hangs past its bound", async () => {
    const browser = fakeBrowser({ closeHangs: true });

    const rendering = withRenderDeadline(
      () => Promise.resolve(browser),
      () => Promise.resolve("pdf"),
    );
    await vi.advanceTimersByTimeAsync(BROWSER_CLOSE_MS);

    await expect(rendering).resolves.toBe("pdf");
    expect(browser.kill).toHaveBeenCalledWith("SIGKILL");
  });

  // covers: spec 0006 AC-5
  it("times out a launch that never finishes, and kills the browser when it arrives late", async () => {
    let arrive: (browser: ReturnType<typeof fakeBrowser>) => void = () => {};
    const late = fakeBrowser();
    const run = vi.fn(() => Promise.resolve("pdf"));

    const rendering = withRenderDeadline(
      () =>
        new Promise<ReturnType<typeof fakeBrowser>>((resolve) => {
          arrive = resolve;
        }),
      run,
    );
    const outcome = expect(rendering).rejects.toBeInstanceOf(RenderTimeoutError);
    await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS);
    await outcome;

    arrive(late);
    await vi.advanceTimersByTimeAsync(0);

    expect(run).not.toHaveBeenCalled();
    expect(late.kill).toHaveBeenCalledWith("SIGKILL");
    expect(late.close).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("turns a puppeteer TimeoutError from a step into a RenderTimeoutError", async () => {
    const browser = fakeBrowser();
    const stepTimeout = Object.assign(new Error("Navigation timeout"), { name: "TimeoutError" });

    await expect(
      withRenderDeadline(
        () => Promise.resolve(browser),
        () => Promise.reject(stepTimeout),
      ),
    ).rejects.toBeInstanceOf(RenderTimeoutError);
    // Not past the deadline, so a normal close is enough.
    expect(browser.kill).not.toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("passes any other error through and still closes the browser", async () => {
    const browser = fakeBrowser();

    await expect(
      withRenderDeadline(
        () => Promise.resolve(browser),
        () => Promise.reject(new RangeError("bad page")),
      ),
    ).rejects.toBeInstanceOf(RangeError);
    expect(browser.close).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("passes a failed launch through with no browser to close", async () => {
    await expect(
      withRenderDeadline(
        () => Promise.reject(new Error("no chromium")),
        () => Promise.resolve("pdf"),
      ),
    ).rejects.toThrow("no chromium");
  });

  // covers: spec 0006 AC-5
  it("leaves no timer behind once the render ends", async () => {
    await withRenderDeadline(
      () => Promise.resolve(fakeBrowser()),
      () => Promise.resolve("pdf"),
    );

    expect(vi.getTimerCount()).toBe(0);
  });

  it("survives a process that is already gone", async () => {
    const browser = {
      close: vi.fn(() => Promise.resolve()),
      process: () => ({
        kill: () => {
          throw new Error("ESRCH");
        },
      }),
    };

    const rendering = withRenderDeadline(() => Promise.resolve(browser), never);
    const outcome = expect(rendering).rejects.toBeInstanceOf(RenderTimeoutError);
    await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS);
    await outcome;
  });
});
