import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BROWSER_CLOSE_MS, EXPORT_DEADLINE_MS, withRenderDeadline } from "./render-deadline";
import { RenderTimeoutError } from "./render-timeout";

// A render's lease on the shared browser: its context and how to end it.
function fakeLease({ closeHangs = false, closeFails = false } = {}) {
  const context = { id: "context" };
  const close = vi.fn(() =>
    closeHangs
      ? new Promise<void>(() => {})
      : closeFails
        ? Promise.reject(new Error("gone"))
        : Promise.resolve(),
  );
  return { context, close, kill: vi.fn(), release: vi.fn() };
}

const never = () => new Promise<never>(() => {});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("withRenderDeadline", () => {
  // covers: spec 0006 AC-5, spec 0009 AC-8
  it("returns the render's result, closes its context and gives the browser back", async () => {
    const lease = fakeLease();
    const run = vi.fn(() => Promise.resolve("pdf"));

    const result = await withRenderDeadline(() => Promise.resolve(lease), run);

    expect(result).toBe("pdf");
    expect(run).toHaveBeenCalledWith(lease.context);
    expect(lease.close).toHaveBeenCalledTimes(1);
    expect(lease.release).toHaveBeenCalledTimes(1);
    expect(lease.kill).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("gives the open the whole deadline as its own timeout", async () => {
    const open = vi.fn(() => Promise.resolve(fakeLease()));

    await withRenderDeadline(open, () => Promise.resolve("pdf"));

    expect(open).toHaveBeenCalledWith(EXPORT_DEADLINE_MS, expect.any(AbortSignal));
    expect(EXPORT_DEADLINE_MS).toBe(45_000);
  });

  // covers: spec 0009 AC-8: at the deadline the context closes, the browser lives
  it("closes only the context of a render that hangs past the deadline", async () => {
    const lease = fakeLease();

    const rendering = withRenderDeadline(() => Promise.resolve(lease), never);
    const outcome = expect(rendering).rejects.toBeInstanceOf(RenderTimeoutError);
    await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS);
    await outcome;

    expect(lease.close).toHaveBeenCalled();
    expect(lease.kill).not.toHaveBeenCalled();
    expect(lease.release).toHaveBeenCalled();
  });

  // covers: spec 0009 AC-8
  it("kills the browser when the context close hangs past its bound", async () => {
    const lease = fakeLease({ closeHangs: true });

    const rendering = withRenderDeadline(() => Promise.resolve(lease), never);
    const outcome = expect(rendering).rejects.toBeInstanceOf(RenderTimeoutError);
    await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS + BROWSER_CLOSE_MS);
    await outcome;

    expect(lease.kill).toHaveBeenCalledTimes(1);
    expect(lease.release).toHaveBeenCalled();
  });

  // covers: spec 0009 AC-8: a close that throws means the context is gone
  it("does not kill the browser when the context close throws", async () => {
    const lease = fakeLease({ closeFails: true });

    await expect(
      withRenderDeadline(
        () => Promise.resolve(lease),
        () => Promise.resolve("pdf"),
      ),
    ).resolves.toBe("pdf");

    expect(lease.kill).not.toHaveBeenCalled();
    expect(lease.release).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("times out an open that never finishes, and closes the context when it arrives late", async () => {
    let arrive: (lease: ReturnType<typeof fakeLease>) => void = () => {};
    const late = fakeLease();
    const run = vi.fn(() => Promise.resolve("pdf"));

    const rendering = withRenderDeadline(
      () =>
        new Promise<ReturnType<typeof fakeLease>>((resolve) => {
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
    expect(late.close).toHaveBeenCalled();
    expect(late.release).toHaveBeenCalled();
  });

  // covers: spec 0009 AC-8: an open stuck on a wedged browser learns of the
  // deadline, so it can kill the browser it holds
  it("aborts the open's signal at the deadline, and only then", async () => {
    let signal: AbortSignal | undefined;
    const rendering = withRenderDeadline((_, given) => {
      signal = given;
      return never();
    }, never);
    const outcome = expect(rendering).rejects.toBeInstanceOf(RenderTimeoutError);

    await vi.advanceTimersByTimeAsync(EXPORT_DEADLINE_MS - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await outcome;

    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toBeInstanceOf(RenderTimeoutError);
  });

  // covers: spec 0006 AC-5
  it("turns a puppeteer TimeoutError from a step into a RenderTimeoutError", async () => {
    const lease = fakeLease();
    const stepTimeout = Object.assign(new Error("Navigation timeout"), { name: "TimeoutError" });

    await expect(
      withRenderDeadline(
        () => Promise.resolve(lease),
        () => Promise.reject(stepTimeout),
      ),
    ).rejects.toBeInstanceOf(RenderTimeoutError);
    expect(lease.kill).not.toHaveBeenCalled();
    expect(lease.close).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("passes any other error through and still closes the context", async () => {
    const lease = fakeLease();

    await expect(
      withRenderDeadline(
        () => Promise.resolve(lease),
        () => Promise.reject(new RangeError("bad page")),
      ),
    ).rejects.toBeInstanceOf(RangeError);
    expect(lease.close).toHaveBeenCalled();
    expect(lease.release).toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5
  it("passes a failed launch through with nothing to close", async () => {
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
      () => Promise.resolve(fakeLease()),
      () => Promise.resolve("pdf"),
    );

    expect(vi.getTimerCount()).toBe(0);
  });
});
