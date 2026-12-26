import { beforeEach, describe, expect, it, vi } from "vitest";

// Every DB/session touchpoint is mocked — this suite verifies this file's
// own branching logic (identity resolution, ownership filters, upsert
// rules, stale-write conflict detection), not Mongoose or a real database;
// the E2E suite already exercises real reads/writes end to end.
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn(), requireUser: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
// The share page's cached read calls cacheLife; outside Next it is a no op.
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
vi.mock("@/models/Resume", () => ({
  ResumeModel: {
    exists: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    updateOne: vi.fn(),
  },
}));
vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimitForIp: vi.fn(),
  hasRateLimitRoomForIp: vi.fn(),
  refundRateLimitForIp: vi.fn(),
  RateLimitedError: class RateLimitedError extends Error {
    constructor(readonly bucket: string) {
      super(bucket);
    }
  },
}));
vi.mock("@/models/DeletedResumeEntry", () => ({
  DeletedResumeEntryModel: {
    create: vi.fn(),
    countDocuments: vi.fn(),
    find: vi.fn(),
    findOneAndDelete: vi.fn(),
  },
  MAX_DELETED_ENTRIES_PER_RESUME: 100,
}));
// The real ResumeDocument catalogs, loaded the way getTranslations would.
vi.mock("@/lib/resume/document-messages", async () => {
  const { documentText } = await import("@/lib/test/translations");
  return { getDocumentText: vi.fn(async (language: "en") => documentText(language)) };
});

import mongoose from "mongoose";
import { cookies } from "next/headers";

import { getSession } from "@/lib/auth/dal";
import {
  consumeRateLimitForIp,
  hasRateLimitRoomForIp,
  RateLimitedError,
  refundRateLimitForIp,
} from "@/lib/rate-limit";
import * as service from "@/lib/resume/service";
import { DeletedResumeEntryModel } from "@/models/DeletedResumeEntry";
import { ResumeModel } from "@/models/Resume";

// Mimics a Mongoose Query: chainable (.select/.sort/.lean all return the
// same object) and thenable, resolving to whatever the test hands it.
function queryMock(resolvedValue: unknown) {
  const q: {
    select: ReturnType<typeof vi.fn>;
    sort: ReturnType<typeof vi.fn>;
    lean: ReturnType<typeof vi.fn>;
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => unknown;
  } = {
    select: vi.fn(() => q),
    sort: vi.fn(() => q),
    lean: vi.fn(() => q),
    then: (resolve, reject) => Promise.resolve(resolvedValue).then(resolve, reject),
  };
  return q;
}

// What an anon upsert returns with includeResultMetadata: the document,
// and whether it updated one that already existed.
function upsertResult(value: unknown, updatedExisting = false) {
  return queryMock({ value, lastErrorObject: { updatedExisting } });
}

// The UI locale the calling action would pass (spec 0013, AC-5); these
// tests cover the service, so they pass English unless a test is about it.
const saveResumeSection = (
  input: service.ResumeSectionUpdate,
  resumeId?: string,
  expectedUpdatedAt?: string,
) => service.saveResumeSection(input, resumeId, expectedUpdatedAt, "en");
const setPhoto = (photo: Parameters<typeof service.setPhoto>[0], resumeId?: string) =>
  service.setPhoto(photo, "en", resumeId);
type ImportInput = Parameters<typeof service.createResumeFromImport>[0];
const createResumeFromImport = (
  input: Omit<ImportInput, "documentLanguage"> & Partial<Pick<ImportInput, "documentLanguage">>,
  ownerId?: string,
) => service.createResumeFromImport({ documentLanguage: null, ...input }, "en", ownerId);
const createResumeFromOnboarding = (
  input: Parameters<typeof service.createResumeFromOnboarding>[0],
) => service.createResumeFromOnboarding(input, "en");

const ALLOWED = { allowed: true, limit: 20, remaining: 19, retryAfterSeconds: 1 };
const REFUSED = { allowed: false, limit: 20, remaining: 0, retryAfterSeconds: 1 };

function cookieJar(entries: Record<string, string> = {}) {
  return {
    get: (name: string) => (name in entries ? { value: entries[name] } : undefined),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

// covers: spec 0009 AC-11
describe("getExportTarget", () => {
  const FIELDS =
    "_id layoutSettings.pageFormat layoutSettings.marginTopBottom personalDetails.fullName";

  it("reads only the fields a PDF export needs, with the same ownership filter", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const q = queryMock({ _id: "6740000000000000000000a1" });
    vi.mocked(ResumeModel.findOne).mockReturnValue(q as never);

    const result = await service.getExportTarget("6740000000000000000000a1");

    expect(ResumeModel.findOne).toHaveBeenCalledWith({
      _id: "6740000000000000000000a1",
      userId: "u1",
      archivedAt: null,
    });
    expect(q.select).toHaveBeenCalledWith(FIELDS);
    expect(result).toEqual({ _id: "6740000000000000000000a1" });
  });

  it("projects the newest resume and the anon draft the same way", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const newest = queryMock(null);
    vi.mocked(ResumeModel.findOne).mockReturnValue(newest as never);
    await service.getExportTarget();
    expect(newest.sort).toHaveBeenCalledWith({ updatedAt: -1 });
    expect(newest.select).toHaveBeenCalledWith(FIELDS);

    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    const anon = queryMock(null);
    vi.mocked(ResumeModel.findOne).mockReturnValue(anon as never);
    await service.getExportTarget();
    expect(ResumeModel.findOne).toHaveBeenLastCalledWith({ anonId: "anon-1" });
    expect(anon.select).toHaveBeenCalledWith(FIELDS);
  });

  it("returns null for a malformed id without reading", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);

    expect(await service.getExportTarget("not-an-id")).toBeNull();
    expect(ResumeModel.findOne).not.toHaveBeenCalled();
  });
});

describe("getActiveResume", () => {
  it("returns null for a signed-out visitor with no anon-draft cookie", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    expect(await service.getActiveResume()).toBeNull();
    expect(ResumeModel.findOne).not.toHaveBeenCalled();
  });

  it("looks up by anonId for a signed-out visitor with a draft cookie", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ _id: "6740000000000000000000a1" }) as never,
    );

    const result = await service.getActiveResume();

    expect(ResumeModel.findOne).toHaveBeenCalledWith({ anonId: "anon-1" });
    expect(result).toEqual({ _id: "6740000000000000000000a1", documentLanguage: "en" });
  });

  it("looks up the specific resumeId, scoped to the signed-in user, when given one", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    await service.getActiveResume("6740000000000000000000a1");

    expect(ResumeModel.findOne).toHaveBeenCalledWith({
      _id: "6740000000000000000000a1",
      userId: "u1",
      archivedAt: null,
    });
  });

  it("falls back to the most-recently-updated resume when no resumeId is given", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const q = queryMock({ _id: "latest" });
    vi.mocked(ResumeModel.findOne).mockReturnValue(q as never);

    const result = await service.getActiveResume();

    expect(ResumeModel.findOne).toHaveBeenCalledWith({ userId: "u1", archivedAt: null });
    expect(q.sort).toHaveBeenCalledWith({ updatedAt: -1 });
    expect(q.select).not.toHaveBeenCalled();
    expect(result).toEqual({ _id: "latest", documentLanguage: "en" });
  });

  it("claims a pending anon draft on sign-in before reading the user's resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockResolvedValue(null as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    await service.getActiveResume();

    // One atomic write: a draft the anon TTL removed a moment earlier is
    // simply not matched, instead of a save on a document that is gone.
    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { anonId: "anon-1" },
      { $set: { userId: "u1", anonId: null } },
    );
  });

  // Spec 0009 AC-4: the builder learns whether to clear the anon cookie.
  it("reports a finished claim to the builder, so it can clear the cookie", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockResolvedValue(null as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock({ _id: "r1" }) as never);

    expect(await service.getBuilderResume("6740000000000000000000a1")).toEqual({
      resume: { _id: "r1", documentLanguage: "en" },
      anonDraftClaimed: true,
    });
  });

  it("runs no claim write and reports none once the cookie is gone", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock({ _id: "r1" }) as never);

    expect((await service.getBuilderResume()).anonDraftClaimed).toBe(false);
    expect(ResumeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("never reports a claim for a signed out visitor, whose draft needs the cookie", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock({ _id: "r1" }) as never);

    expect((await service.getBuilderResume()).anonDraftClaimed).toBe(false);
  });

  // The cookie stays, so the next load tries the claim again.
  it("lets a failed claim throw instead of reporting it", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockRejectedValue(new Error("db down"));

    await expect(service.getBuilderResume()).rejects.toThrow("db down");
  });

  // A bad id in /builder/[resumeId], /print/* or an export query string is
  // the same 404 as someone else's id, not a cast error (a 500).
  it("returns null for a malformed resumeId without querying", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    expect(await service.getActiveResume("not-an-id")).toBeNull();
    expect(ResumeModel.findOne).not.toHaveBeenCalled();
  });
});

