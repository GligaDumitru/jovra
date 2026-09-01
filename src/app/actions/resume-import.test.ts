import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", () => ({ generateObject: vi.fn() }));
vi.mock("@/lib/ai/client", () => ({ AI_MODEL: "fake-model", isAiConfigured: vi.fn() }));
vi.mock("@/lib/resume/service", () => ({ createResumeFromImport: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { generateObject } from "ai";

import { importResumeFromPdfAction } from "@/app/actions/resume-import";
import { isAiConfigured } from "@/lib/ai/client";
import { createResumeFromImport } from "@/lib/resume/service";

function fakePdf({ size = 1000, type = "application/pdf" }: { size?: number; type?: string } = {}) {
  return new File([new Uint8Array(size)], "resume.pdf", { type });
}

function formDataWith(key: string, value: unknown) {
  const fd = new FormData();
  if (value !== undefined) {
    fd.set(key, value as never);
  }
  return fd;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("importResumeFromPdfAction", () => {
  it("rejects when no file is provided", async () => {
    const result = await importResumeFromPdfAction(formDataWith("resume", undefined));
    expect(result).toEqual({ error: "No PDF file received." });
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a non-PDF file before even checking AI configuration", async () => {
    const result = await importResumeFromPdfAction(
      formDataWith("resume", fakePdf({ type: "image/png" })),
    );
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("isn't a PDF");
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a file over the size limit", async () => {
    const result = await importResumeFromPdfAction(
      formDataWith("resume", fakePdf({ size: 16 * 1024 * 1024 })),
    );
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("too large");
  });

  it("reports when AI features aren't configured", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(false);
    const result = await importResumeFromPdfAction(formDataWith("resume", fakePdf()));
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("AI_GATEWAY_API_KEY");
  });

  it("creates a resume from the extracted object and revalidates the dashboard", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
    vi.mocked(createResumeFromImport).mockResolvedValue("new-id");

    const result = await importResumeFromPdfAction(formDataWith("resume", fakePdf()));

    expect(result).toEqual({ id: "new-id" });
    const { revalidatePath } = await import("next/cache");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("returns a friendly error when the AI call fails", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(generateObject).mockRejectedValue(new Error("model unavailable"));

    const result = await importResumeFromPdfAction(formDataWith("resume", fakePdf()));

    expect(result).toEqual({
      error: "Couldn't read that PDF. Try again in a moment, or a different file.",
    });
  });
});
