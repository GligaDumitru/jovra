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
  createResumeFromOnboarding: vi.fn(),
  duplicateResume: vi.fn(),
  renameResume: vi.fn(),
  archiveResume: vi.fn(),
  restoreArchivedResume: vi.fn(),
  rotateShareLink: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  RateLimitedError: class RateLimitedError extends Error {},
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireUser: vi.fn() }));
vi.mock("next-intl/server", async () => {
  const { enTranslations } = await import("@/lib/test/translations");
  return { getTranslations: vi.fn(enTranslations), getLocale: vi.fn(async () => "en") };
});

import { getLocale, getTranslations } from "next-intl/server";
import { cookies } from "next/headers";

import {
  archiveResumeAction,
  clearAnonDraftCookie,
  createResumeAction,
  duplicateResumeAction,
  finishOnboardingAction,
  getRecentlyDeletedEntriesAction,
  listArchivedResumesAction,
  recordDeletedEntryAction,
  renameResumeAction,
  restoreArchivedResumeAction,
  restoreDeletedEntryAction,
  rotateShareLinkAction,
  saveAccentColorAction,
  saveCoverLetterAction,
  saveCustomSectionsAction,
  saveDocumentLanguageAction,
  saveEducationAction,
  saveEmploymentAction,
  saveLanguagesAction,
  saveLanguagesShowLevelAction,
  saveLayoutSettingsAction,
  saveLinksAction,
  savePersonalDetailsAction,
  saveResumeNameAction,
  saveSectionOrderAction,
  saveSkillsAction,
  saveSkillsShowLevelAction,
  saveTemplateAction,
  saveTextSettingsAction,
  setSharingAction,
} from "@/app/actions/resume";
import { requireUser } from "@/lib/auth/dal";
import { RateLimitedError } from "@/lib/rate-limit";
import {
  archiveResume,
  createResume,
  createResumeFromOnboarding,
  duplicateResume,
  getRecentlyDeletedEntries,
  recordDeletedEntry,
  renameResume,
  restoreArchivedResume,
  restoreDeletedEntry,
  rotateShareLink,
  saveResumeSection,
  setSharing,
} from "@/lib/resume/service";
import {
  defaultLayoutSettings,
  defaultPersonalDetails,
  defaultTextSettings,
  HTML_FIELD_MAX,
} from "@/lib/validations/resume";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("savePersonalDetailsAction", () => {
  it("rejects an invalid payload without touching the DB", async () => {
    const result = await savePersonalDetailsAction(
      {
        ...defaultPersonalDetails,
        email: "not-an-email",
      },
      undefined,
      0,
    );
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  // Spec 0005, AC-8: plain text, capped on the server only.
  it("refuses a summary over the cap and writes nothing", async () => {
    const result = await savePersonalDetailsAction(
      { ...defaultPersonalDetails, summary: "s".repeat(HTML_FIELD_MAX + 1) },
      "6740000000000000000000a1",
      0,
    );
    expect(result).toEqual({
      error: `This text is too long. Keep it under ${HTML_FIELD_MAX} characters.`,
    });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves a summary of exactly the cap", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);
    const result = await savePersonalDetailsAction(
      { ...defaultPersonalDetails, summary: "s".repeat(HTML_FIELD_MAX) },
      "6740000000000000000000a1",
      0,
    );
    expect(result).toEqual({ version: 1 });
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await savePersonalDetailsAction(
      defaultPersonalDetails,
      "6740000000000000000000a1",
      0,
    );
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });

  it("returns the new version on success", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    const result = await savePersonalDetailsAction(
      defaultPersonalDetails,
      "6740000000000000000000a1",
      0,
    );

    expect(result).toEqual({ version: 1 });
  });

  // Field-by-field rather than a whole-subdocument $set, so the photo
  // this action is not allowed to write survives the save.
  it("writes personalDetails field by field and never writes photo", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    await savePersonalDetailsAction(
      { ...defaultPersonalDetails, fullName: "Ada" },
      "6740000000000000000000a1",
      0,
    );

    const [update] = vi.mocked(saveResumeSection).mock.calls[0];
    expect(update).toHaveProperty("personalDetails.fullName", "Ada");
    expect(update).not.toHaveProperty("personalDetails");
    expect(Object.keys(update)).not.toContain("personalDetails.photo");
  });

  // The SSRF: a photo URL submitted here would be fetched server-side by
  // Puppeteer during PDF export and rendered into the download.
  it("discards an attacker-supplied photo instead of storing it", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    const result = await savePersonalDetailsAction(
      {
        ...defaultPersonalDetails,
        photo: {
          url: "http://169.254.169.254/latest/meta-data/",
          pathname: "../../other-users-blob.jpg",
        },
      },
      "6740000000000000000000a1",
      0,
    );

    // The save still succeeds — the field is dropped, not rejected, so a
    // legacy photo value can never freeze a user's autosave.
    expect(result).toEqual({ version: 1 });
    const [update] = vi.mocked(saveResumeSection).mock.calls[0];
    expect(JSON.stringify(update)).not.toContain("169.254.169.254");
    expect(JSON.stringify(update)).not.toContain("other-users-blob");
  });
});