describe("resolveDefaultResumeId", () => {
  it("returns null for a signed-out visitor", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect(await service.resolveDefaultResumeId("en")).toBeNull();
  });

  it("returns the existing most-recent resume's id when one exists", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock({ _id: "existing-id" }) as never);

    expect(await service.resolveDefaultResumeId("en")).toBe("existing-id");
    expect(ResumeModel.create).not.toHaveBeenCalled();
  });

  it("creates a new resume when the signed-in user has none yet", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);

    expect(await service.resolveDefaultResumeId("en")).toBe("new-id");
    expect(ResumeModel.create).toHaveBeenCalledWith({
      userId: "u1",
      documentLanguage: "en",
      name: "Resume",
    });
  });
});

describe("saveResumeSection", () => {
  it("throws when there's no signed-in user and no anon-draft cookie", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    await expect(saveResumeSection({ name: "x" })).rejects.toThrow(
      "No resume identity available to save against",
    );
  });

  it("upserts when no resumeId is given (the legacy single-document path)", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.exists).mockResolvedValue({ _id: "x" } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      upsertResult(
        { _id: "6740000000000000000000a1", updatedAt: new Date("2024-01-01T00:00:00.000Z") },
        true,
      ) as never,
    );

    const saved = await saveResumeSection({ name: "New name" });

    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { anonId: "anon-1" },
      // The draft's own name was sent, so only the language is set on insert.
      { $set: { name: "New name" }, $setOnInsert: { documentLanguage: "en" } },
      {
        upsert: true,
        new: true,
        runValidators: false,
        context: "query",
        includeResultMetadata: true,
      },
    );
    expect(saved).toEqual({
      updatedAt: new Date("2024-01-01T00:00:00.000Z"),
      conflict: false,
    });
  });

  it("does not upsert when a resumeId is given (a stale/foreign id fails loudly instead)", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(queryMock(null) as never);

    const result = await saveResumeSection({ name: "x" }, "6740000000000000000000a1");

    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: "6740000000000000000000a1", userId: "u1", archivedAt: null },
      { $set: { name: "x", updatedAt: expect.any(Date) } },
      expect.objectContaining({ upsert: false }),
    );
    expect(result).toBeNull();
  });

  // With no id, `{ userId }` used to match whichever of the user's resumes
  // MongoDB returned first, archived ones included.
  it("writes nothing for a signed-in caller who names no resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    expect(await saveResumeSection({ name: "x" })).toBeNull();
    expect(ResumeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  // Whether a save may create the draft depends on the caller being anon,
  // never on whether an id was sent; the id itself is ignored.
  it("ignores a resumeId from an anon caller and still upserts their draft", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.exists).mockResolvedValue({ _id: "x" } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      upsertResult({ _id: "6740000000000000000000a1", updatedAt: new Date() }, true) as never,
    );

    await saveResumeSection({ name: "x" }, "6740000000000000000000a1");

    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { anonId: "anon-1" },
      { $set: { name: "x" }, $setOnInsert: { documentLanguage: "en" } },
      expect.objectContaining({ upsert: true }),
    );
  });

  it("turns on runValidators only when the write includes a skills update", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      queryMock({ _id: "6740000000000000000000a1", updatedAt: new Date() }) as never,
    );

    await saveResumeSection({ skills: [] }, "6740000000000000000000a1");

    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ runValidators: true }),
    );
  });

  // Spec 0009 AC-5: one round trip. The write returns the document as it
  // was (`new: false`), projected to updatedAt, with timestamps off and the
  // new updatedAt set by the server in the same $set.
  it("saves a signed in section in one write that returns the old updatedAt", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const q = queryMock({ _id: "6740000000000000000000a1", updatedAt: new Date("2024-01-01") });
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(q as never);
    const before = Date.now();

    const result = await saveResumeSection(
      { name: "x" },
      "6740000000000000000000a1",
      "2024-01-01T00:00:00.000Z",
    );

    const [filter, update, options] = vi.mocked(ResumeModel.findOneAndUpdate).mock.calls[0];
    expect(filter).toEqual({ _id: "6740000000000000000000a1", userId: "u1", archivedAt: null });
    expect(options).toEqual({
      upsert: false,
      new: false,
      timestamps: false,
      runValidators: false,
      context: "query",
    });
    expect(q.select).toHaveBeenCalledWith("updatedAt");
    const written = (update as { $set: { name: string; updatedAt: Date } }).$set;
    expect(written.name).toBe("x");
    expect(written.updatedAt.getTime()).toBeGreaterThanOrEqual(before);
    // The value the write set, not one read back.
    expect(result).toEqual({ updatedAt: written.updatedAt, conflict: false });
    expect(ResumeModel.findOne).not.toHaveBeenCalled();
    expect(ResumeModel.exists).not.toHaveBeenCalled();
  });

  it("reports no conflict when no expectedUpdatedAt is given", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      queryMock({ updatedAt: new Date("2024-01-01T00:00:00.000Z") }) as never,
    );

    const result = await saveResumeSection({ name: "x" }, "6740000000000000000000a1");
    expect(result?.conflict).toBe(false);
  });

  it("reports a conflict when the old updatedAt differs from expectedUpdatedAt", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      queryMock({ updatedAt: new Date("2024-01-01T00:00:00.000Z") }) as never,
    );

    const result = await saveResumeSection(
      { name: "x" },
      "6740000000000000000000a1",
      "2024-01-01T00:00:00.001Z", // 1ms different from the old value
    );

    expect(result?.conflict).toBe(true);
  });

  it("reports no conflict when expectedUpdatedAt exactly matches, millisecond-precise", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      queryMock({ updatedAt: new Date("2024-01-01T00:00:00.123Z") }) as never,
    );

    const result = await saveResumeSection(
      { name: "x" },
      "6740000000000000000000a1",
      "2024-01-01T00:00:00.123Z",
    );

    expect(result?.conflict).toBe(false);
  });

  // The stale tab case end to end: the save lands and warns, and the next
  // save carrying the returned updatedAt is clean.
  it("still performs a stale write, then a save with the returned updatedAt is clean", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValueOnce(
      queryMock({ updatedAt: new Date("2000-01-01T00:00:00.000Z") }) as never,
    );

    const first = await saveResumeSection(
      { name: "x" },
      "6740000000000000000000a1",
      "2024-01-01T00:00:00.000Z",
    );
    expect(first?.conflict).toBe(true);

    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValueOnce(
      queryMock({ updatedAt: first!.updatedAt }) as never,
    );
    const second = await saveResumeSection(
      { name: "y" },
      "6740000000000000000000a1",
      first!.updatedAt.toISOString(),
    );
    expect(second?.conflict).toBe(false);
    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it("checks an anon save against a read of its draft, and projects the write", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ updatedAt: new Date("2024-01-01T00:00:00.000Z") }) as never,
    );
    vi.mocked(ResumeModel.exists).mockResolvedValue({ _id: "x" } as never);
    const q = upsertResult({ updatedAt: new Date("2024-06-01T00:00:00.000Z") }, true);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(q as never);

    const result = await saveResumeSection({ name: "x" }, undefined, "2023-01-01T00:00:00.000Z");

    expect(q.select).toHaveBeenCalledWith("updatedAt");
    expect(result).toEqual({ updatedAt: new Date("2024-06-01T00:00:00.000Z"), conflict: true });
  });

  // covers: spec 0009 AC-5: a missing resume returns null, on the anon path too
  it("returns null when the anon upsert writes nothing", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(ResumeModel.exists).mockResolvedValue({ _id: "x" } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(upsertResult(null, true) as never);

    expect(await saveResumeSection({ name: "x" })).toBeNull();
  });

  // covers: spec 0009 AC-5: a missing resume returns null, signed in
  it("returns null when the signed in resume is gone", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(queryMock(null) as never);

    expect(
      await saveResumeSection(
        { name: "x" },
        "6740000000000000000000a1",
        "2024-01-01T00:00:00.000Z",
      ),
    ).toBeNull();
  });
});

