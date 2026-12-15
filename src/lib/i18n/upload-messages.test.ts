import { describe, expect, it, vi } from "vitest";

const translations = vi.hoisted(() => ({
  fileTooLarge: "Too big, under {max} MB.",
  sizeHint: "Up to {max} MB.",
  fileKindsHint: "DOCX or PDF, up to {max} MB.",
  uploadFailed: "Upload failed.",
  removeFailed: "Remove failed.",
  noFile: "No file.",
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async () => (key: keyof typeof translations, values?: { max: string }) =>
      translations[key].replace("{max}", values?.max ?? "?"),
  ),
  getLocale: vi.fn(async () => "fr"),
}));

import { getUploadLabels, getUploadMessages } from "@/lib/i18n/upload-messages";
import { formatUploadMax, UPLOAD_MAX_BYTES } from "@/lib/validations/upload";

describe("upload messages", () => {
  it("fills {max} from the shared cap in every message", async () => {
    const t = await getUploadMessages();
    expect(t("fileTooLarge")).toBe("Too big, under 4 MB.");
    expect(t("noFile")).toBe("No file.");
  });

  it("resolves the dialog labels with the same number", async () => {
    expect(await getUploadLabels()).toEqual({
      sizeHint: "Up to 4 MB.",
      fileKindsHint: "DOCX or PDF, up to 4 MB.",
      fileTooLarge: "Too big, under 4 MB.",
      uploadFailed: "Upload failed.",
      removeFailed: "Remove failed.",
    });
  });

  it("formats the cap in decimal megabytes for the locale", () => {
    expect(UPLOAD_MAX_BYTES).toBe(4_000_000);
    expect(formatUploadMax("en")).toBe("4");
    expect(formatUploadMax("ro")).toBe("4");
  });
});
