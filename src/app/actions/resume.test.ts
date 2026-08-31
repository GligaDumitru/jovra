import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/resume/service", () => ({
  saveResumeSection: vi.fn(),
  setSharing: vi.fn(),
  recordDeletedEntry: vi.fn(),
  getRecentlyDeletedEntries: vi.fn(),
  restoreDeletedEntry: vi.fn(),
  listArchivedResumes: vi.fn(),
  createResume: vi.fn(),
  duplicateResume: vi.fn(),
  renameResume: vi.fn(),
  archiveResume: vi.fn(),
  restoreArchivedResume: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  archiveResumeAction,
  createResumeAction,
  duplicateResumeAction,
  getRecentlyDeletedEntriesAction,
  listArchivedResumesAction,
  recordDeletedEntryAction,
  renameResumeAction,
  restoreArchivedResumeAction,
  restoreDeletedEntryAction,
  saveCoverLetterAction,
  saveCustomSectionsAction,
  saveEducationAction,
  saveEmploymentAction,
  savePersonalDetailsAction,
  saveResumeNameAction,
  saveSkillsAction,
  setSharingAction,
} from "@/app/actions/resume";
import {
  archiveResume,
  createResume,
  duplicateResume,
  getRecentlyDeletedEntries,
  renameResume,
  restoreArchivedResume,
  restoreDeletedEntry,
  saveResumeSection,
  setSharing,
} from "@/lib/resume/service";
import { defaultPersonalDetails } from "@/lib/validations/resume";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("savePersonalDetailsAction", () => {
  it("rejects an invalid payload without touching the DB", async () => {
    const result = await savePersonalDetailsAction({
      ...defaultPersonalDetails,
      email: "not-an-email",
    });
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await savePersonalDetailsAction(defaultPersonalDetails, "r1");
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });

  it("returns the updatedAt/conflict on success", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({
      updatedAt: new Date("2024-01-01T00:00:00.000Z"),
      conflict: false,
    } as never);

    const result = await savePersonalDetailsAction(defaultPersonalDetails, "r1");

    expect(result).toEqual({ updatedAt: "2024-01-01T00:00:00.000Z", conflict: false });
  });
});

describe("saveEmploymentAction", () => {
  it("sanitizes the description HTML before saving", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({
      updatedAt: new Date(),
      conflict: false,
    } as never);

    await saveEmploymentAction([
      {
        id: "1",
        company: "Acme",
        title: "Eng",
        location: "",
        startDate: "2020-01",
        endDate: "",
        current: true,
        description: "<script>alert(1)</script><p>Did stuff.</p>",
      },
    ]);

    const arg = vi.mocked(saveResumeSection).mock.calls[0][0] as {
      employment: { description: string }[];
    };
    expect(arg.employment[0].description).toBe("<p>Did stuff.</p>");
  });
});

describe("saveEducationAction", () => {
  it("rejects an end date before the start date", async () => {
    const result = await saveEducationAction([
      {
        id: "1",
        school: "MIT",
        degree: "BSc",
        field: "",
        startDate: "2023-06",
        endDate: "2023-01",
        current: false,
        description: "",
      },
    ]);
    expect(result).toEqual({ error: "Check the form for errors." });
  });
});

describe("saveSkillsAction", () => {
  it("returns a friendly error when the DB validator rejects a duplicate skill", async () => {
    const validationError = new mongoose.Error.ValidationError();
    vi.mocked(saveResumeSection).mockRejectedValue(validationError);

    const result = await saveSkillsAction([{ id: "1", name: "Go", level: null }]);

    expect(result).toEqual({ error: "You already have a skill with that name." });
  });

  it("re-throws an unrelated error rather than swallowing it", async () => {
    vi.mocked(saveResumeSection).mockRejectedValue(new Error("db down"));

    await expect(saveSkillsAction([{ id: "1", name: "Go", level: null }])).rejects.toThrow(
      "db down",
    );
  });

  it("saves successfully when there's no duplicate", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({
      updatedAt: new Date("2024-01-01T00:00:00.000Z"),
      conflict: false,
    } as never);

    const result = await saveSkillsAction([{ id: "1", name: "Go", level: null }]);
    expect(result).toEqual({ updatedAt: "2024-01-01T00:00:00.000Z", conflict: false });
  });
});

describe("saveCustomSectionsAction", () => {
  it("sanitizes every item's description", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({
      updatedAt: new Date(),
      conflict: false,
    } as never);

    await saveCustomSectionsAction([
      {
        id: "s1",
        title: "Awards",
        items: [
          {
            id: "i1",
            heading: "Best in Show",
            subheading: "",
            dateRange: "",
            description: "<img src=x onerror=alert(1)><p>Won it.</p>",
          },
        ],
      },
    ]);

    const arg = vi.mocked(saveResumeSection).mock.calls[0][0] as {
      customSections: { items: { description: string }[] }[];
    };
    expect(arg.customSections[0].items[0].description).toBe("<p>Won it.</p>");
  });
});

describe("saveCoverLetterAction", () => {
  it("sanitizes the body HTML before saving", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({
      updatedAt: new Date(),
      conflict: false,
    } as never);

    await saveCoverLetterAction({
      templateId: "formal",
      body: "<script>alert(1)</script><p>Dear hiring manager,</p>",
    });

    const arg = vi.mocked(saveResumeSection).mock.calls[0][0] as {
      coverLetter: { body: string };
    };
    expect(arg.coverLetter.body).toBe("<p>Dear hiring manager,</p>");
  });
});