// Personal-detail saves stopped replacing the whole personalDetails
// subdocument (they must not be able to write the photo), so the legacy
// website field is no longer wiped as a side effect of an unrelated save.
// resolveLinks reads that field whenever the links array is empty, so it
// has to be cleared at the point a real links array is stored instead.
describe("saveLinksAction and the legacy website migration", () => {
  it("clears personalDetails.website in the same update that writes the links", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    await saveLinksAction(
      [{ id: "1", label: "Portfolio", url: "https://ada.example", type: "portfolio" }],
      "6740000000000000000000a1",
      0,
    );

    const [update] = vi.mocked(saveResumeSection).mock.calls[0];
    expect(update).toHaveProperty("personalDetails.website", "");
    expect(update).toHaveProperty("links");
  });

  it("clears it on an empty links array too — that is the case it guards", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    await saveLinksAction([], "6740000000000000000000a1", 0);

    const [update] = vi.mocked(saveResumeSection).mock.calls[0];
    expect(update).toHaveProperty("personalDetails.website", "");
  });

  it("leaves the website alone when some other section is saved", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    await savePersonalDetailsAction(defaultPersonalDetails, "6740000000000000000000a1", 0);

    const [update] = vi.mocked(saveResumeSection).mock.calls[0];
    expect(update).not.toHaveProperty("personalDetails.website");
  });
});