// Spec 0003 AC-7: one anon-draft unit per draft actually created.
describe("anon draft limit on saves", () => {
  const draft = { _id: "6740000000000000000000a1", updatedAt: new Date() };

  beforeEach(() => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
  });

  it("spends one unit when the save creates the draft", async () => {
    vi.mocked(ResumeModel.exists).mockResolvedValue(null);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(ALLOWED);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(upsertResult(draft) as never);

    const saved = await saveResumeSection({ name: "x" });

    expect(ResumeModel.exists).toHaveBeenCalledWith({ anonId: "anon-1" });
    expect(consumeRateLimitForIp).toHaveBeenCalledWith("anon-draft");
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
    expect(saved?.updatedAt).toBe(draft.updatedAt);
  });

  it("never counts a save into a draft that already exists", async () => {
    vi.mocked(ResumeModel.exists).mockResolvedValue({ _id: draft._id } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(upsertResult(draft, true) as never);

    await saveResumeSection({ name: "x" });

    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
  });

  it("refuses and writes nothing when the bucket is used up", async () => {
    vi.mocked(ResumeModel.exists).mockResolvedValue(null);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(REFUSED);

    await expect(saveResumeSection({ name: "x" })).rejects.toBeInstanceOf(RateLimitedError);
    expect(ResumeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  // Parallel first saves all read "no draft"; only the one whose upsert
  // inserted keeps its unit.
  it("refunds the unit when a sibling save created the draft first", async () => {
    vi.mocked(ResumeModel.exists).mockResolvedValue(null);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(ALLOWED);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(upsertResult(draft, true) as never);

    await saveResumeSection({ name: "x" });

    expect(refundRateLimitForIp).toHaveBeenCalledWith("anon-draft");
  });

  it("refunds the unit when the write itself fails", async () => {
    vi.mocked(ResumeModel.exists).mockResolvedValue(null);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(ALLOWED);
    const failing = {
      select: () => failing,
      lean: () => Promise.reject(new Error("db down")),
    };
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(failing as never);

    await expect(saveResumeSection({ name: "x" })).rejects.toThrow("db down");
    expect(refundRateLimitForIp).toHaveBeenCalledWith("anon-draft");
  });

  it("never touches the bucket for a signed in save", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(queryMock(draft) as never);

    await saveResumeSection({ name: "x" }, "6740000000000000000000a1");

    expect(ResumeModel.exists).not.toHaveBeenCalled();
    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
  });
});

describe("setSharing", () => {
  it("throws when there's no resume to share yet", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockResolvedValue(null as never);

    await expect(service.setSharing(true, "6740000000000000000000a1")).rejects.toThrow(
      "No resume to share yet",
    );
  });

  it("generates a shareId the first time sharing is enabled", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const resume = {
      shareId: undefined,
      sharingEnabled: false,
      updatedAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(ResumeModel.findOne).mockResolvedValue(resume as never);

    const result = await service.setSharing(true, "6740000000000000000000a1");

    expect(resume.shareId).toBeTruthy();
    expect(resume.sharingEnabled).toBe(true);
    expect(result.sharingEnabled).toBe(true);
    expect(resume.save).toHaveBeenCalledWith({ validateModifiedOnly: true });
  });

  it("keeps the existing shareId stable across a disable/re-enable cycle", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const resume = {
      shareId: "already-set",
      sharingEnabled: false,
      updatedAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(ResumeModel.findOne).mockResolvedValue(resume as never);

    const result = await service.setSharing(true, "6740000000000000000000a1");

    expect(result.shareId).toBe("already-set");
  });

  it("disabling sharing leaves the shareId in place (only the flag flips)", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const resume = {
      shareId: "already-set",
      sharingEnabled: true,
      updatedAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(ResumeModel.findOne).mockResolvedValue(resume as never);

    const result = await service.setSharing(false, "6740000000000000000000a1");

    expect(result.shareId).toBe("already-set");
    expect(result.sharingEnabled).toBe(false);
  });
});

// The upload action calls this before it writes anything to blob storage,
// because setPhoto's own throw comes after the object already exists.
describe("canAttachPhoto", () => {
  it("is false for a visitor with neither a session nor an anon-draft cookie", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    expect(await service.canAttachPhoto()).toBe(false);
    expect(ResumeModel.findOne).not.toHaveBeenCalled();
  });

  // Mirrors setPhoto's upsert rule: with no resumeId there may be no
  // document yet, so an identity is the whole requirement.
  it("is true for an anon caller who already has a draft, without checking the limit", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.exists).mockResolvedValue({ _id: "x" } as never);

    expect(await service.canAttachPhoto()).toBe(true);
    expect(ResumeModel.exists).toHaveBeenCalledWith({ anonId: "anon-1" });
    expect(hasRateLimitRoomForIp).not.toHaveBeenCalled();
  });

  // Spec 0003 AC-7: checked before the blob is stored, without spending a
  // unit (setPhoto spends it).
  it("is true for an anon caller with no draft while the limit has room", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.exists).mockResolvedValue(null);
    vi.mocked(hasRateLimitRoomForIp).mockResolvedValue(true);

    expect(await service.canAttachPhoto()).toBe(true);
    expect(hasRateLimitRoomForIp).toHaveBeenCalledWith("anon-draft");
    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
  });

  it("throws RateLimitedError for an anon caller with no draft once the limit is used up", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.exists).mockResolvedValue(null);
    vi.mocked(hasRateLimitRoomForIp).mockResolvedValue(false);

    await expect(service.canAttachPhoto()).rejects.toBeInstanceOf(RateLimitedError);
  });

  it("checks an explicit resumeId against the caller's own resumes", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ _id: "6740000000000000000000a1" }) as never,
    );

    expect(await service.canAttachPhoto("6740000000000000000000a1")).toBe(true);
    expect(ResumeModel.findOne).toHaveBeenCalledWith({
      _id: "6740000000000000000000a1",
      userId: "u1",
      archivedAt: null,
    });
  });

  it("is false for a signed-in caller who names no resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    expect(await service.canAttachPhoto()).toBe(false);
    expect(ResumeModel.findOne).not.toHaveBeenCalled();
  });

  it("is false for a resumeId the caller does not own", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    expect(await service.canAttachPhoto("someone-elses-id")).toBe(false);
  });
});

