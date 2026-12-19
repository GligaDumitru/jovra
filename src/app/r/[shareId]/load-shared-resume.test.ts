import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/resume/service", () => ({ getSharedResume: vi.fn() }));

import { getSharedResume } from "@/lib/resume/service";

import { loadSharedResume } from "./load-shared-resume";

beforeEach(() => {
  vi.resetAllMocks();
});

// covers: spec 0009 AC-7: the page, metadata and social image share one loader,
// the gate plus the cached read in getSharedResume.
describe("loadSharedResume", () => {
  it("returns what the gated read returns for that share id", async () => {
    const shared = { personalDetails: { fullName: "Ada" } };
    vi.mocked(getSharedResume).mockResolvedValue(shared as never);

    expect(await loadSharedResume("share-1")).toBe(shared);
    expect(getSharedResume).toHaveBeenCalledWith("share-1");
  });

  it("returns null when the link is not live", async () => {
    vi.mocked(getSharedResume).mockResolvedValue(null);

    expect(await loadSharedResume("share-off")).toBeNull();
  });
});
