import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

// The read side wall (spec 0004, AC-2, AC-3): every loader that hands a
// stored resume to a render cleans its HTML again and reports a dirty row.
// Mongoose and the session are mocked, as in service.test.ts.
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
// rate-limit.ts reads env.VERCEL for its ip_missing log (spec 0008, AC-3).
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn(), requireUser: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
// The share page's cached read calls cacheLife; outside Next it is a no op.
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));
vi.mock("@/lib/resume/document-messages", async () => {
  const { documentText } = await import("@/lib/test/translations");
  return { getDocumentText: vi.fn(async (language: "en") => documentText(language)) };
});
vi.mock("@/models/Resume", () => ({
  ResumeModel: { findOne: vi.fn(), findOneAndUpdate: vi.fn(), find: vi.fn(), create: vi.fn() },
}));

import { cookies } from "next/headers";

import { getSession } from "@/lib/auth/dal";
import { ANON_DRAFT_COOKIE } from "@/lib/resume/anon-cookie";
import * as service from "@/lib/resume/service";
import { ResumeModel } from "@/models/Resume";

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

function cookieJar(entries: Record<string, string> = {}) {
  return {
    get: (name: string) => (name in entries ? { value: entries[name] } : undefined),
  };
}

const PAYLOAD = '<img src=x onerror="window.__xss=1"><p>Led a team.</p>';
const CLEAN = "<p>Led a team.</p>";

// Each test uses its own resume id: the tripwire logs an id once per
// server process, and that `Set` lives for the whole test file.
let nextId = 0;
function freshId() {
  nextId += 1;
  return `6740000000000000000${String(nextId).padStart(5, "0")}`;
}

function dirtyResume(id = freshId()) {
  return {
    _id: id,
    name: "Main",
    personalDetails: { fullName: "Ada", summary: "<b>not an HTML field</b>" },
    employment: [{ id: "e1", company: "Acme", description: PAYLOAD }],
    education: [{ id: "d1", school: "Uni", description: CLEAN }],
    customSections: [
      { id: "c1", title: "Talks", items: [{ id: "i1", heading: "Conf", description: PAYLOAD }] },
    ],
    coverLetter: { recipient: "Hiring", body: '<a href="//evil.com">site</a>' },
  };
}

function cleanResume(id = freshId()) {
  return {
    _id: id,
    employment: [{ id: "e1", description: CLEAN }],
    education: [],
    customSections: [],
    coverLetter: { body: "<p>Hello</p>" },
  };
}

let info: MockInstance<typeof console.info>;

beforeEach(() => {
  vi.resetAllMocks();
  info = vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  info.mockRestore();
});

function securityLines() {
  return info.mock.calls
    .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
    .filter((line) => line.event === "stored_html_changed");
}

function expectCleaned(resume: ReturnType<typeof dirtyResume>, result: unknown) {
  expect(result).toEqual({
    ...resume,
    // A row with no language reads as English (spec 0013, AC-4).
    documentLanguage: "en",
    employment: [{ ...resume.employment[0], description: CLEAN }],
    customSections: [
      {
        ...resume.customSections[0],
        items: [{ ...resume.customSections[0].items[0], description: CLEAN }],
      },
    ],
    coverLetter: { recipient: "Hiring", body: '<a href="https://evil.com">site</a>' },
  });
}

