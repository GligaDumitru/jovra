import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EDITOR_RETRY_DELAY_MS, loadWithRetry } from "./load-description-editor";

describe("loadWithRetry (spec 0010, AC-5)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads once when the first try works", async () => {
    const load = vi.fn().mockResolvedValue("editor");
    await expect(loadWithRetry(load)).resolves.toBe("editor");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("retries once, a second later, and uses the retry", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("chunk failed"))
      .mockResolvedValueOnce("editor");
    const result = loadWithRetry(load);

    await vi.advanceTimersByTimeAsync(EDITOR_RETRY_DELAY_MS - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toBe("editor");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("rejects with the second error when the retry fails too", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("first"))
      .mockRejectedValueOnce(new Error("second"));
    const result = loadWithRetry(load);
    const settled = expect(result).rejects.toThrow("second");

    await vi.advanceTimersByTimeAsync(EDITOR_RETRY_DELAY_MS);
    await settled;
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("loadDescriptionEditor", () => {
  it("shares one load between every caller", async () => {
    vi.resetModules();
    vi.doMock("./description-editor", () => ({ DescriptionEditor: () => null }));
    const { loadDescriptionEditor } = await import("./load-description-editor");

    const first = loadDescriptionEditor();
    expect(loadDescriptionEditor()).toBe(first);
    await expect(first).resolves.toHaveProperty("DescriptionEditor");
    vi.doUnmock("./description-editor");
  });
});