describe("saveResumeNameAction", () => {
  it("rejects an empty name with the schema's own message", async () => {
    const result = await saveResumeNameAction("");
    expect(result?.error).toBe("Give it a name");
  });
});

describe("setSharingAction", () => {
  it("returns a friendly error and disabled state when the service throws", async () => {
    vi.mocked(setSharing).mockRejectedValue(new Error("no resume"));
    const result = await setSharingAction(true, "r1");
    expect(result).toEqual({
      shareId: null,
      sharingEnabled: false,
      error: "Couldn't update sharing.",
    });
  });

  it("passes through the service's result on success", async () => {
    vi.mocked(setSharing).mockResolvedValue({
      shareId: "abc",
      sharingEnabled: true,
      updatedAt: "2024-01-01T00:00:00.000Z",
    });
    const result = await setSharingAction(true, "r1");
    expect(result).toEqual({
      shareId: "abc",
      sharingEnabled: true,
      updatedAt: "2024-01-01T00:00:00.000Z",
    });
  });
});

describe("recordDeletedEntryAction", () => {
  it("silently does nothing when the data doesn't match the section's schema", async () => {
    await recordDeletedEntryAction("employment", { not: "a valid employment entry" });
    expect(
      vi.mocked(await import("@/lib/resume/service")).recordDeletedEntry,
    ).not.toHaveBeenCalled();
  });

  it("records a valid entry using the right schema for its section", async () => {
    await recordDeletedEntryAction("skills", { id: "1", name: "Go", level: null }, undefined, "r1");
    const { recordDeletedEntry } = await import("@/lib/resume/service");
    expect(recordDeletedEntry).toHaveBeenCalledWith({
      section: "skills",
      data: { id: "1", name: "Go", level: null },
      customSectionId: undefined,
      resumeId: "r1",
    });
  });
});

describe("getRecentlyDeletedEntriesAction", () => {
  it("normalizes Mongo ObjectId-shaped entries to plain JSON-safe objects", async () => {
    vi.mocked(getRecentlyDeletedEntries).mockResolvedValue([
      {
        _id: "mongo-id-1",
        section: "skills",
        customSectionId: null,
        data: { name: "Go" },
        deletedAt: new Date("2024-01-01T00:00:00.000Z"),
      },
    ] as never);

    const result = await getRecentlyDeletedEntriesAction("r1");

    expect(result).toEqual([
      {
        id: "mongo-id-1",
        section: "skills",
        customSectionId: null,
        data: { name: "Go" },
        deletedAt: new Date("2024-01-01T00:00:00.000Z"),
      },
    ]);
  });
});

describe("restoreDeletedEntryAction", () => {
  it("returns an error when nothing was restored (expired/already restored)", async () => {
    vi.mocked(restoreDeletedEntry).mockResolvedValue(null);
    const result = await restoreDeletedEntryAction("t1");
    expect(result).toEqual({ error: "That item can no longer be restored." });
  });

  it("returns undefined on success (no error to surface)", async () => {
    vi.mocked(restoreDeletedEntry).mockResolvedValue({ section: "skills" } as never);
    const result = await restoreDeletedEntryAction("t1");
    expect(result).toBeUndefined();
  });
});

describe("dashboard actions", () => {
  it("listArchivedResumesAction maps to plain summaries with a fallback name", async () => {
    const { listArchivedResumes } = await import("@/lib/resume/service");
    vi.mocked(listArchivedResumes).mockResolvedValue([
      { _id: "1", name: "", templateId: "modern", updatedAt: new Date(), lastExportedAt: null },
    ] as never);

    const result = await listArchivedResumesAction();
    expect(result[0].name).toBe("Resume");
  });

  it("createResumeAction returns a friendly error and doesn't revalidate on failure", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(createResume).mockRejectedValue(new Error("db down"));

    const result = await createResumeAction();

    expect(result).toEqual({ error: "Couldn't create a new resume." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("createResumeAction revalidates the dashboard on success", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(createResume).mockResolvedValue("new-id");

    const result = await createResumeAction();

    expect(result).toEqual({ id: "new-id" });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("duplicateResumeAction returns a friendly error on failure", async () => {
    vi.mocked(duplicateResume).mockRejectedValue(new Error("not found"));
    expect(await duplicateResumeAction("r1")).toEqual({ error: "Couldn't duplicate that resume." });
  });

  it("renameResumeAction rejects an invalid name before calling the service", async () => {
    const result = await renameResumeAction("r1", "");
    expect(result?.error).toBe("Give it a name");
    expect(renameResume).not.toHaveBeenCalled();
  });

  it("renameResumeAction returns a friendly error when the service throws", async () => {
    vi.mocked(renameResume).mockRejectedValue(new Error("not found"));
    const result = await renameResumeAction("r1", "New name");
    expect(result).toEqual({ error: "Couldn't rename that resume." });
  });

  it("archiveResumeAction returns a friendly error on failure", async () => {
    vi.mocked(archiveResume).mockRejectedValue(new Error("not found"));
    expect(await archiveResumeAction("r1")).toEqual({ error: "Couldn't delete that resume." });
  });

  it("restoreArchivedResumeAction returns a friendly error on failure", async () => {
    vi.mocked(restoreArchivedResume).mockRejectedValue(new Error("not found"));
    expect(await restoreArchivedResumeAction("r1")).toEqual({
      error: "Couldn't restore that resume.",
    });
  });
});
