import { describe, expect, it } from "vitest";

import { inBatches, ORPHAN_GRACE_MS, planOrphans } from "@/lib/photo/orphan-plan";

// Spec 0005, AC-11 and AC-15.
const NOW = new Date("2026-12-15T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const photo = (n: number) => `resume-photos/0000000${n}-1111-4111-8111-111111111111.jpg`;

describe("planOrphans", () => {
  it("sorts every listed blob into exactly one bucket", () => {
    const plan = planOrphans(
      [
        { pathname: photo(1), uploadedAt: ago(ORPHAN_GRACE_MS * 3) },
        { pathname: photo(2), uploadedAt: ago(ORPHAN_GRACE_MS * 3) },
        { pathname: photo(3), uploadedAt: ago(60_000) },
        { pathname: "resume-photos/not-a-uuid.jpg", uploadedAt: ago(ORPHAN_GRACE_MS * 3) },
        { pathname: "resume-photos/../other.jpg", uploadedAt: ago(ORPHAN_GRACE_MS * 3) },
      ],
      new Set([photo(1)]),
      NOW,
    );
    expect(plan).toEqual({
      listed: 5,
      referenced: 1,
      tooNew: 1,
      unmatched: 2,
      orphans: [photo(2)],
    });
  });

  it("keeps a referenced blob however old it is", () => {
    const plan = planOrphans(
      [{ pathname: photo(1), uploadedAt: ago(ORPHAN_GRACE_MS * 400) }],
      new Set([photo(1)]),
      NOW,
    );
    expect(plan.orphans).toEqual([]);
  });

  it("treats a blob exactly 24 hours old as too new, and one a moment older as an orphan", () => {
    expect(
      planOrphans([{ pathname: photo(1), uploadedAt: ago(ORPHAN_GRACE_MS) }], new Set(), NOW)
        .tooNew,
    ).toBe(1);
    expect(
      planOrphans([{ pathname: photo(1), uploadedAt: ago(ORPHAN_GRACE_MS + 1) }], new Set(), NOW)
        .orphans,
    ).toEqual([photo(1)]);
  });

  it("lists nothing for an empty store", () => {
    expect(planOrphans([], new Set([photo(1)]), NOW)).toEqual({
      listed: 0,
      referenced: 0,
      tooNew: 0,
      unmatched: 0,
      orphans: [],
    });
  });
});

describe("inBatches", () => {
  it("splits into batches of at most 100", () => {
    const batches = inBatches(Array.from({ length: 250 }, (_, i) => i));
    expect(batches.map((batch) => batch.length)).toEqual([100, 100, 50]);
  });

  it("returns no batch for nothing", () => {
    expect(inBatches([])).toEqual([]);
  });
});
