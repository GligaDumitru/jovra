import { describe, expect, it } from "vitest";

import {
  checkCaps,
  describeIndex,
  expiredDeletedEntriesFilter,
  expiryFilters,
  type IndexDefinition,
  planIndexChanges,
  sectionCountPipeline,
  toIndexDefinitions,
} from "@/lib/resume/index-plan";
import { SECTION_CAPS } from "@/lib/validations/resume";
import { DeletedResumeEntryModel, RETENTION_SECONDS } from "@/models/DeletedResumeEntry";
import { ExportLeaseModel } from "@/models/ExportLease";
import { RateLimitModel } from "@/models/RateLimit";
import { ResumeModel } from "@/models/Resume";

// Spec 0003 AC-9: the plan behind scripts/db/resume-indexes.ts.

const declared = toIndexDefinitions(
  ResumeModel.schema.indexes() as [Record<string, unknown>, Record<string, unknown>][],
);
const byName = (name: string) => declared.find((index) => index.name === name)!;

const ID: IndexDefinition = { name: "_id_", key: { _id: 1 } };
// What production has today: the model's indexes under their default
// names, with a plain archivedAt index where the TTL never got built.
const PRODUCTION_TODAY: IndexDefinition[] = [
  ID,
  { name: "userId_1", key: { userId: 1 } },
  { name: "anonId_1", key: { anonId: 1 } },
  { name: "shareId_1", key: { shareId: 1 }, unique: true, sparse: true },
  { name: "archivedAt_1", key: { archivedAt: 1 } },
];

describe("toIndexDefinitions", () => {
  it("keeps only what MongoDB stores on each index", () => {
    expect(byName("anon_draft_ttl")).toEqual({
      name: "anon_draft_ttl",
      key: { updatedAt: 1 },
      expireAfterSeconds: 90 * 24 * 60 * 60,
      partialFilterExpression: { anonId: { $type: "string" } },
    });
    expect(byName("shareId_1")).toEqual({
      name: "shareId_1",
      key: { shareId: 1 },
      unique: true,
      sparse: true,
    });
    expect(byName("userId_1")).toEqual({ name: "userId_1", key: { userId: 1 } });
  });
});

describe("planIndexChanges", () => {
  it("replaces the plain archivedAt index and adds the missing ones on production as it is", () => {
    const { changes, notes } = planIndexChanges(PRODUCTION_TODAY, declared);

    expect(changes).toEqual(
      expect.arrayContaining([
        { kind: "drop", name: "archivedAt_1", reason: expect.any(String) },
        { kind: "create", index: byName("archived_ttl"), reason: "replaces archivedAt_1" },
        { kind: "create", index: byName("anon_draft_ttl"), reason: "missing" },
        { kind: "create", index: byName("photo_pathname_1"), reason: "missing" },
        { kind: "create", index: byName("user_active_updated"), reason: "missing" },
      ]),
    );
    expect(changes).toHaveLength(5);
    expect(notes).toEqual([]);
  });

  it("changes nothing once everything is in place", () => {
    expect(planIndexChanges([ID, ...declared], declared)).toEqual({ changes: [], notes: [] });
  });

  it("recreates a managed index whose definition under its own name differs", () => {
    const stale = { ...byName("archived_ttl"), expireAfterSeconds: 60 };
    const live = [ID, ...declared.filter((index) => index.name !== "archived_ttl"), stale];

    expect(planIndexChanges(live, declared).changes).toEqual([
      { kind: "drop", name: "archived_ttl", reason: expect.stringContaining("TTL 60s") },
      { kind: "create", index: byName("archived_ttl"), reason: "replaces the old definition" },
    ]);
  });

  it("reports, and never changes, an index it does not manage", () => {
    const live = [
      ID,
      ...declared.filter((index) => index.name !== "shareId_1"),
      { name: "shareId_1", key: { shareId: 1 } },
    ];

    const { changes, notes } = planIndexChanges(live, declared);
    expect(changes).toEqual([]);
    expect(notes).toEqual([expect.stringContaining("shareId_1 differs from the model")]);
  });

  it("leaves a non plain index holding a managed key alone", () => {
    const live = [
      ID,
      ...declared.filter((index) => index.name !== "archived_ttl"),
      { name: "archivedAt_unique", key: { archivedAt: 1 }, unique: true },
    ];

    const { changes, notes } = planIndexChanges(live, declared);
    expect(changes).toEqual([]);
    expect(notes).toEqual([expect.stringContaining("archived_ttl is missing; archivedAt_unique")]);
  });

  it("notes a missing index it does not build, and an index the model does not declare", () => {
    const live = [
      ID,
      ...declared.filter((index) => index.name !== "userId_1"),
      { name: "legacy_1", key: { legacy: 1 } },
    ];

    const { changes, notes } = planIndexChanges(live, declared);
    expect(changes).toEqual([]);
    expect(notes).toEqual([
      "userId_1 is missing; this script does not build it",
      expect.stringContaining("legacy_1"),
    ]);
  });

  it("treats a different key order as a different index", () => {
    const want: IndexDefinition = { name: "archived_ttl", key: { a: 1, b: 1 } };
    const live: IndexDefinition[] = [ID, { name: "archived_ttl", key: { b: 1, a: 1 } }];

    expect(planIndexChanges(live, [want]).changes.map((change) => change.kind)).toEqual([
      "drop",
      "create",
    ]);
  });
});

describe("describeIndex", () => {
  it("lists the options that matter", () => {
    expect(describeIndex(byName("anon_draft_ttl"))).toBe(
      'anon_draft_ttl {"updatedAt":1} (TTL 7776000s, partial {"anonId":{"$type":"string"}})',
    );
    expect(describeIndex(byName("shareId_1"))).toBe('shareId_1 {"shareId":1} (unique, sparse)');
    expect(describeIndex(ID)).toBe('_id_ {"_id":1}');
  });
});

