// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { toast } from "@/components/ui/toast";
import { useAutosave } from "@/lib/resume/use-autosave";

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useAutosave", () => {
  it("does not save on the initial render (that's hydration, not an edit)", () => {
    const save = vi.fn();
    renderHook(({ value }) => useAutosave(value, save), { initialProps: { value: "initial" } });

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(save).not.toHaveBeenCalled();
  });

  it("debounces rapid edits into a single save call", async () => {
    const save = vi.fn().mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" });
    const { rerender } = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: "initial" },
    });

    rerender({ value: "edit 1" });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    rerender({ value: "edit 2" });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    rerender({ value: "edit 3" });

    await act(async () => {
      vi.advanceTimersByTime(800);
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("edit 3", undefined);
  });

  it("shows a loading toast immediately, before the debounce settles", () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: "initial" },
    });

    rerender({ value: "edited" });

    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ id: "autosave", type: "loading", title: "SAVING…" }),
    );
  });

  it("shows a persistent error toast and returns 'error' status on failure", async () => {
    const save = vi.fn().mockResolvedValue({ error: "Network error" });
    const { rerender, result } = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: "initial" },
    });

    rerender({ value: "edited" });
    await act(async () => {
      vi.advanceTimersByTime(800);
    });

    expect(result.current).toBe("error");
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "autosave",
        type: "error",
        title: "COULDN'T SAVE",
        timeout: 0,
      }),
    );
  });

  it("shows the action's own error message in the error toast", async () => {
    const message = "This text is too long. Keep it under 20,000 characters.";
    const save = vi.fn().mockResolvedValue({ error: message });
    const { rerender } = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: "initial" },
    });

    rerender({ value: "edited" });
    await act(async () => {
      vi.advanceTimersByTime(800);
    });

    expect(toast.add).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: "error", description: message }),
    );
  });

  it("shows an auto-dismissing success toast and returns 'saved' status", async () => {
    const save = vi.fn().mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" });
    const { rerender, result } = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: "initial" },
    });

    rerender({ value: "edited" });
    await act(async () => {
      vi.advanceTimersByTime(800);
    });

    expect(result.current).toBe("saved");
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ id: "autosave", type: "success", title: "SAVED", timeout: 1500 }),
    );
  });

  it("shows a distinct stale-write warning toast on conflict, alongside the saved toast", async () => {
    const save = vi
      .fn()
      .mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z", conflict: true });
    const { rerender } = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: "initial" },
    });

    rerender({ value: "edited" });
    await act(async () => {
      vi.advanceTimersByTime(800);
    });

    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "resume-stale-write",
        type: "warning",
        title: "UPDATED ELSEWHERE",
      }),
    );
  });

  it("does not show a conflict toast when there was none", async () => {
    const save = vi
      .fn()
      .mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z", conflict: false });
    const { rerender } = renderHook(({ value }) => useAutosave(value, save), {
      initialProps: { value: "initial" },
    });

    rerender({ value: "edited" });
    await act(async () => {
      vi.advanceTimersByTime(800);
    });

    expect(toast.add).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: "resume-stale-write" }),
    );
  });
});
