import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async (namespace: string) => {
    const t = (key: string) => `${namespace}.${key}`;
    t.raw = (key: string) => `${namespace}.${key}`;
    return t;
  }),
  getLocale: vi.fn(async () => "en"),
}));

import { getBuilderLabels } from "@/lib/resume/builder-labels";

describe("getBuilderLabels", () => {
  it("resolves every label from either the Builder or ShareDialog namespace", async () => {
    const labels = await getBuilderLabels();

    expect(labels.myResumes).toBe("Builder.myResumes");
    expect(labels.exportPdf).toBe("Builder.exportPdf");
    expect(labels.share).toBe("ShareDialog.share");
    expect(labels.shareTitle).toBe("ShareDialog.title");
    expect(labels.upload.sizeHint).toBe("Uploads.sizeHint");
    // Raw, for fieldError to fill `{max}` on the client (spec 0012, AC-7).
    expect(labels.validation.textMax).toBe("Validation.textMax");
    expect(labels.validation.invalidInput).toBe("Validation.invalidInput");
    // Raw, for useExportDownload to format on the client (spec 0006, AC-9).
    expect(labels.exportMessages).toEqual({
      locale: "en",
      messages: expect.objectContaining({ tooMany: "Export.tooMany" }),
    });
  });

  it("leaves no field unresolved", async () => {
    const { upload, validation, exportMessages, uiText, ...labels } = await getBuilderLabels();
    for (const value of [
      ...Object.values(labels),
      ...Object.values(upload),
      ...Object.values(validation),
      ...Object.values(exportMessages.messages),
    ]) {
      expect(typeof value).toBe("string");
      expect(value.length).toBeGreaterThan(0);
    }
    // Spec 0013: the raw namespaces the builder's client components read.
    expect(uiText).toEqual({
      locale: "en",
      messages: {
        Builder: "undefined.Builder",
        Templates: "undefined.Templates",
        ResumeDocument: "undefined.ResumeDocument",
      },
    });
  });
});