describe("sectionCountPipeline", () => {
  it("groups every resume once and measures each capped list", () => {
    const [stage] = sectionCountPipeline();
    expect(Object.keys(stage.$group).sort()).toEqual(["_id", ...Object.keys(SECTION_CAPS)].sort());
    expect(stage.$group._id).toBeNull();
  });
});

describe("checkCaps", () => {
  it("pairs each count with its cap", () => {
    const checks = checkCaps({ links: 3, skills: 120 });
    expect(checks).toContainEqual({ section: "links", largest: 3, cap: SECTION_CAPS.links });
    expect(checks).toContainEqual({ section: "skills", largest: 120, cap: SECTION_CAPS.skills });
  });

  it("reads an empty collection, or a list with no max, as 0", () => {
    expect(checkCaps(undefined).every((check) => check.largest === 0)).toBe(true);
    expect(checkCaps({ customSectionItems: null })).toContainEqual(
      expect.objectContaining({ section: "customSectionItems", largest: 0 }),
    );
  });
});

describe("expiryFilters", () => {
  it("matches what each TTL index would delete right away", () => {
    const now = new Date("2026-12-15T00:00:00.000Z");
    const { anonDrafts, archived } = expiryFilters(now, 90 * 86_400, 30 * 86_400);

    expect(anonDrafts).toEqual({
      anonId: { $type: "string" },
      updatedAt: { $lt: new Date("2026-09-16T00:00:00.000Z") },
    });
    expect(archived).toEqual({ archivedAt: { $lt: new Date("2026-11-15T00:00:00.000Z") } });
  });
});

// Spec 0006 AC-4: the same script builds the export lease TTL index.
describe("planIndexChanges on exportleases", () => {
  const leaseIndexes = toIndexDefinitions(
    ExportLeaseModel.schema.indexes() as [Record<string, unknown>, Record<string, unknown>][],
  );

  it("declares expires_ttl, deleting a lease once it expires", () => {
    expect(leaseIndexes).toEqual([
      { name: "expires_ttl", key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ]);
  });

  it("creates expires_ttl on a collection that does not exist yet", () => {
    expect(planIndexChanges([], leaseIndexes).changes).toEqual([
      { kind: "create", index: leaseIndexes[0], reason: "missing" },
    ]);
  });

  it("changes nothing once it is in place", () => {
    expect(planIndexChanges([ID, ...leaseIndexes], leaseIndexes)).toEqual({
      changes: [],
      notes: [],
    });
  });
});

// Spec 0011 AC-8: the recently deleted entries and rate limit collections.
describe("planIndexChanges on deletedresumeentries", () => {
  const tombstoneIndexes = toIndexDefinitions(
    DeletedResumeEntryModel.schema.indexes() as [
      Record<string, unknown>,
      Record<string, unknown>,
    ][],
  );
  const ttl = tombstoneIndexes.find((index) => index.name === "deleted_at_ttl")!;
  // The three field indexes, under the names MongoDB built them with.
  const fieldIndexes = tombstoneIndexes.filter((index) => index !== ttl);

  it("declares deleted_at_ttl from RETENTION_SECONDS, and names the unnamed ones by default", () => {
    expect(ttl).toEqual({
      name: "deleted_at_ttl",
      key: { deletedAt: 1 },
      expireAfterSeconds: RETENTION_SECONDS,
    });
    expect(RETENTION_SECONDS).toBe(24 * 60 * 60);
    expect(fieldIndexes.map((index) => index.name).sort()).toEqual([
      "anonId_1",
      "resumeId_1",
      "userId_1",
    ]);
  });

  it("creates deleted_at_ttl when it is missing, and never builds the unnamed ones", () => {
    expect(planIndexChanges([ID], tombstoneIndexes)).toEqual({
      changes: [{ kind: "create", index: ttl, reason: "missing" }],
      notes: [
        "userId_1 is missing; this script does not build it",
        "anonId_1 is missing; this script does not build it",
        "resumeId_1 is missing; this script does not build it",
      ],
    });
  });

  it("changes nothing once deleted_at_ttl is in place", () => {
    expect(planIndexChanges([ID, ...tombstoneIndexes], tombstoneIndexes)).toEqual({
      changes: [],
      notes: [],
    });
  });

  it("reports the auto named deletedAt_1 as drift to drop by hand, and changes nothing", () => {
    const live = [ID, ...fieldIndexes, { ...ttl, name: "deletedAt_1" }];

    expect(planIndexChanges(live, tombstoneIndexes)).toEqual({
      changes: [],
      notes: [
        expect.stringMatching(
          /^deleted_at_ttl is live as deletedAt_1 .*drop deletedAt_1 by hand, then run --apply$/,
        ),
      ],
    });
  });

  it("counts the entries the first TTL pass deletes", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    expect(expiredDeletedEntriesFilter(now, RETENTION_SECONDS)).toEqual({
      deletedAt: { $lt: new Date("2026-12-22T12:00:00Z") },
    });
  });
});

describe("planIndexChanges on ratelimits", () => {
  const rateLimitIndexes = toIndexDefinitions(
    RateLimitModel.schema.indexes() as [Record<string, unknown>, Record<string, unknown>][],
  );

  it("reports its unnamed TTL index under the default name, and never builds it", () => {
    expect(rateLimitIndexes).toEqual([
      { name: "expiresAt_1", key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ]);
    expect(planIndexChanges([ID], rateLimitIndexes)).toEqual({
      changes: [],
      notes: ["expiresAt_1 is missing; this script does not build it"],
    });
    expect(planIndexChanges([ID, ...rateLimitIndexes], rateLimitIndexes).notes).toEqual([]);
  });
});
