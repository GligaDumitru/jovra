// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/ai", () => ({ generateCoverLetterAction: vi.fn() }));
vi.mock("@/app/actions/resume", () => ({ saveCoverLetterAction: vi.fn() }));
vi.mock("@/lib/download-file", () => ({ downloadFile: vi.fn() }));
vi.mock("@/components/builder/cover-letter-editor", () => ({
  CoverLetterEditor: ({ defaultValues }: { defaultValues: { body: string } }) => (
    <div>editor-body:{defaultValues.body}</div>
  ),
}));
vi.mock("@/components/builder/cover-letter-preview", () => ({
  CoverLetterPreview: ({ body }: { body: string }) => <div>preview-body:{body}</div>,
}));

import { generateCoverLetterAction } from "@/app/actions/ai";
import { saveCoverLetterAction } from "@/app/actions/resume";
import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { downloadFile } from "@/lib/download-file";
import { defaultPersonalDetails } from "@/lib/validations/resume";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveCoverLetterAction).mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" });
});

function renderShell() {
  return render(
    <CoverLetterShell
      resumeId="r1"
      initialCoverLetter={{ templateId: "formal", body: "" }}
      personalDetails={defaultPersonalDetails}
      links={[]}
      initialUpdatedAt={null}
    />,
  );
}

describe("CoverLetterShell", () => {
  it("shows a back link to the resume builder", () => {
    renderShell();
    expect(screen.getByRole("button", { name: "Back to resume" })).toHaveAttribute(
      "href",
      "/builder/r1",
    );
  });

  it("falls back to the plain builder route when there's no resumeId", () => {
    render(
      <CoverLetterShell
        initialCoverLetter={{ templateId: "formal", body: "" }}
        personalDetails={defaultPersonalDetails}
        links={[]}
        initialUpdatedAt={null}
      />,
    );
    expect(screen.getByRole("button", { name: "Back to resume" })).toHaveAttribute(
      "href",
      "/builder",
    );
  });

  it("generates a draft from the job description and updates the editor/preview", async () => {
    vi.mocked(generateCoverLetterAction).mockResolvedValue({ data: "<p>Generated</p>" });
    renderShell();
    await userEvent.type(
      screen.getByLabelText("Generate from a job description"),
      "Senior engineer role",
    );
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    expect(generateCoverLetterAction).toHaveBeenCalledWith("Senior engineer role", "r1", undefined);
    expect(await screen.findByText("editor-body:<p>Generated</p>")).toBeInTheDocument();
    expect(screen.getByText("preview-body:<p>Generated</p>")).toBeInTheDocument();
  });

  it("passes the selected tone into generation and toggles it off on a second click", async () => {
    vi.mocked(generateCoverLetterAction).mockResolvedValue({ data: "<p>x</p>" });
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Warm" }));
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    expect(generateCoverLetterAction).toHaveBeenCalledWith("", "r1", "warm");

    await userEvent.click(screen.getByRole("button", { name: "Warm" }));
    await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(generateCoverLetterAction).toHaveBeenLastCalledWith("", "r1", undefined);
  });

  it("shows a generation error without touching the editor content", async () => {
    vi.mocked(generateCoverLetterAction).mockResolvedValue({ error: "Generation failed." });
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    expect(await screen.findByText("Generation failed.")).toBeInTheDocument();
    expect(screen.getByText("editor-body:")).toBeInTheDocument();
  });

  it("exporting downloads the cover letter export endpoint for this resume", async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined);
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(downloadFile).toHaveBeenCalledWith("/api/resumes/export-cover-letter?resumeId=r1");
  });

  it("shows a loading label while the export is in flight, then restores it", async () => {
    let resolveDownload: () => void = () => {};
    vi.mocked(downloadFile).mockReturnValue(
      new Promise((resolve) => {
        resolveDownload = () => resolve(undefined);
      }),
    );
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(screen.getByRole("button", { name: "Exporting PDF…" })).toBeDisabled();

    resolveDownload();
    expect(await screen.findByRole("button", { name: "Export PDF" })).toBeEnabled();
  });

  it("autosaves edits made through the editor", async () => {
    vi.mocked(generateCoverLetterAction).mockResolvedValue({ data: "<p>New body</p>" });
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    await screen.findByText("editor-body:<p>New body</p>");
    await waitFor(() => expect(saveCoverLetterAction).toHaveBeenCalled(), { timeout: 2000 });
  });
});
