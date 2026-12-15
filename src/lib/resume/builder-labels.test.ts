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
  });

  it("leaves no field unresolved", async () => {
    const { upload, ...labels } = await getBuilderLabels();
    for (const value of [...Object.values(labels), ...Object.values(upload)]) {
      expect(typeof value).toBe("string");
      expect(value.length).toBeGreaterThan(0);
    }
  });
});