describe("getSharedResume read side cleaning", () => {
  // The share loader runs two reads (spec 0009, AC-7): the gate, then the
  // full read. Outside Next the 'use cache' read runs every time.
  function mockShareReads(resume: { _id: string } | null) {
    vi.mocked(ResumeModel.findOne)
      .mockReturnValueOnce(
        queryMock(resume && { _id: resume._id, updatedAt: new Date("2026-01-01") }) as never,
      )
      .mockReturnValueOnce(queryMock(resume) as never);
  }

  it("returns stored HTML cleaned and logs the changed paths, never the content", async () => {
    const resume = dirtyResume();
    mockShareReads(resume);

    const result = await service.getSharedResume("share-1");

    expect(result?.employment).toEqual([{ ...resume.employment[0], description: CLEAN }]);
    expect(result?.customSections).toEqual([
      {
        ...resume.customSections[0],
        items: [{ ...resume.customSections[0].items[0], description: CLEAN }],
      },
    ]);
    // The share page never needs the cover letter, so it is not sent.
    expect(result).not.toHaveProperty("coverLetter");
    // The read never mutates what the database handed back.
    expect(resume.employment[0].description).toBe(PAYLOAD);
    expect(securityLines()).toEqual([
      {
        type: "security",
        event: "stored_html_changed",
        resumeId: resume._id,
        loader: "getSharedResume",
        paths: [
          "employment.0.description",
          "customSections.0.items.0.description",
          "coverLetter.body",
        ],
        pathCount: 3,
      },
    ]);
    const logged = info.mock.calls.map(([line]) => String(line)).join("\n");
    expect(logged).not.toContain("onerror");
    expect(logged).not.toContain("evil.com");
    expect(logged).not.toContain("Led a team");
  });

  it("logs a dirty resume once per server process, however often it is read", async () => {
    const resume = dirtyResume();
    mockShareReads(resume);
    mockShareReads(resume);

    await service.getSharedResume("share-1");
    await service.getSharedResume("share-1");

    expect(securityLines()).toHaveLength(1);
  });

  it("logs nothing for a clean resume", async () => {
    const resume = cleanResume();
    mockShareReads(resume);

    expect((await service.getSharedResume("share-1"))?.employment).toEqual(resume.employment);
    expect(securityLines()).toEqual([]);
  });

  it("returns null when no resume matches, without the full read", async () => {
    mockShareReads(null);

    expect(await service.getSharedResume("share-1")).toBeNull();
    expect(ResumeModel.findOne).toHaveBeenCalledTimes(1);
    expect(securityLines()).toEqual([]);
  });
});

describe("getActiveResume read side cleaning", () => {
  it("cleans the signed in resume read by id", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const resume = dirtyResume();
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(resume) as never);

    expectCleaned(resume, await service.getActiveResume(resume._id));
    expect(securityLines()).toEqual([
      expect.objectContaining({ resumeId: resume._id, loader: "getActiveResume", pathCount: 3 }),
    ]);
  });

  it("cleans the signed in user's newest resume", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
    const resume = dirtyResume();
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(resume) as never);

    expectCleaned(resume, await service.getActiveResume());
  });

  it("cleans the anon draft", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    vi.mocked(cookies).mockResolvedValue(cookieJar({ [ANON_DRAFT_COOKIE]: "anon-1" }) as never);
    const resume = dirtyResume();
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(resume) as never);

    const result = await service.getActiveResume();

    expect(ResumeModel.findOne).toHaveBeenCalledWith({ anonId: "anon-1" });
    expectCleaned(resume, result);
  });
});

describe("listUserResumes read side cleaning", () => {
  it("cleans every resume and logs only the dirty ones", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    const dirty = dirtyResume();
    const clean = cleanResume();
    vi.mocked(ResumeModel.find).mockReturnValue(queryMock([dirty, clean]) as never);

    const [first, second] = await service.listUserResumes();

    expectCleaned(dirty, first);
    expect(second).toEqual({ ...clean, documentLanguage: "en" });
    expect(securityLines()).toEqual([
      expect.objectContaining({ resumeId: dirty._id, loader: "listUserResumes" }),
    ]);
  });
});

describe("duplicateResume read side cleaning", () => {
  it("writes a clean copy of a dirty resume and logs the source id", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    const resume = dirtyResume();
    vi.mocked(ResumeModel.findOne).mockReturnValue(queryMock(resume) as never);
    vi.mocked(ResumeModel.create).mockResolvedValue({ _id: "copy-1" } as never);

    await service.duplicateResume(resume._id);

    const written = vi.mocked(ResumeModel.create).mock.calls[0][0] as unknown as ReturnType<
      typeof dirtyResume
    >;
    expect(written.employment[0].description).toBe(CLEAN);
    expect(written.customSections[0].items[0].description).toBe(CLEAN);
    expect(written.coverLetter.body).toBe('<a href="https://evil.com">site</a>');
    expect(written.personalDetails).toEqual(resume.personalDetails);
    expect(securityLines()).toEqual([
      expect.objectContaining({ resumeId: resume._id, loader: "duplicateResume" }),
    ]);
  });
});
