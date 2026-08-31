// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import {
  ResumeUpdatedAtProvider,
  useResumeUpdatedAtRef,
} from "@/lib/resume/resume-updated-at-context";

describe("useResumeUpdatedAtRef", () => {
  it("returns null when rendered outside a provider", () => {
    const { result } = renderHook(() => useResumeUpdatedAtRef());
    expect(result.current).toBeNull();
  });

  it("returns a ref seeded with the provider's initial value", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResumeUpdatedAtProvider initialUpdatedAt="2024-01-01T00:00:00.000Z">
        {children}
      </ResumeUpdatedAtProvider>
    );
    const { result } = renderHook(() => useResumeUpdatedAtRef(), { wrapper });
    expect(result.current?.current).toBe("2024-01-01T00:00:00.000Z");
  });

  it("supports a null initial value (a brand-new, never-saved draft)", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResumeUpdatedAtProvider initialUpdatedAt={null}>{children}</ResumeUpdatedAtProvider>
    );
    const { result } = renderHook(() => useResumeUpdatedAtRef(), { wrapper });
    expect(result.current?.current).toBeNull();
  });

  it("mutating .current doesn't create a new ref object (no re-render needed)", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResumeUpdatedAtProvider initialUpdatedAt="a">{children}</ResumeUpdatedAtProvider>
    );
    const { result } = renderHook(() => useResumeUpdatedAtRef(), { wrapper });
    const ref = result.current;
    if (ref) {
      ref.current = "b";
    }
    expect(result.current).toBe(ref);
    expect(result.current?.current).toBe("b");
  });
});