describe("setPhoto", () => {
  // setPhoto is the only writer of the field the PDF export fetches, so it
  // re-checks even though its sole caller passes what Blob just returned.
  it("refuses a photo URL outside the blob store", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    await expect(
      setPhoto(
        {
          url: "http://169.254.169.254/latest/meta-data/",
          pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
        },
        "6740000000000000000000a1",
      ),
    ).rejects.toThrow("not a Jovra blob");
    expect(ResumeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("refuses a pathname outside the resume-photos namespace", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    await expect(
      setPhoto(
        {
          url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
          pathname: "../../someone-elses-blob.jpg",
        },
        "6740000000000000000000a1",
      ),
    ).rejects.toThrow("not a Jovra blob");
    expect(ResumeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("throws when a resumeId is given but no matching resume exists (not the first-save case)", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    await expect(
      setPhoto(
        {
          url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
          pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
        },
        "6740000000000000000000a1",
      ),
    ).rejects.toThrow("No resume to attach a photo to yet");
  });

  it("allows a null previous read on the upsert (no-resumeId) path — it's the first save", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(ALLOWED);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      upsertResult({ updatedAt: new Date("2024-01-01T00:00:00.000Z") }) as never,
    );

    const result = await setPhoto({
      url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
    });

    expect(result.previousPhoto).toBeNull();
    expect(result.updatedAt).toBe("2024-01-01T00:00:00.000Z");
    // The empty previous read is the "new draft" read: one unit spent.
    expect(consumeRateLimitForIp).toHaveBeenCalledWith("anon-draft");
  });

  it("does not count a photo set on an anon draft that already exists", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ personalDetails: { photo: null } }) as never,
    );
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      upsertResult({ updatedAt: new Date() }, true) as never,
    );

    await setPhoto(null);

    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
  });

  it("refuses to create an anon draft past the limit, writing nothing", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(REFUSED);

    await expect(setPhoto(null)).rejects.toBeInstanceOf(RateLimitedError);
    expect(ResumeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("returns the previous photo so the caller can delete the old blob", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const oldPhoto = {
      url: "https://store.public.blob.vercel-storage.com/resume-photos/33333333-3333-4333-8333-333333333333.jpg",
      pathname: "resume-photos/33333333-3333-4333-8333-333333333333.jpg",
    };
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ personalDetails: { photo: oldPhoto } }) as never,
    );
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      queryMock({ updatedAt: new Date() }) as never,
    );

    const result = await setPhoto(
      {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/22222222-2222-4222-8222-222222222222.jpg",
        pathname: "resume-photos/22222222-2222-4222-8222-222222222222.jpg",
      },
      "6740000000000000000000a1",
    );

    expect(result.previousPhoto).toEqual(oldPhoto);
  });
});

describe("markResumeExported", () => {
  it("does nothing (no throw) when there's no identity at all", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    await service.markResumeExported("6740000000000000000000a1");
    expect(ResumeModel.updateOne).not.toHaveBeenCalled();
  });

  it("sets lastExportedAt when there is an identity", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({} as never);

    await service.markResumeExported("6740000000000000000000a1");

    expect(ResumeModel.updateOne).toHaveBeenCalledWith(
      { _id: "6740000000000000000000a1", userId: "u1", archivedAt: null },
      { $set: { lastExportedAt: expect.any(Date) } },
    );
  });
});

describe("getSharedResume", () => {
  const ID = "6740000000000000000000a1";
  const UPDATED_AT = new Date("2026-03-04T05:06:07.000Z");

  // First findOne is the gate, the second the cached full read.
  function mockShareReads(resume: Record<string, unknown> | null) {
    const gate = queryMock(
      resume && { _id: new mongoose.Types.ObjectId(ID), updatedAt: UPDATED_AT },
    );
    const full = queryMock(resume);
    vi.mocked(ResumeModel.findOne)
      .mockReturnValueOnce(gate as never)
      .mockReturnValueOnce(full as never);
    return { gate, full };
  }

  it("gates on an enabled, non-archived, unexpired share, projected to _id and updatedAt", async () => {
    const { gate } = mockShareReads({ _id: ID });

    await service.getSharedResume("share-1");

    expect(ResumeModel.findOne).toHaveBeenNthCalledWith(1, {
      shareId: "share-1",
      sharingEnabled: true,
      archivedAt: null,
      // A link issued before expiry existed has no date and keeps
      // working; everything issued since stops at its own.
      $or: [
        { shareExpiresAt: null },
        { shareExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }) },
      ],
    });
    expect(gate.select).toHaveBeenCalledWith("_id updatedAt");
  });

  it("reads the full resume by the gate's _id only when the gate matches", async () => {
    mockShareReads({ _id: ID });
    await service.getSharedResume("share-1");
    expect(ResumeModel.findOne).toHaveBeenNthCalledWith(2, { _id: ID });

    vi.mocked(ResumeModel.findOne).mockReset();
    mockShareReads(null);
    expect(await service.getSharedResume("share-1")).toBeNull();
    expect(ResumeModel.findOne).toHaveBeenCalledTimes(1);
  });

  it("never returns a hidden date of birth, marital status or photo (spec 0003, AC-1)", async () => {
    mockShareReads({
      _id: ID,
      personalDetails: {
        fullName: "Ada",
        dateOfBirth: "1990-01-01",
        showDateOfBirth: false,
        maritalStatus: "Married",
        showMaritalStatus: false,
        photo: null,
        showPhoto: false,
      },
    });

    const result = await service.getSharedResume("share-1");

    expect(result?.personalDetails).toMatchObject({
      fullName: "Ada",
      dateOfBirth: "",
      maritalStatus: "",
      photo: null,
    });
  });

  it("returns plain JSON with defaults filled, no ObjectId, no Date, no private fields", async () => {
    mockShareReads({
      _id: new mongoose.Types.ObjectId(ID),
      shareId: "share-1",
      anonId: null,
      userId: new mongoose.Types.ObjectId(),
      coverLetter: { body: "<p>Private</p>" },
      updatedAt: UPDATED_AT,
      employment: [{ _id: new mongoose.Types.ObjectId(ID), id: "e1", company: "Acme" }],
    });

    const result = await service.getSharedResume("share-1");

    expect(result).toEqual(JSON.parse(JSON.stringify(result)));
    expect(result?.employment).toEqual([{ _id: ID, id: "e1", company: "Acme" }]);
    expect(result?.templateId).toBe("minimal");
    expect(result?.skills).toEqual([]);
    for (const key of ["coverLetter", "shareId", "anonId", "userId", "updatedAt", "_id"]) {
      expect(result).not.toHaveProperty(key);
    }
  });

  // covers: spec 0013 AC-7: the language is normalised inside the cached read
  it.each([
    ["kept when supported", "fr", "fr"],
    ["read as English when missing (a row from before the field)", undefined, "en"],
    ["read as English when unknown", "de", "en"],
  ])("returns documentLanguage %s", async (_label, stored, expected) => {
    mockShareReads({ _id: ID, documentLanguage: stored });

    const result = await service.getSharedResume("share-1");

    expect(result?.documentLanguage).toBe(expected);
  });

  // covers: spec 0009 AC-7: a resume deleted between the gate and the full read
  it("returns null when the resume is gone by the time of the full read", async () => {
    const gate = queryMock({ _id: new mongoose.Types.ObjectId(ID), updatedAt: UPDATED_AT });
    vi.mocked(ResumeModel.findOne)
      .mockReturnValueOnce(gate as never)
      .mockReturnValueOnce(queryMock(null) as never);

    expect(await service.getSharedResume("share-1")).toBeNull();
  });
});