describe("saveEmploymentAction", () => {
  it("sanitizes the description HTML before saving", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    await saveEmploymentAction(
      [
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
      ],
      undefined,
      0,
    );

    const arg = vi.mocked(saveResumeSection).mock.calls[0][0] as {
      employment: { description: string }[];
    };
    expect(arg.employment[0].description).toBe("<p>Did stuff.</p>");
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveEmploymentAction(
      [
        {
          id: "1",
          company: "Acme",
          title: "Eng",
          location: "",
          startDate: "2020-01",
          endDate: "",
          current: true,
          description: "",
        },
      ],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveEducationAction", () => {
  it("rejects an end date before the start date", async () => {
    const result = await saveEducationAction(
      [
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
      ],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "Check the form for errors." });
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveEducationAction(
      [
        {
          id: "1",
          school: "MIT",
          degree: "BSc",
          field: "",
          startDate: "2020-01",
          endDate: "",
          current: true,
          description: "",
        },
      ],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

// Spec 0003 AC-7: the service throws when an anon caller's first save would
// start a draft past the anon draft limit; every save action reports it
// with the existing message instead of failing.
describe("anon draft limit", () => {
  it("returns the rate limit message from a content save", async () => {
    vi.mocked(saveResumeSection).mockRejectedValue(new RateLimitedError("anon-draft"));

    const result = await saveEmploymentAction([], undefined, 0);

    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
  });

  it("returns the rate limit message from a single value save", async () => {
    vi.mocked(saveResumeSection).mockRejectedValue(new RateLimitedError("anon-draft"));

    expect(await saveTemplateAction("minimal")).toEqual({
      error: "Too many requests. Try again in a little while.",
    });
  });

  it("returns the rate limit message from the skills save, past its own catch", async () => {
    vi.mocked(saveResumeSection).mockRejectedValue(new RateLimitedError("anon-draft"));

    expect(await saveSkillsAction([{ id: "1", name: "Go", level: null }], undefined, 0)).toEqual({
      error: "Too many requests. Try again in a little while.",
    });
  });
});

describe("saveSkillsAction", () => {
  it("returns a friendly error when the DB validator rejects a duplicate skill", async () => {
    const validationError = new mongoose.Error.ValidationError();
    vi.mocked(saveResumeSection).mockRejectedValue(validationError);

    const result = await saveSkillsAction([{ id: "1", name: "Go", level: null }], undefined, 0);

    expect(result).toEqual({ error: "You already have a skill with that name." });
  });

  it("re-throws an unrelated error rather than swallowing it", async () => {
    vi.mocked(saveResumeSection).mockRejectedValue(new Error("db down"));

    await expect(
      saveSkillsAction([{ id: "1", name: "Go", level: null }], undefined, 0),
    ).rejects.toThrow("db down");
  });

  it("saves successfully when there's no duplicate", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    const result = await saveSkillsAction([{ id: "1", name: "Go", level: null }], undefined, 0);
    expect(result).toEqual({ version: 1 });
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveSkillsAction([{ id: "1", name: "Go", level: null }], undefined, 0);
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveCustomSectionsAction", () => {
  it("sanitizes every item's description", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    await saveCustomSectionsAction(
      [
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
      ],
      undefined,
      0,
    );

    const arg = vi.mocked(saveResumeSection).mock.calls[0][0] as {
      customSections: { items: { description: string }[] }[];
    };
    expect(arg.customSections[0].items[0].description).toBe("<p>Won it.</p>");
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveCustomSectionsAction(
      [{ id: "s1", title: "Awards", items: [] }],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveCoverLetterAction", () => {
  it("sanitizes the body HTML before saving", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);

    await saveCoverLetterAction(
      {
        templateId: "formal",
        body: "<script>alert(1)</script><p>Dear hiring manager,</p>",
      },
      undefined,
      0,
    );

    const arg = vi.mocked(saveResumeSection).mock.calls[0][0] as {
      coverLetter: { body: string };
    };
    expect(arg.coverLetter.body).toBe("<p>Dear hiring manager,</p>");
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveCoverLetterAction({ templateId: "formal", body: "" }, undefined, 0);
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveResumeNameAction", () => {
  it("rejects an empty name with the schema's own message", async () => {
    const result = await saveResumeNameAction("");
    expect(result?.error).toBe("Give it a name");
  });

  it("names the length cap in catalog text, not the schema's key", async () => {
    const result = await saveResumeNameAction("x".repeat(121));
    expect(result?.error).toBe("Keep it under 120 characters");
  });
});

describe("setSharingAction", () => {
  it("returns a friendly error and disabled state when the service throws", async () => {
    vi.mocked(setSharing).mockRejectedValue(new Error("no resume"));
    const result = await setSharingAction(true, "6740000000000000000000a1");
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
      shareExpiresAt: new Date("2030-01-01T00:00:00.000Z").toISOString(),
    });
    const result = await setSharingAction(true, "6740000000000000000000a1");
    expect(result).toEqual({
      shareId: "abc",
      sharingEnabled: true,
      shareExpiresAt: "2030-01-01T00:00:00.000Z",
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
    await recordDeletedEntryAction(
      "skills",
      { id: "1", name: "Go", level: null },
      undefined,
      "6740000000000000000000a1",
    );
    const { recordDeletedEntry } = await import("@/lib/resume/service");
    expect(recordDeletedEntry).toHaveBeenCalledWith({
      section: "skills",
      data: { id: "1", name: "Go", level: null },
      customSectionId: undefined,
      resumeId: "6740000000000000000000a1",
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

    const result = await getRecentlyDeletedEntriesAction("6740000000000000000000a1");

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
    const result = await restoreDeletedEntryAction("6740000000000000000000b1");
    expect(result).toEqual({ error: "That item can no longer be restored." });
  });

  it("returns undefined on success (no error to surface)", async () => {
    vi.mocked(restoreDeletedEntry).mockResolvedValue({ section: "skills" } as never);
    const result = await restoreDeletedEntryAction("6740000000000000000000b1");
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

  it("listArchivedResumesAction fills in defaults when templateId/updatedAt are missing", async () => {
    const { listArchivedResumes } = await import("@/lib/resume/service");
    vi.mocked(listArchivedResumes).mockResolvedValue([
      { _id: "1", name: "Old Resume", lastExportedAt: null },
    ] as never);

    const result = await listArchivedResumesAction();
    expect(result[0].templateId).toBe("minimal");
    expect(result[0].updatedAt).toBeInstanceOf(Date);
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

  it("finishOnboardingAction rejects an invalid payload without touching the DB", async () => {
    const result = await finishOnboardingAction({
      templateId: "not-a-real-template" as never,
      fullName: "Ada",
      email: "a@b.com",
    });
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(createResumeFromOnboarding).not.toHaveBeenCalled();
  });

  it("finishOnboardingAction creates the resume and revalidates on success", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(createResumeFromOnboarding).mockResolvedValue("new-id");

    const result = await finishOnboardingAction({
      templateId: "minimal",
      fullName: "Ada Lovelace",
      email: "ada@example.com",
    });

    expect(result).toEqual({ id: "new-id" });
    expect(createResumeFromOnboarding).toHaveBeenCalledWith(
      { templateId: "minimal", fullName: "Ada Lovelace", email: "ada@example.com" },
      "en",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("finishOnboardingAction returns a friendly error on failure", async () => {
    vi.mocked(createResumeFromOnboarding).mockRejectedValue(new Error("db down"));
    const result = await finishOnboardingAction({
      templateId: "minimal",
      fullName: "Ada",
      email: "",
    });
    expect(result).toEqual({ error: "Couldn't create your resume." });
  });

  it("duplicateResumeAction returns a friendly error on failure", async () => {
    vi.mocked(duplicateResume).mockRejectedValue(new Error("not found"));
    expect(await duplicateResumeAction("6740000000000000000000a1")).toEqual({
      error: "Couldn't duplicate that resume.",
    });
  });

  it("renameResumeAction rejects an invalid name before calling the service", async () => {
    const result = await renameResumeAction("6740000000000000000000a1", "");
    expect(result?.error).toBe("Give it a name");
    expect(renameResume).not.toHaveBeenCalled();
  });

  it("renameResumeAction returns a friendly error when the service throws", async () => {
    vi.mocked(renameResume).mockRejectedValue(new Error("not found"));
    const result = await renameResumeAction("6740000000000000000000a1", "New name");
    expect(result).toEqual({ error: "Couldn't rename that resume." });
  });

  it("archiveResumeAction returns a friendly error on failure", async () => {
    vi.mocked(archiveResume).mockRejectedValue(new Error("not found"));
    expect(await archiveResumeAction("6740000000000000000000a1")).toEqual({
      error: "Couldn't delete that resume.",
    });
  });

  it("restoreArchivedResumeAction returns a friendly error on failure", async () => {
    vi.mocked(restoreArchivedResume).mockRejectedValue(new Error("not found"));
    expect(await restoreArchivedResumeAction("6740000000000000000000a1")).toEqual({
      error: "Couldn't restore that resume.",
    });
  });

  it("duplicateResumeAction revalidates the dashboard and returns the new id on success", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(duplicateResume).mockResolvedValue("copy-id");
    expect(await duplicateResumeAction("6740000000000000000000a1")).toEqual({ id: "copy-id" });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("renameResumeAction revalidates the dashboard on success (no error to surface)", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(renameResume).mockResolvedValue(undefined as never);
    const result = await renameResumeAction("6740000000000000000000a1", "New name");
    expect(result).toBeUndefined();
    expect(renameResume).toHaveBeenCalledWith("6740000000000000000000a1", "New name");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("archiveResumeAction revalidates the dashboard on success", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(archiveResume).mockResolvedValue(undefined as never);
    expect(await archiveResumeAction("6740000000000000000000a1")).toBeUndefined();
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("restoreArchivedResumeAction revalidates the dashboard on success", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(restoreArchivedResume).mockResolvedValue(undefined as never);
    expect(await restoreArchivedResumeAction("6740000000000000000000a1")).toBeUndefined();
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });
});

describe("saveLinksAction", () => {
  it("rejects an invalid payload without touching the DB", async () => {
    const result = await saveLinksAction(
      [{ id: "1", label: "x".repeat(61), url: "", type: "other" }],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves the parsed links on success", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);
    const result = await saveLinksAction(
      [{ id: "1", label: "Site", url: "example.com", type: "other" }],
      undefined,
      0,
    );
    expect(result).toEqual({ version: 1 });
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveLinksAction(
      [{ id: "1", label: "Site", url: "example.com", type: "other" }],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveLanguagesAction", () => {
  it("rejects an invalid payload without touching the DB", async () => {
    const result = await saveLanguagesAction(
      [{ id: "1", name: "", level: 99 as never }],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves successfully", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);
    const result = await saveLanguagesAction(
      [{ id: "1", name: "English", level: 3 }],
      undefined,
      0,
    );
    expect(result).toEqual({ version: 1 });
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveLanguagesAction(
      [{ id: "1", name: "English", level: 3 }],
      undefined,
      0,
    );
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveSectionOrderAction", () => {
  it("rejects a non-array-of-strings payload without touching the DB", async () => {
    const result = await saveSectionOrderAction([123] as never);
    expect(result).toEqual({ error: "Check the section order." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves successfully", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    const result = await saveSectionOrderAction(["employment", "education"]);
    expect(result).toEqual({});
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveSectionOrderAction(["employment"]);
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveAccentColorAction", () => {
  it("rejects an invalid hex color", async () => {
    const result = await saveAccentColorAction("not-a-color");
    expect(result).toEqual({ error: "Use a hex color like #2563eb." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves a valid hex color", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    const result = await saveAccentColorAction("#2563eb");
    expect(result).toEqual({});
  });

  it("accepts null (clearing the accent color)", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    const result = await saveAccentColorAction(null);
    expect(result).toEqual({});
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveAccentColorAction("#2563eb");
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveSkillsShowLevelAction", () => {
  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    expect(await saveSkillsShowLevelAction(true)).toEqual({
      error: "That resume could no longer be found.",
    });
  });

  it("saves the flag", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    expect(await saveSkillsShowLevelAction(false)).toEqual({});
    expect(saveResumeSection).toHaveBeenCalledWith({ skillsShowLevel: false }, undefined, "en");
  });
});

describe("saveLanguagesShowLevelAction", () => {
  it("saves the flag", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    expect(await saveLanguagesShowLevelAction(true)).toEqual({});
    expect(saveResumeSection).toHaveBeenCalledWith({ languagesShowLevel: true }, undefined, "en");
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    expect(await saveLanguagesShowLevelAction(true)).toEqual({
      error: "That resume could no longer be found.",
    });
  });
});

describe("saveTextSettingsAction", () => {
  it("rejects an invalid payload without touching the DB", async () => {
    const result = await saveTextSettingsAction({
      ...defaultTextSettings,
      lineHeight: 999 as never,
    });
    expect(result).toEqual({ error: "Check the text settings." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves successfully", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    const result = await saveTextSettingsAction(defaultTextSettings);
    expect(result).toEqual({});
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveTextSettingsAction(defaultTextSettings);
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveLayoutSettingsAction", () => {
  it("rejects an invalid payload without touching the DB", async () => {
    const result = await saveLayoutSettingsAction({
      ...defaultLayoutSettings,
      marginTopBottom: -100 as never,
    });
    expect(result).toEqual({ error: "Check the layout settings." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves successfully", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    const result = await saveLayoutSettingsAction(defaultLayoutSettings);
    expect(result).toEqual({});
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveLayoutSettingsAction(defaultLayoutSettings);
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

describe("saveTemplateAction", () => {
  it("rejects an invalid template id", async () => {
    const result = await saveTemplateAction("not-a-real-template" as never);
    expect(result).toEqual({ error: "Invalid template." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("saves a valid template id", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    const result = await saveTemplateAction("modern");
    expect(result).toEqual({});
  });

  it("reports 'resume not found' when the service returns null", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue(null);
    const result = await saveTemplateAction("modern");
    expect(result).toEqual({ error: "That resume could no longer be found." });
  });
});

// Server actions are public endpoints: TypeScript types on their arguments
// are not checked at runtime. An operator object sent as an id would reach
// a Mongoose filter as a query, so every argument is parsed first, and a
// bad one gets the action's normal error result with no service call.
describe("hostile arguments", () => {
  const operator = { $ne: null } as never;
  const resumeId = "6740000000000000000000a1";

  it("refuses an operator object as the resumeId of a save", async () => {
    expect(await saveTemplateAction("modern", operator)).toEqual({
      error: "That resume could no longer be found.",
    });
    expect(await saveLinksAction([], operator, 0)).toEqual({
      error: "That resume could no longer be found.",
    });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("refuses a malformed resumeId string", async () => {
    expect(await saveResumeNameAction("Name", "not-an-id")).toEqual({
      error: "That resume could no longer be found.",
    });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  // Spec 0014, AC-1. A tab opened before the counters shipped sends a date.
  it.each([
    ["no version", undefined],
    ["a date", "2026-12-15T10:00:00.000Z"],
    ["a negative number", -1],
    ["a fraction", 1.5],
    ["an operator object", { $gt: 0 }],
  ])("refuses %s as the expected version, never reading it as 0", async (_name, version) => {
    expect(await saveLinksAction([], resumeId, version as never)).toEqual({
      error: "This tab is out of date. Copy any text you need, then reload the page.",
    });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  // Spec 0011, AC-4: a bad flag is invalid input, not a missing resume.
  it("refuses a non boolean show level flag", async () => {
    expect(await saveSkillsShowLevelAction("false" as never, resumeId)).toEqual({
      error: "Check the form for errors.",
    });
    expect(await saveLanguagesShowLevelAction({ $ne: false } as never, resumeId)).toEqual({
      error: "Check the form for errors.",
    });
    expect(await saveSkillsShowLevelAction("yes" as never, resumeId)).toEqual({
      error: "Check the form for errors.",
    });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("refuses a non boolean sharing flag and a hostile id for sharing and rotation", async () => {
    expect(await setSharingAction("true" as never, resumeId)).toMatchObject({
      error: "Couldn't update sharing.",
    });
    expect(await setSharingAction(true, operator)).toMatchObject({
      error: "Couldn't update sharing.",
    });
    expect(await rotateShareLinkAction(operator)).toMatchObject({
      error: "Couldn't create a new link.",
    });
    expect(setSharing).not.toHaveBeenCalled();
    expect(rotateShareLink).not.toHaveBeenCalled();
  });

  it("records no tombstone for an unknown section, a hostile custom section id or resumeId", async () => {
    const skill = { id: "s1", name: "Go", level: 3 };
    await recordDeletedEntryAction("__proto__" as never, skill);
    await recordDeletedEntryAction("skills", skill, operator);
    await recordDeletedEntryAction("skills", skill, "x".repeat(65));
    await recordDeletedEntryAction("skills", skill, undefined, operator);
    expect(recordDeletedEntry).not.toHaveBeenCalled();
  });

  it("lists nothing for a hostile resumeId", async () => {
    expect(await getRecentlyDeletedEntriesAction(operator)).toEqual([]);
    expect(getRecentlyDeletedEntries).not.toHaveBeenCalled();
  });

  it("refuses to restore with an operator object as the tombstone id", async () => {
    expect(await restoreDeletedEntryAction(operator, resumeId)).toEqual({
      error: "That item can no longer be restored.",
    });
    expect(restoreDeletedEntry).not.toHaveBeenCalled();
  });

  it("refuses a hostile id on every dashboard action", async () => {
    expect(await duplicateResumeAction(operator)).toEqual({
      error: "Couldn't duplicate that resume.",
    });
    expect(await renameResumeAction(operator, "Name")).toEqual({
      error: "Couldn't rename that resume.",
    });
    expect(await archiveResumeAction("zzz")).toEqual({ error: "Couldn't delete that resume." });
    expect(await restoreArchivedResumeAction(operator)).toEqual({
      error: "Couldn't restore that resume.",
    });
    expect(duplicateResume).not.toHaveBeenCalled();
    expect(renameResume).not.toHaveBeenCalled();
    expect(archiveResume).not.toHaveBeenCalled();
    expect(restoreArchivedResume).not.toHaveBeenCalled();
  });
});

// Spec 0003 AC-10: a save over a section cap writes nothing and says what
// the limit is, instead of the generic form error.
describe("section caps on save", () => {
  const RESUME_ID = "64b000000000000000000001";
  const over = <T>(count: number, make: (i: number) => T) =>
    Array.from({ length: count + 1 }, (_, i) => make(i));

  it.each([
    [
      "employment",
      () =>
        saveEmploymentAction(
          over(50, (i) => ({
            id: `e${i}`,
            company: "",
            title: "",
            location: "",
            startDate: "",
            endDate: "",
            current: false,
            description: "",
          })),
          RESUME_ID,
          0,
        ),
      50,
    ],
    [
      "skills",
      () =>
        saveSkillsAction(
          over(100, (i) => ({ id: `s${i}`, name: `S${i}` })),
          RESUME_ID,
          0,
        ),
      100,
    ],
    [
      "links",
      () =>
        saveLinksAction(
          over(20, (i) => ({ id: `l${i}`, label: "", url: "", type: "other" as const })),
          RESUME_ID,
          0,
        ),
      20,
    ],
    [
      "section order",
      () =>
        saveSectionOrderAction(
          over(30, (i) => `custom:${i}`),
          RESUME_ID,
        ),
      30,
    ],
    [
      "custom section items",
      () =>
        saveCustomSectionsAction(
          [
            {
              id: "c1",
              title: "",
              items: over(50, (i) => ({
                id: `i${i}`,
                heading: "",
                subheading: "",
                dateRange: "",
                description: "",
              })),
            },
          ],
          RESUME_ID,
          0,
        ),
      50,
    ],
  ])("%s over its cap names the limit and writes nothing", async (_name, save, max) => {
    const result = await save();
    expect(result).toEqual({ error: `This section can hold up to ${max} entries.` });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it("keeps the generic message for an invalid entry under the cap", async () => {
    const result = await saveSkillsAction([{ id: "", name: "x" }], RESUME_ID, 0);
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });
});

// Spec 0004 AC-4: a stored HTML field over HTML_FIELD_MAX is refused on the
// server, after the parse, and nothing is written.
describe("HTML field cap on save", () => {
  const RESUME_ID = "64b000000000000000000001";
  const TOO_LONG = "a".repeat(HTML_FIELD_MAX + 1);
  const AT_CAP = "a".repeat(HTML_FIELD_MAX);
  const REFUSAL = { error: `This text is too long. Keep it under ${HTML_FIELD_MAX} characters.` };

  const employment = (description: string) => ({
    id: "e1",
    company: "Acme",
    title: "",
    location: "",
    startDate: "",
    endDate: "",
    current: false,
    description,
  });
  const education = (description: string) => ({
    id: "d1",
    school: "Uni",
    degree: "",
    field: "",
    startDate: "",
    endDate: "",
    current: false,
    description,
  });
  const customItem = (description: string) => ({
    id: "i1",
    heading: "",
    subheading: "",
    dateRange: "",
    description,
  });

  const saves = [
    [
      "employment",
      (text: string) =>
        saveEmploymentAction([employment("<p>ok</p>"), employment(text)], RESUME_ID, 0),
    ],
    ["education", (text: string) => saveEducationAction([education(text)], RESUME_ID, 0)],
    [
      "custom section",
      (text: string) =>
        saveCustomSectionsAction(
          [{ id: "c1", title: "", items: [customItem("x"), customItem(text)] }],
          RESUME_ID,
          0,
        ),
    ],
    [
      "cover letter",
      (text: string) => saveCoverLetterAction({ templateId: "formal", body: text }, RESUME_ID, 0),
    ],
  ] as const;

  it.each(saves)("%s over the cap is refused and writes nothing", async (_name, save) => {
    expect(await save(TOO_LONG)).toEqual(REFUSAL);
    expect(saveResumeSection).not.toHaveBeenCalled();
  });

  it.each(saves)("%s at exactly the cap saves", async (_name, save) => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);
    expect(await save(AT_CAP)).not.toHaveProperty("error");
    expect(saveResumeSection).toHaveBeenCalledTimes(1);
  });

  it("measures after the schema trims, so surrounding spaces do not count", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved", version: 1 } as never);
    expect(
      await saveEmploymentAction([employment(`  ${AT_CAP}  `)], RESUME_ID, 0),
    ).not.toHaveProperty("error");
  });

  it("keeps sectionCapError for a list over its cap, even with a long field in it", async () => {
    const entries = Array.from({ length: 51 }, () => employment(TOO_LONG));
    expect(await saveEmploymentAction(entries, RESUME_ID, 0)).toEqual({
      error: "This section can hold up to 50 entries.",
    });
  });

  it("silently records no tombstone for an entry over the cap", async () => {
    await recordDeletedEntryAction("employment", employment(TOO_LONG), undefined, RESUME_ID);
    await recordDeletedEntryAction("custom", customItem(TOO_LONG), "c1", RESUME_ID);
    expect(recordDeletedEntry).not.toHaveBeenCalled();
  });
});

// Spec 0009 AC-4: called once by the builder after a load claimed the anon
// draft for a signed in user.
describe("clearAnonDraftCookie", () => {
  it("deletes the anon draft cookie for a signed in user", async () => {
    const jar = { delete: vi.fn() };
    vi.mocked(requireUser).mockResolvedValue({ id: "u1" } as never);
    vi.mocked(cookies).mockResolvedValue(jar as never);

    await clearAnonDraftCookie();

    expect(jar.delete).toHaveBeenCalledExactlyOnceWith("jovra_anon_draft");
  });

  it("keeps the cookie of a signed out visitor, whose draft still needs it", async () => {
    vi.mocked(requireUser).mockResolvedValue(null);

    await clearAnonDraftCookie();

    expect(cookies).not.toHaveBeenCalled();
  });
});

// Spec 0011, AC-9: a refused save answers in the caller's language.
describe("translated errors", () => {
  it("answers in the caller's language", async () => {
    const fr = (await import("../../../messages/fr.json")).default as unknown as Record<
      string,
      Record<string, string>
    >;
    vi.mocked(getTranslations).mockImplementation(
      (async (namespace: string) => (key: string) => fr[namespace][key]) as never,
    );

    expect(await saveSkillsShowLevelAction("yes" as never)).toEqual({
      error: fr.Builder.formInvalid,
    });
    expect(await saveTemplateAction("minimal", "not-an-id")).toEqual({
      error: fr.Builder.resumeNotFound,
    });
    expect(fr.Builder.formInvalid).not.toBe("Check the form for errors.");
  });
});

// Spec 0014, AC-1: every checked save names its section and version, and a
// refusal carries what is stored plus an error for a caller that ignores it.
describe("checked section saves", () => {
  const ID = "6740000000000000000000a1";
  const saves: [string, (version: number) => Promise<unknown>][] = [
    ["personalDetails", (v) => savePersonalDetailsAction(defaultPersonalDetails, ID, v)],
    ["links", (v) => saveLinksAction([], ID, v)],
    ["employment", (v) => saveEmploymentAction([], ID, v)],
    ["education", (v) => saveEducationAction([], ID, v)],
    ["skills", (v) => saveSkillsAction([], ID, v)],
    ["languages", (v) => saveLanguagesAction([], ID, v)],
    ["customSections", (v) => saveCustomSectionsAction([], ID, v)],
    ["coverLetter", (v) => saveCoverLetterAction({ templateId: "formal", body: "" }, ID, v)],
  ];

  it.each(saves)("%s sends its version and returns the stored content", async (section, save) => {
    vi.mocked(saveResumeSection).mockResolvedValue({
      status: "conflict",
      version: 8,
      value: ["stored"],
    } as never);

    expect(await save(3)).toEqual({
      error: "This section changed in another tab or device, so it was not saved.",
      conflict: { version: 8, value: ["stored"] },
    });
    expect(saveResumeSection).toHaveBeenCalledExactlyOnceWith(expect.anything(), ID, "en", {
      section,
      expectedVersion: 3,
    });
  });

  // Spec 0014, AC-1. A tab opened before the deploy sends a date here. None
  // of these may count as version 0, which would match a fresh resume.
  it.each(saves)("%s writes nothing without a usable version", async (_section, save) => {
    for (const version of [undefined, null, "2026-12-28T10:00:00.000Z", "1", -1, 1.5, NaN]) {
      expect(await save(version as number), String(version)).toEqual({
        error: "This tab is out of date. Copy any text you need, then reload the page.",
      });
    }
    expect(saveResumeSection).not.toHaveBeenCalled();
  });
});

// covers: spec 0013 AC-5, AC-6
describe("saveDocumentLanguageAction", () => {
  it("saves only documentLanguage, as a setting with no version check", async () => {
    vi.mocked(saveResumeSection).mockResolvedValue({ status: "saved" } as never);
    const result = await saveDocumentLanguageAction("ro", "6740000000000000000000a1");
    expect(result).toEqual({});
    expect(saveResumeSection).toHaveBeenCalledWith(
      { documentLanguage: "ro" },
      "6740000000000000000000a1",
      "en",
    );
  });

  it("refuses a language outside the four with catalog text and writes nothing", async () => {
    const result = await saveDocumentLanguageAction("de" as never, "6740000000000000000000a1");
    expect(result).toEqual({ error: "Pick one of the listed languages." });
    expect(saveResumeSection).not.toHaveBeenCalled();
  });
});

describe("createResumeAction language", () => {
  it("creates the resume in the UI locale", async () => {
    vi.mocked(getLocale).mockResolvedValueOnce("fr");
    vi.mocked(createResume).mockResolvedValue("new-id");
    await createResumeAction();
    expect(createResume).toHaveBeenCalledWith("fr");
  });
});
