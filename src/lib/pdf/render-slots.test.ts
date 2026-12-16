import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/pdf/export-lease", () => ({ EXPORT_LEASE_MS: 60_000 }));

import {
  MAX_RENDERS_PER_INSTANCE,
  releaseRenderSlot,
  takeRenderSlot,
} from "@/lib/pdf/render-slots";

const NOW = 1_000_000;

beforeEach(() => {
  globalThis.__jovraRenderSlots = undefined;
});

// covers: spec 0006 AC-15
describe("render slots", () => {
  it("allows two renders on one instance and refuses a third", () => {
    expect(MAX_RENDERS_PER_INSTANCE).toBe(2);
    expect(takeRenderSlot(NOW)).not.toBeNull();
    expect(takeRenderSlot(NOW)).not.toBeNull();
    expect(takeRenderSlot(NOW)).toBeNull();
  });

  it("frees one slot on release", () => {
    const first = takeRenderSlot(NOW)!;
    takeRenderSlot(NOW);

    releaseRenderSlot(first);

    expect(takeRenderSlot(NOW)).not.toBeNull();
    expect(takeRenderSlot(NOW)).toBeNull();
  });

  it("frees a slot nobody released once it expires, after 60 seconds", () => {
    takeRenderSlot(NOW);
    takeRenderSlot(NOW);

    expect(takeRenderSlot(NOW + 59_999)).toBeNull();
    expect(takeRenderSlot(NOW + 60_000)).not.toBeNull();
  });

  it("frees nothing else on a double release", () => {
    const first = takeRenderSlot(NOW)!;
    takeRenderSlot(NOW);

    releaseRenderSlot(first);
    releaseRenderSlot(first);
    takeRenderSlot(NOW);

    expect(takeRenderSlot(NOW)).toBeNull();
  });

  it("keeps the slots on globalThis, shared by every copy of the module", () => {
    const slot = takeRenderSlot(NOW);

    expect(globalThis.__jovraRenderSlots).toEqual([slot]);
  });
});
