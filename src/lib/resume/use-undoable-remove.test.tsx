// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useUndoableRemove } from "@/lib/resume/use-undoable-remove";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const fields = [
  { id: "a", name: "First" },
  { id: "b", name: "Second" },
];

describe("useUndoableRemove", () => {
  it("marks an id pending immediately on requestRemove, without calling remove yet", () => {
    const remove = vi.fn();
    const { result } = renderHook(() => useUndoableRemove(fields, remove));

    act(() => {
      result.current.requestRemove("a");
    });

    expect(result.current.pendingIds.has("a")).toBe(true);
    expect(remove).not.toHaveBeenCalled();
  });

  it("calls remove with the entry's index once the undo window elapses", () => {
    const remove = vi.fn();
    const { result } = renderHook(() => useUndoableRemove(fields, remove));

    act(() => {
      result.current.requestRemove("b");
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(remove).toHaveBeenCalledWith(1);
    expect(result.current.pendingIds.has("b")).toBe(false);
  });

  it("undo() cancels the pending removal before the window elapses", () => {
    const remove = vi.fn();
    const { result } = renderHook(() => useUndoableRemove(fields, remove));

    act(() => {
      result.current.requestRemove("a");
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    act(() => {
      result.current.undo("a");
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(remove).not.toHaveBeenCalled();
    expect(result.current.pendingIds.has("a")).toBe(false);
  });

  it("calls onExpire with the live-typed value, not the stale fields-array snapshot", () => {
    const remove = vi.fn();
    const onExpire = vi.fn();
    const liveValues = [
      { id: "a", name: "First (edited after append)" },
      { id: "b", name: "Second" },
    ];
    const { result } = renderHook(() => useUndoableRemove(fields, remove, liveValues, onExpire));

    act(() => {
      result.current.requestRemove("a");
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(onExpire).toHaveBeenCalledWith({ id: "a", name: "First (edited after append)" });
  });

  it("falls back to the fields snapshot for onExpire when no liveValues are given", () => {
    const remove = vi.fn();
    const onExpire = vi.fn();
    const { result } = renderHook(() => useUndoableRemove(fields, remove, undefined, onExpire));

    act(() => {
      result.current.requestRemove("a");
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(onExpire).toHaveBeenCalledWith({ id: "a", name: "First" });
  });

  it("resolves the correct index even if fields reordered while pending (tracked by id, not index)", () => {
    const remove = vi.fn();
    const { result, rerender } = renderHook(
      ({ currentFields }) => useUndoableRemove(currentFields, remove),
      { initialProps: { currentFields: fields } },
    );

    act(() => {
      result.current.requestRemove("b"); // originally index 1
    });

    // Reorder: "b" is now at index 0.
    const reordered = [
      { id: "b", name: "Second" },
      { id: "a", name: "First" },
    ];
    rerender({ currentFields: reordered });

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(remove).toHaveBeenCalledWith(0);
  });

  it("does nothing if the id is no longer present when the timer fires (already removed another way)", () => {
    const remove = vi.fn();
    const { result, rerender } = renderHook(
      ({ currentFields }) => useUndoableRemove(currentFields, remove),
      { initialProps: { currentFields: fields } },
    );

    act(() => {
      result.current.requestRemove("a");
    });
    rerender({ currentFields: [{ id: "b", name: "Second" }] }); // "a" gone already

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(remove).not.toHaveBeenCalled();
  });

  // Spec 0014, AC-4: "load newer" remounts the form inside the undo window.
  it("removes and records nothing when the form goes away inside the undo window", () => {
    const remove = vi.fn();
    const onExpire = vi.fn();
    const { result, unmount } = renderHook(() =>
      useUndoableRemove(fields, remove, fields, onExpire),
    );
    act(() => {
      result.current.requestRemove("a");
    });

    unmount();
    vi.advanceTimersByTime(5000);

    expect(remove).not.toHaveBeenCalled();
    expect(onExpire).not.toHaveBeenCalled();
  });
});