describe("setSharing and rotateShareLink", () => {
  function resumeDoc(overrides: Record<string, unknown> = {}) {
    return {
      shareId: null,
      sharingEnabled: false,
      shareExpiresAt: null,
      updatedAt: new Date("2024-01-01T00:00:00.000Z"),
      save: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    };
  }

  beforeEach(() => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
  });

  it("stamps an expiry when sharing is turned on", async () => {
    const doc = resumeDoc();
    vi.mocked(ResumeModel.findOne).mockResolvedValue(doc as never);

    const result = await service.setSharing(true, "6740000000000000000000a1");

    expect(doc.shareId).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(new Date(result.shareExpiresAt!).getTime()).toBeGreaterThan(Date.now());
  });

  // Turning sharing back on is an explicit act, so it restarts the clock
  // even on a link whose window had already run out.
  it("restarts the window when sharing is re-enabled on an existing link", async () => {
    const doc = resumeDoc({
      shareId: "existing",
      shareExpiresAt: new Date("2020-01-01T00:00:00.000Z"),
    });
    vi.mocked(ResumeModel.findOne).mockResolvedValue(doc as never);

    const result = await service.setSharing(true, "6740000000000000000000a1");

    expect(doc.shareId).toBe("existing");
    expect(new Date(result.shareExpiresAt!).getTime()).toBeGreaterThan(Date.now());
  });

  // A second tab re-sending setSharing(true) on a link that is already
  // live would otherwise keep pushing its expiry out — a renewal nobody
  // asked for, on a link the owner may have shared months ago.
  it("does not renew a live link when sharing is already on", async () => {
    const expiry = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const doc = resumeDoc({ shareId: "existing", sharingEnabled: true, shareExpiresAt: expiry });
    vi.mocked(ResumeModel.findOne).mockResolvedValue(doc as never);

    await service.setSharing(true, "6740000000000000000000a1");

    expect(doc.shareExpiresAt).toBe(expiry);
  });

  it("does renew a link whose window has already run out", async () => {
    const doc = resumeDoc({
      shareId: "existing",
      sharingEnabled: true,
      shareExpiresAt: new Date("2020-01-01T00:00:00.000Z"),
    });
    vi.mocked(ResumeModel.findOne).mockResolvedValue(doc as never);

    const result = await service.setSharing(true, "6740000000000000000000a1");

    expect(new Date(result.shareExpiresAt!).getTime()).toBeGreaterThan(Date.now());
  });

  // A link from before expiry existed stays non-expiring until the owner
  // does something explicit — rotating it, or switching sharing off and
  // back on. A redundant enable is not that.
  it("leaves a legacy link without an expiry when sharing is already on", async () => {
    const doc = resumeDoc({ shareId: "legacy", sharingEnabled: true, shareExpiresAt: null });
    vi.mocked(ResumeModel.findOne).mockResolvedValue(doc as never);

    const result = await service.setSharing(true, "6740000000000000000000a1");

    expect(doc.shareExpiresAt).toBeNull();
    expect(result.shareExpiresAt).toBeNull();
  });

  it("leaves the expiry alone when sharing is turned off", async () => {
    const expiry = new Date("2030-01-01T00:00:00.000Z");
    const doc = resumeDoc({ shareId: "existing", sharingEnabled: true, shareExpiresAt: expiry });
    vi.mocked(ResumeModel.findOne).mockResolvedValue(doc as never);

    await service.setSharing(false, "6740000000000000000000a1");

    expect(doc.shareExpiresAt).toBe(expiry);
    expect(doc.sharingEnabled).toBe(false);
  });

  // Revoking one link without revoking sharing for everyone else.
  it("rotating replaces the id and starts a fresh window", async () => {
    const doc = resumeDoc({
      shareId: "old-id",
      sharingEnabled: true,
      shareExpiresAt: new Date("2025-01-01T00:00:00.000Z"),
    });
    vi.mocked(ResumeModel.findOne).mockResolvedValue(doc as never);

    const result = await service.rotateShareLink("6740000000000000000000a1");

    expect(result.shareId).not.toBe("old-id");
    expect(doc.sharingEnabled).toBe(true);
    expect(new Date(result.shareExpiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("refuses to share or rotate when a signed-in caller names no resume", async () => {
    await expect(service.setSharing(true)).rejects.toThrow("No resume to share yet");
    await expect(service.rotateShareLink()).rejects.toThrow("No resume to rotate a share link for");
    expect(ResumeModel.findOne).not.toHaveBeenCalled();
  });

  it("refuses to rotate a resume the caller does not own", async () => {
    vi.mocked(ResumeModel.findOne).mockResolvedValue(null as never);

    await expect(service.rotateShareLink("someone-elses")).rejects.toThrow(
      "No resume to rotate a share link for",
    );
  });
});

describe("recordDeletedEntry / getRecentlyDeletedEntries / restoreDeletedEntry", () => {
  // The resume a tombstone names must be one the caller may write to; by
  // default it is. Tests about refusals override this.
  beforeEach(() => {
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ _id: "6740000000000000000000a1" }) as never,
    );
    vi.mocked(DeletedResumeEntryModel.countDocuments).mockResolvedValue(0 as never);
  });

  it("recordDeletedEntry stores nothing once the resume holds the most entries it may keep", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.countDocuments).mockResolvedValue(100 as never);

    await service.recordDeletedEntry({
      section: "skills",
      data: { name: "Go" },
      resumeId: "6740000000000000000000a1",
    });

    expect(DeletedResumeEntryModel.countDocuments).toHaveBeenCalledWith({
      resumeId: "6740000000000000000000a1",
    });
    expect(DeletedResumeEntryModel.create).not.toHaveBeenCalled();
  });

  it("recordDeletedEntry still stores one below the limit", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.countDocuments).mockResolvedValue(99 as never);
    vi.mocked(DeletedResumeEntryModel.create).mockResolvedValue({} as never);

    await service.recordDeletedEntry({
      section: "skills",
      data: { name: "Go" },
      resumeId: "6740000000000000000000a1",
    });

    expect(DeletedResumeEntryModel.create).toHaveBeenCalled();
  });

  it("recordDeletedEntry is a silent no-op with no identity", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    await service.recordDeletedEntry({ section: "employment", data: {} });
    expect(DeletedResumeEntryModel.create).not.toHaveBeenCalled();
  });

  it("recordDeletedEntry stores the tombstone for a signed-in user", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.create).mockResolvedValue({} as never);

    await service.recordDeletedEntry({
      section: "skills",
      data: { name: "Go" },
      resumeId: "6740000000000000000000a1",
    });

    expect(DeletedResumeEntryModel.create).toHaveBeenCalledWith({
      userId: "u1",
      anonId: null,
      resumeId: "6740000000000000000000a1",
      section: "skills",
      customSectionId: null,
      data: { name: "Go" },
    });
  });

  it("recordDeletedEntry stores nothing for a resume the caller may not write to", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    await service.recordDeletedEntry({
      section: "skills",
      data: {},
      resumeId: "6740000000000000000000a1",
    });

    expect(ResumeModel.findOne).toHaveBeenCalledWith({
      _id: "6740000000000000000000a1",
      userId: "u1",
      archivedAt: null,
    });
    expect(DeletedResumeEntryModel.create).not.toHaveBeenCalled();
  });

  it("recordDeletedEntry stores nothing for a signed-in caller who names no resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    await service.recordDeletedEntry({ section: "skills", data: {} });

    expect(DeletedResumeEntryModel.create).not.toHaveBeenCalled();
  });

  it("recordDeletedEntry for an anon caller needs an existing draft", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    await service.recordDeletedEntry({ section: "skills", data: {} });

    expect(ResumeModel.findOne).toHaveBeenCalledWith({ anonId: "anon-1" });
    expect(DeletedResumeEntryModel.create).not.toHaveBeenCalled();
  });

  it("getRecentlyDeletedEntries returns [] for a signed-in caller who names no resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    expect(await service.getRecentlyDeletedEntries()).toEqual([]);
    expect(DeletedResumeEntryModel.find).not.toHaveBeenCalled();
  });

  // An archived, foreign or unnamed target used to cost the tombstone: it
  // was deleted first and its data then pushed into nothing.
  it("restoreDeletedEntry leaves the tombstone in place when the target resume is not writable", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(DeletedResumeEntryModel.findOneAndDelete).not.toHaveBeenCalled();
    expect(ResumeModel.updateOne).not.toHaveBeenCalled();
  });

  it("restoreDeletedEntry claims the tombstone only within the caller's named resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue(null as never);

    await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1");

    expect(DeletedResumeEntryModel.findOneAndDelete).toHaveBeenCalledWith({
      _id: "6740000000000000000000b1",
      userId: "u1",
      resumeId: "6740000000000000000000a1",
    });
  });

  it("getRecentlyDeletedEntries returns [] with no identity", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);

    expect(await service.getRecentlyDeletedEntries()).toEqual([]);
  });

  it("restoreDeletedEntry returns null when the tombstone isn't found (already restored/expired)", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue(null as never);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(ResumeModel.updateOne).not.toHaveBeenCalled();
  });

  it("restoreDeletedEntry pushes the data back onto the matching array", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      section: "skills",
      data: { name: "Go" },
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 1 } as never);

    await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1");

    expect(ResumeModel.updateOne).toHaveBeenCalledWith(
      {
        _id: "6740000000000000000000a1",
        userId: "u1",
        archivedAt: null,
        "skills.99": mongoose.trusted({ $exists: false }),
      },
      { $push: { skills: { name: "Go" } } },
    );
  });

  // A restore obeys the AC-10 caps like a save: the push only matches a
  // list with no entry at the last allowed index. A full list matches
  // nothing, so the tombstone goes back and the restore is refused.
  it("restoreDeletedEntry refuses a restore into a full section and keeps the tombstone", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const stored = { section: "employment", data: { company: "Acme" } };
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      ...stored,
      toObject: () => stored,
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 0 } as never);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(ResumeModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ "employment.49": mongoose.trusted({ $exists: false }) }),
      { $push: { employment: { company: "Acme" } } },
    );
    expect(DeletedResumeEntryModel.create).toHaveBeenCalledWith(stored);
  });

  // The tombstone is claimed before the push. If the resume was archived
  // (or its custom section removed) between the check and the push, the
  // push matches nothing and the tombstone goes back, so nothing is lost.
  it("restoreDeletedEntry puts the tombstone back when the push matches no resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const stored = {
      _id: "6740000000000000000000b1",
      userId: "u1",
      resumeId: "6740000000000000000000a1",
      section: "skills",
      data: { name: "Go" },
      deletedAt: new Date("2026-12-15T10:00:00Z"),
    };
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      ...stored,
      toObject: () => stored,
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 0 } as never);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(DeletedResumeEntryModel.create).toHaveBeenCalledWith(stored);
  });

  it("restoreDeletedEntry puts a custom-section item back when its section is gone", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const stored = { section: "custom", customSectionId: "cs-gone", data: { heading: "x" } };
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      ...stored,
      toObject: () => stored,
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 0 } as never);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(DeletedResumeEntryModel.create).toHaveBeenCalledWith(stored);
  });

  it("restoreDeletedEntry still reports a lost restore when putting the tombstone back fails", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      section: "skills",
      data: { name: "Go" },
      toObject: () => ({}),
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 0 } as never);
    vi.mocked(DeletedResumeEntryModel.create).mockRejectedValue(new Error("db down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("restoreDeletedEntry keeps a custom-section item with no section id listed, restoring nothing", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const stored = { section: "custom", customSectionId: null, data: { heading: "x" } };
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      ...stored,
      toObject: () => stored,
    } as never);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(ResumeModel.updateOne).not.toHaveBeenCalled();
    expect(DeletedResumeEntryModel.create).toHaveBeenCalledWith(stored);
  });

  it("restoreDeletedEntry puts the tombstone back when the push throws", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const stored = { section: "skills", data: { name: "Go" } };
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      ...stored,
      toObject: () => stored,
    } as never);
    vi.mocked(ResumeModel.updateOne).mockRejectedValue(new Error("connection reset"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(
      await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1"),
    ).toBeNull();
    expect(DeletedResumeEntryModel.create).toHaveBeenCalledWith(stored);
    expect(log).toHaveBeenCalledWith("Failed to restore a deleted entry", "Error");
    log.mockRestore();
  });

  it("restoreDeletedEntry restoring a custom-section item pushes into the matching section", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      section: "custom",
      customSectionId: "cs1",
      data: { heading: "x" },
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 1 } as never);

    await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1");

    expect(ResumeModel.updateOne).toHaveBeenCalledWith(
      {
        _id: "6740000000000000000000a1",
        userId: "u1",
        archivedAt: null,
        customSections: mongoose.trusted({
          $elemMatch: { id: "cs1", "items.49": { $exists: false } },
        }),
      },
      { $push: { "customSections.$.items": { heading: "x" } } },
    );
  });

  // The tombstone's payload is the one resume write that stores a whole
  // entry under a computed key, so it never went through the per-field
  // sanitizing the section saves do. Unsanitized, a restore put the HTML
  // straight back into the live resume, which the preview, the shared
  // /r/<shareId> page and the PDF export all render raw.
  it("recordDeletedEntry sanitizes the description before storing the tombstone", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.create).mockResolvedValue({} as never);

    await service.recordDeletedEntry({
      section: "employment",
      data: {
        id: "e1",
        company: "Acme",
        description: '<img src=x onerror="alert(1)"><p>Did stuff.</p>',
      },
      resumeId: "6740000000000000000000a1",
    });

    expect(DeletedResumeEntryModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { id: "e1", company: "Acme", description: "<p>Did stuff.</p>" },
      }),
    );
  });

  // Tombstones written before the fix above are still inside the 24h TTL
  // window, so the restore has to sanitize on the way out as well.
  it("restoreDeletedEntry sanitizes a tombstone that was stored unsanitized", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      section: "employment",
      data: { id: "e1", description: '<img src=x onerror="alert(1)"><p>Did stuff.</p>' },
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 1 } as never);

    await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1");

    expect(ResumeModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $push: { employment: { id: "e1", description: "<p>Did stuff.</p>" } },
    });
  });

  it("restoreDeletedEntry sanitizes an unsanitized custom-section item too", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(DeletedResumeEntryModel.findOneAndDelete).mockResolvedValue({
      section: "custom",
      customSectionId: "cs1",
      data: { id: "i1", description: "<script>alert(1)</script><p>keep</p>" },
    } as never);
    vi.mocked(ResumeModel.updateOne).mockResolvedValue({ matchedCount: 1 } as never);

    await service.restoreDeletedEntry("6740000000000000000000b1", "6740000000000000000000a1");

    expect(ResumeModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $push: { "customSections.$.items": { id: "i1", description: "<p>keep</p>" } },
    });
  });
});

