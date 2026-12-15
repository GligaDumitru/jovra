import { describe, expect, it } from "vitest";

import {
  applyRefusal,
  inBatches,
  ORPHAN_GRACE_MS,
  ORPHAN_SHARE_FLOOR,
  type OrphanPlan,
  planOrphans,
} from "@/lib/photo/orphan-plan";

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

function plan(counts: { referenced: number; tooNew?: number; orphans: number }): OrphanPlan {
  return {
    listed: counts.referenced + (counts.tooNew ?? 0) + counts.orphans,
    referenced: counts.referenced,
    tooNew: counts.tooNew ?? 0,
    unmatched: 0,
    orphans: Array.from({ length: counts.orphans }, (_, i) => `resume-photos/o${i}.jpg`),
  };
}

// covers: AC-11 (--apply never deletes on a reference read that looks wrong)
describe("applyRefusal", () => {
  it("allows a normal clean up", () => {
    expect(applyRefusal(plan({ referenced: 4, orphans: 18 }), 32)).toBeNull();
  });

  it("refuses when the resumes collection is empty, even with --allow-many", () => {
    expect(applyRefusal(plan({ referenced: 0, orphans: 3 }), 0)).toBe("empty_resumes");
    expect(applyRefusal(plan({ referenced: 0, orphans: 3 }), 0, true)).toBe("empty_resumes");
  });

  it("refuses orphans when not one listed photo is referenced", () => {
    expect(applyRefusal(plan({ referenced: 0, orphans: 3 }), 32)).toBe("no_references");
  });

  it("allows an empty plan with no references, since nothing would be deleted", () => {
    expect(applyRefusal(plan({ referenced: 0, tooNew: 2, orphans: 0 }), 32)).toBeNull();
  });

  it("refuses when orphans are more than half of the photos and past the floor", () => {
    const orphans = ORPHAN_SHARE_FLOOR + 1;
    expect(applyRefusal(plan({ referenced: orphans - 1, orphans }), 32)).toBe("too_many");
  });

  it("allows exactly half of the photos as orphans", () => {
    const orphans = ORPHAN_SHARE_FLOOR + 1;
    expect(applyRefusal(plan({ referenced: orphans, orphans }), 32)).toBeNull();
  });

  it("counts too new photos as photos when judging the share", () => {
    const orphans = ORPHAN_SHARE_FLOOR + 1;
    expect(applyRefusal(plan({ referenced: 1, tooNew: orphans, orphans }), 32)).toBeNull();
  });

  it("allows a high share at or under the floor", () => {
    expect(applyRefusal(plan({ referenced: 1, orphans: ORPHAN_SHARE_FLOOR }), 32)).toBeNull();
  });

  it("lets --allow-many override the reference and share guards", () => {
    expect(applyRefusal(plan({ referenced: 0, orphans: 3 }), 32, true)).toBeNull();
    expect(applyRefusal(plan({ referenced: 1, orphans: 500 }), 32, true)).toBeNull();
  });
});
