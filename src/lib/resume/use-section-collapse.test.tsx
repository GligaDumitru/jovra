// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useSectionCollapse } from "@/lib/resume/use-section-collapse";

const keys = ["personal-details", "links", "employment"];

describe("useSectionCollapse", () => {
  it("starts with every section open", () => {
    const { result } = renderHook(() => useSectionCollapse(keys));
    expect(keys.some((key) => result.current.isCollapsed(key))).toBe(false);
    expect(result.current.allCollapsed).toBe(false);
  });

  it("toggles one section closed and open again", () => {
    const { result } = renderHook(() => useSectionCollapse(keys));
    act(() => result.current.toggle("links"));
    expect(result.current.isCollapsed("links")).toBe(true);
    expect(result.current.isCollapsed("employment")).toBe(false);
    act(() => result.current.toggle("links"));
    expect(result.current.isCollapsed("links")).toBe(false);
  });

  it("collapses all, then expands all", () => {
    const { result } = renderHook(() => useSectionCollapse(keys));
    act(() => result.current.toggleAll());
    expect(result.current.allCollapsed).toBe(true);
    expect(keys.every((key) => result.current.isCollapsed(key))).toBe(true);
    act(() => result.current.toggleAll());
    expect(result.current.allCollapsed).toBe(false);
    expect(keys.some((key) => result.current.isCollapsed(key))).toBe(false);
  });

  it("collapse all counts as all collapsed once every section is closed by hand", () => {
    const { result } = renderHook(() => useSectionCollapse(keys));
    act(() => keys.forEach((key) => result.current.toggle(key)));
    expect(result.current.allCollapsed).toBe(true);
  });

  it("expand opens a collapsed section and never closes an open one", () => {
    const { result } = renderHook(() => useSectionCollapse(keys));
    act(() => result.current.toggle("employment"));
    act(() => result.current.expand("employment"));
    expect(result.current.isCollapsed("employment")).toBe(false);
    act(() => result.current.expand("employment"));
    expect(result.current.isCollapsed("employment")).toBe(false);
  });

  it("a new section key is open, so all collapsed turns false", () => {
    const { result, rerender } = renderHook(({ list }) => useSectionCollapse(list), {
      initialProps: { list: keys },
    });
    act(() => result.current.toggleAll());
    rerender({ list: [...keys, "custom:new"] });
    expect(result.current.allCollapsed).toBe(false);
    expect(result.current.isCollapsed("custom:new")).toBe(false);
  });
});