describe("dashboard functions (signed-in only)", () => {
  it("listUserResumes returns [] when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect(await service.listUserResumes()).toEqual([]);
  });

  it("listUserResumes excludes archived resumes and sorts by recency", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    const q = queryMock([{ _id: "6740000000000000000000a1" }]);
    vi.mocked(ResumeModel.find).mockReturnValue(q as never);

    const result = await service.listUserResumes();

    expect(ResumeModel.find).toHaveBeenCalledWith({ userId: "u1", archivedAt: null });
    expect(q.sort).toHaveBeenCalledWith({ updatedAt: -1 });
    expect(result).toEqual([{ _id: "6740000000000000000000a1", documentLanguage: "en" }]);
  });

  // Spec 0009, AC-6: the cards render a full thumbnail, so only the fields
  // no card reads are left out.
  it("listUserResumes leaves out the fields no dashboard card reads", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    const q = queryMock([]);
    vi.mocked(ResumeModel.find).mockReturnValue(q as never);

    await service.listUserResumes();

    expect(q.select).toHaveBeenCalledWith(
      "-coverLetter -shareId -sharingEnabled -shareExpiresAt -anonId -archivedAt",
    );
  });

  it("listArchivedResumes returns an empty list when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    expect(await service.listArchivedResumes()).toEqual([]);
  });

  it("listArchivedResumes only returns archived resumes", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.find).mockReturnValue(queryMock([]) as never);

    await service.listArchivedResumes();

    expect(ResumeModel.find).toHaveBeenCalledWith({
      userId: "u1",
      archivedAt: mongoose.trusted({ $ne: null }),
    });
  });

  it("listArchivedResumes reads only what the archived summary shows", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    const q = queryMock([]);
    vi.mocked(ResumeModel.find).mockReturnValue(q as never);

    await service.listArchivedResumes();

    expect(q.select).toHaveBeenCalledWith("_id name templateId updatedAt lastExportedAt");
  });

  it("createResume throws when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    await expect(service.createResume("en")).rejects.toThrow("Sign in required");
  });

  it("createResume creates a resume scoped to the signed-in user", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);

    expect(await service.createResume("en")).toBe("new-id");
    expect(ResumeModel.create).toHaveBeenCalledWith({
      userId: "u1",
      documentLanguage: "en",
      name: "Resume",
    });
  });

  it("createResumeFromOnboarding throws when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    await expect(
      createResumeFromOnboarding({
        templateId: "minimal",
        fullName: "Ada",
        email: "ada@example.com",
      }),
    ).rejects.toThrow("Sign in required");
  });

  it("createResumeFromOnboarding creates a resume prefilled with the wizard's data", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);

    const id = await createResumeFromOnboarding({
      templateId: "minimal",
      fullName: "Ada Lovelace",
      email: "ada@example.com",
    });

    expect(id).toBe("new-id");
    const createArg = vi.mocked(ResumeModel.create).mock.calls[0][0] as {
      userId: string;
      templateId: string;
      personalDetails: { fullName: string; email: string };
    };
    expect(createArg.userId).toBe("u1");
    expect(createArg.templateId).toBe("minimal");
    expect(createArg.personalDetails.fullName).toBe("Ada Lovelace");
    expect(createArg.personalDetails.email).toBe("ada@example.com");
  });

  it("duplicateResume throws when the original isn't found (wrong owner or id)", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);

    await expect(service.duplicateResume("6740000000000000000000a1")).rejects.toThrow(
      "Resume not found",
    );
  });

  it("duplicateResume strips identity/sharing fields and appends 'copy' to the name", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({
        _id: "orig-id",
        userId: "u1",
        name: "My Resume",
        shareId: "share-1",
        sharingEnabled: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        archivedAt: null,
        templateId: "modern",
      }) as never,
    );
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "copy-id" } as never);

    const result = await service.duplicateResume("6740000000000000000000a1");

    expect(result).toBe("copy-id");
    const createArg = vi.mocked(ResumeModel.create).mock.calls[0][0] as Record<string, unknown>;
    expect(createArg).not.toHaveProperty("shareId");
    expect(createArg).not.toHaveProperty("sharingEnabled");
    expect(createArg).not.toHaveProperty("_id");
    expect(createArg.name).toBe("My Resume copy");
    expect(createArg.templateId).toBe("modern");
  });

  it("duplicateResume falls back to 'Resume copy' when the original has no name", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({
        _id: "orig-id",
        userId: "u1",
        name: "",
        createdAt: new Date(),
        updatedAt: new Date(),
      }) as never,
    );
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "copy-id" } as never);

    await service.duplicateResume("6740000000000000000000a1");

    const createArg = vi.mocked(ResumeModel.create).mock.calls[0][0] as Record<string, unknown>;
    expect(createArg.name).toBe("Resume copy");
  });

  // An archived resume is read only until restored.
  it("duplicateResume and renameResume only match a live resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(queryMock(null) as never);

    await expect(service.duplicateResume("6740000000000000000000a1")).rejects.toThrow();
    await expect(service.renameResume("6740000000000000000000a1", "x")).rejects.toThrow();

    expect(ResumeModel.findOne).toHaveBeenCalledWith({
      _id: "6740000000000000000000a1",
      userId: "u1",
      archivedAt: null,
    });
    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: "6740000000000000000000a1", userId: "u1", archivedAt: null },
      { $set: { name: "x" } },
      { new: true },
    );
  });

  it("renameResume throws when not found", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(queryMock(null) as never);
    await expect(service.renameResume("6740000000000000000000a1", "New name")).rejects.toThrow(
      "Resume not found",
    );
  });

  it("archiveResume throws when not found", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(queryMock(null) as never);
    await expect(service.archiveResume("6740000000000000000000a1")).rejects.toThrow(
      "Resume not found",
    );
  });

  it("archiveResume sets archivedAt", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      queryMock({ _id: "6740000000000000000000a1" }) as never,
    );

    await service.archiveResume("6740000000000000000000a1");

    // Only a live resume: archiving one again would move its 30 day clock.
    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: "6740000000000000000000a1", userId: "u1", archivedAt: null },
      { $set: { archivedAt: expect.any(Date) } },
      { new: true },
    );
  });

  it("restoreArchivedResume throws when not found", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(queryMock(null) as never);
    await expect(service.restoreArchivedResume("6740000000000000000000a1")).rejects.toThrow(
      "Resume not found",
    );
  });

  it("restoreArchivedResume clears archivedAt", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      queryMock({ _id: "6740000000000000000000a1" }) as never,
    );

    await service.restoreArchivedResume("6740000000000000000000a1");

    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: "6740000000000000000000a1",
        userId: "u1",
        archivedAt: mongoose.trusted({ $ne: null }),
      },
      { $set: { archivedAt: null } },
      { new: true },
    );
  });
});

