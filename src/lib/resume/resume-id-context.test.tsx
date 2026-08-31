// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { ResumeIdProvider, useResumeId } from "@/lib/resume/resume-id-context";

describe("useResumeId", () => {
  it("returns undefined when rendered outside a provider", () => {
    const { result } = renderHook(() => useResumeId());
    expect(result.current).toBeUndefined();
  });

  it("returns the resumeId given to the provider", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResumeIdProvider resumeId="abc123">{children}</ResumeIdProvider>
    );
    const { result } = renderHook(() => useResumeId(), { wrapper });
    expect(result.current).toBe("abc123");
  });

  it("returns undefined when the provider is given no resumeId (anon draft)", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ResumeIdProvider>{children}</ResumeIdProvider>
    );
    const { result } = renderHook(() => useResumeId(), { wrapper });
    expect(result.current).toBeUndefined();
  });
});