describe("createResumeFromImport", () => {
  it("throws when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    await expect(
      createResumeFromImport({
        personalDetails: {
          fullName: "",
          headline: "",
          email: "",
          phone: "",
          location: "",
          summary: "",
          nationality: "",
        },
        links: [],
        employment: [],
        education: [],
        skills: [],
        languages: [],
        customSections: [],
      }),
    ).rejects.toThrow("Sign in required");
  });

  // "Upload my CV" signs the visitor in and saves the resume in one
  // request, where the new session cannot be read yet.
  it("creates the resume for a given user without reading the session", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);

    await createResumeFromImport(
      {
        personalDetails: {
          fullName: "Ada Lovelace",
          headline: "",
          email: "",
          phone: "",
          location: "",
          summary: "",
          nationality: "",
        },
        links: [],
        employment: [],
        education: [],
        skills: [],
        languages: [],
        customSections: [],
      },
      "u1",
    );

    expect(ResumeModel.create).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1" }));
  });

  it("assigns a fresh id to every entry and sanitizes description HTML", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);

    await createResumeFromImport({
      personalDetails: {
        fullName: "Ada Lovelace",
        headline: "",
        email: "",
        phone: "",
        location: "",
        summary: "",
        nationality: "",
      },
      links: [{ label: "GitHub", url: "https://github.com/ada", type: "portfolio" }],
      employment: [
        {
          company: "Acme",
          title: "Engineer",
          location: "",
          startDate: "",
          endDate: "",
          current: false,
          description: "<script>alert(1)</script><p>Built things.</p>",
        },
      ],
      education: [],
      skills: [{ name: "TypeScript" }],
      languages: [],
      customSections: [],
    });

    const createArg = vi.mocked(ResumeModel.create).mock.calls[0][0] as {
      links: { id: string }[];
      employment: { id: string; description: string }[];
      skills: { id: string }[];
      name: string;
    };
    expect(createArg.name).toBe("Ada Lovelace");
    expect(createArg.links[0].id).toBeTruthy();
    expect(createArg.employment[0].id).toBeTruthy();
    expect(createArg.employment[0].description).toBe("<p>Built things.</p>");
    expect(createArg.skills[0].id).toBeTruthy();
  });

  // The AI extraction schema defaults url to "" when it can't find one
  // (e.g. a "Portfolio" label with no actual link in the PDF) — the real
  // Resume schema requires url on every link, so this used to crash
  // ResumeModel.create entirely and surface as a generic import failure.
  it("drops links with an empty url instead of crashing the create call", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);

    await createResumeFromImport({
      personalDetails: {
        fullName: "Ada Lovelace",
        headline: "",
        email: "",
        phone: "",
        location: "",
        summary: "",
        nationality: "",
      },
      links: [
        { label: "Portfolio", url: "", type: "portfolio" },
        { label: "GitHub", url: "https://github.com/ada", type: "portfolio" },
        { label: "Blank", url: "   ", type: "other" },
      ],
      employment: [],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
    });

    const createArg = vi.mocked(ResumeModel.create).mock.calls[0][0] as {
      links: { label: string; url: string }[];
    };
    expect(createArg.links).toHaveLength(1);
    expect(createArg.links[0].label).toBe("GitHub");
  });

  // Spec 0005, AC-7 and AC-14: one line, after the create, with the new
  // id and field paths only.
  it("logs import_clamped with the new resume id when the clamp changed something", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    await createResumeFromImport({
      personalDetails: {
        fullName: "Ada",
        headline: "",
        email: "",
        phone: "",
        location: "",
        summary: "",
        nationality: "",
      },
      links: [{ label: "x", url: "javascript:alert(1)", type: "other" }],
      employment: [],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
    });

    const createArg = vi.mocked(ResumeModel.create).mock.calls[0][0] as { links: unknown[] };
    expect(createArg.links).toEqual([]);
    const lines = info.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(lines).toContainEqual({
      type: "security",
      event: "import_clamped",
      resumeId: "new-id",
      paths: ["links.0.url"],
      pathCount: 1,
    });
    expect(JSON.stringify(lines)).not.toContain("javascript");
    info.mockRestore();
  });

  it("falls back to a generic name when the extracted resume has no name", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);

    await createResumeFromImport({
      personalDetails: {
        fullName: "",
        headline: "",
        email: "",
        phone: "",
        location: "",
        summary: "",
        nationality: "",
      },
      links: [],
      employment: [],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
    });

    const createArg = vi.mocked(ResumeModel.create).mock.calls[0][0] as { name: string };
    expect(createArg.name).toBe("Imported resume");
  });
});

// Spec 0005, AC-10.
describe("isPhotoPathnameInUse", () => {
  const PATHNAME = "resume-photos/11111111-1111-4111-8111-111111111111.jpg";

  it("looks for any row holding the pathname, with no owner, archive or anon condition", async () => {
    vi.mocked(ResumeModel.exists).mockResolvedValue({ _id: "r2" } as never);

    expect(await service.isPhotoPathnameInUse(PATHNAME)).toBe(true);
    expect(ResumeModel.exists).toHaveBeenCalledWith({ "personalDetails.photo.pathname": PATHNAME });
  });

  it("is false when no row holds it", async () => {
    vi.mocked(ResumeModel.exists).mockResolvedValue(null);

    expect(await service.isPhotoPathnameInUse(PATHNAME)).toBe(false);
  });
});

// covers: spec 0013 AC-4, AC-5
describe("documentLanguage (spec 0013)", () => {
  const EMPTY_IMPORT = {
    personalDetails: {
      fullName: "",
      headline: "",
      email: "",
      phone: "",
      location: "",
      summary: "",
      nationality: "",
    },
    links: [],
    employment: [],
    education: [],
    skills: [],
    languages: [],
    customSections: [],
  };

  function createArg() {
    return vi.mocked(ResumeModel.create).mock.calls[0][0] as unknown as Record<string, unknown>;
  }

  beforeEach(() => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "new-id" } as never);
  });

  it("reads an old row with no language, or an unknown one, as English", async () => {
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock({ _id: "a" }) as never);
    expect((await service.getActiveResume())?.documentLanguage).toBe("en");

    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ _id: "a", documentLanguage: "de" }) as never,
    );
    expect((await service.getActiveResume())?.documentLanguage).toBe("en");

    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ _id: "a", documentLanguage: "ro" }) as never,
    );
    expect((await service.getActiveResume())?.documentLanguage).toBe("ro");
  });

  it("creates a plain resume in the caller's language with the name in it", async () => {
    await service.createResume("fr");
    expect(createArg()).toEqual({ userId: "u1", documentLanguage: "fr", name: "CV" });
  });

  it("creates the legacy /builder default resume in the caller's language", async () => {
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    await service.resolveDefaultResumeId("es");
    expect(createArg()).toMatchObject({ documentLanguage: "es", name: "Currículum" });
  });

  it("creates an onboarding resume in the caller's language", async () => {
    await service.createResumeFromOnboarding(
      { templateId: "minimal", fullName: "Ana", email: "a@example.com" },
      "ro",
    );
    expect(createArg()).toMatchObject({
      documentLanguage: "ro",
      name: "CV",
      templateId: "minimal",
    });
  });

  it("copies the source's language on duplicate and names the copy in it", async () => {
    vi.mocked(ResumeModel.findOne).mockReturnValue(
      queryMock({ _id: "orig", userId: "u1", name: "Mon CV", documentLanguage: "fr" }) as never,
    );
    await service.duplicateResume("6740000000000000000000a1");
    expect(createArg()).toMatchObject({ documentLanguage: "fr", name: "Mon CV (copie)" });
  });

  it("uses the language the import model detected", async () => {
    await service.createResumeFromImport({ ...EMPTY_IMPORT, documentLanguage: "fr" }, "en");
    expect(createArg()).toMatchObject({ documentLanguage: "fr", name: "CV importé" });
  });

  it("falls back to the UI locale when the model named no language", async () => {
    await service.createResumeFromImport({ ...EMPTY_IMPORT, documentLanguage: null }, "ro");
    expect(createArg()).toMatchObject({ documentLanguage: "ro", name: "CV importat" });
  });

  it("keeps an imported full name as the resume name", async () => {
    await service.createResumeFromImport(
      {
        ...EMPTY_IMPORT,
        personalDetails: { ...EMPTY_IMPORT.personalDetails, fullName: "Ana Pop" },
        documentLanguage: "ro",
      },
      "en",
    );
    expect(createArg()).toMatchObject({ documentLanguage: "ro", name: "Ana Pop" });
  });

  it("gives a new anon draft the caller's language and the name in it", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(ALLOWED);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      upsertResult({ updatedAt: new Date() }) as never,
    );

    await service.saveResumeSection({ skills: [] }, undefined, undefined, "fr");

    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { anonId: "anon-1" },
      { $set: { skills: [] }, $setOnInsert: { documentLanguage: "fr", name: "CV" } },
      expect.objectContaining({ upsert: true }),
    );
  });

  it("lets a first anon save that sets the language win over the default", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ jovra_anon_draft: "anon-1" }) as never);
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(ALLOWED);
    vi.mocked(ResumeModel.findOneAndUpdate).mockReturnValue(
      upsertResult({ updatedAt: new Date() }) as never,
    );

    await service.saveResumeSection({ documentLanguage: "ro" }, undefined, undefined, "fr");

    expect(ResumeModel.findOneAndUpdate).toHaveBeenCalledWith(
      { anonId: "anon-1" },
      { $set: { documentLanguage: "ro" }, $setOnInsert: { name: "CV" } },
      expect.objectContaining({ upsert: true }),
    );
  });
});
