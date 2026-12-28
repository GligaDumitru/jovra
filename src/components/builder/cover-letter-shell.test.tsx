// @vitest-environment jsdom
import { EN_EXPORT_MESSAGES } from "@/lib/test/export-messages";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/ai", () => ({ generateCoverLetterAction: vi.fn() }));
const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/resume", () => ({ saveCoverLetterAction: vi.fn() }));
vi.mock("@/lib/download-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/download-file")>()),
  downloadFile: vi.fn(),
}));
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
import { resolveSectionVersions } from "@/lib/resume/section-versions";
import { documentText } from "@/lib/test/translations";
import { defaultPersonalDetails } from "@/lib/validations/resume";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveCoverLetterAction).mockResolvedValue({ version: 1 });
});

function renderShell() {
  return render(
    <CoverLetterShell
      documentText={documentText("en")}
      resumeId="r1"
      initialCoverLetter={{ templateId: "formal", body: "" }}
      personalDetails={defaultPersonalDetails}
      links={[]}
      initialSectionVersions={resolveSectionVersions(null)}
      exportMessages={EN_EXPORT_MESSAGES}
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
        documentText={documentText("en")}
        initialCoverLetter={{ templateId: "formal", body: "" }}
        personalDetails={defaultPersonalDetails}
        links={[]}
        initialSectionVersions={resolveSectionVersions(null)}
        exportMessages={EN_EXPORT_MESSAGES}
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

  // Spec 0007, AC-1.
  it("shows a signed out visitor a sign in link", async () => {
    vi.mocked(generateCoverLetterAction).mockResolvedValue({
      error: "Sign in first.",
      signIn: true,
    });
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    expect(await screen.findByRole("link", { name: "Sign in first." })).toHaveAttribute(
      "href",
      "/login",
    );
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

  it("defaults to the Edit tab, with the preview column hidden below lg", () => {
    const { container } = render(
      <CoverLetterShell
        documentText={documentText("en")}
        resumeId="r1"
        initialCoverLetter={{ templateId: "formal", body: "" }}
        personalDetails={defaultPersonalDetails}
        links={[]}
        initialSectionVersions={resolveSectionVersions(null)}
        exportMessages={EN_EXPORT_MESSAGES}
      />,
    );
    const main = container.querySelector("main")!;
    // main's children: mode-switcher, edit column, preview column.
    const previewColumn = main.children[2] as HTMLElement;
    expect(previewColumn).toHaveClass("hidden");
    expect(previewColumn).toHaveClass("lg:block");
  });

  it("switching to Preview shows the preview column and hides the form (but not Export) below lg", async () => {
    const { container } = renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Preview" }));

    const main = container.querySelector("main")!;
    const previewColumn = main.children[2] as HTMLElement;
    expect(previewColumn).toHaveClass("block");
    expect(previewColumn).not.toHaveClass("hidden");

    // The form wrapper (job-desc card + tone chips + editor) is the edit
    // column's second child, after the h1/back-link row — jsdom has no
    // real Tailwind stylesheet loaded, so assert the `hidden` class
    // directly rather than toBeVisible() (which can't see it).
    const editColumn = main.children[1] as HTMLElement;
    const formWrapper = editColumn.children[1] as HTMLElement;
    expect(formWrapper).toHaveClass("hidden");
  });

  it("Export PDF stays reachable on the Preview tab, not only the Edit tab", async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined);
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Preview" }));
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(downloadFile).toHaveBeenCalledWith("/api/resumes/export-cover-letter?resumeId=r1");
  });

  it("renders the preview at the canonical A4 physical page width, same as the resume builder's own preview", () => {
    const { container } = renderShell();
    const wrapper = container.querySelector(".elev-paper") as HTMLElement;
    expect(wrapper.style.maxWidth).toBe("794px");
  });

  it("autosaves edits made through the editor", async () => {
    vi.mocked(generateCoverLetterAction).mockResolvedValue({ data: "<p>New body</p>" });
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    await screen.findByText("editor-body:<p>New body</p>");
    await waitFor(() => expect(saveCoverLetterAction).toHaveBeenCalled(), { timeout: 2000 });
  });

  // Spec 0014, AC-3, AC-4, AC-9.
  it("holds the export on a refused save, then loads the newer letter and saves nothing", async () => {
    vi.mocked(generateCoverLetterAction).mockResolvedValue({ data: "<p>Mine</p>" });
    vi.mocked(saveCoverLetterAction).mockResolvedValue({
      error: "refused",
      conflict: { version: 6, value: { templateId: "modern", body: "<p>Newer</p>" } },
    });
    render(
      <CoverLetterShell
        documentText={documentText("en")}
        resumeId="r1"
        initialCoverLetter={{ templateId: "formal", body: "" }}
        personalDetails={defaultPersonalDetails}
        links={[]}
        initialSectionVersions={{ ...resolveSectionVersions(null), coverLetter: 5 }}
        exportMessages={EN_EXPORT_MESSAGES}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    await screen.findByText("editor-body:<p>Mine</p>");

    // The export sends the waiting save first, and that one is refused.
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(await screen.findByText(/^Cover letter: not saved/)).toBeInTheDocument();
    expect(saveCoverLetterAction).toHaveBeenCalledExactlyOnceWith(
      { templateId: "formal", body: "<p>Mine</p>" },
      "r1",
      5,
    );
    expect(downloadFile).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Load newer version" }));
    expect(screen.getByText("editor-body:<p>Newer</p>")).toBeInTheDocument();
    expect(screen.getByText("preview-body:<p>Newer</p>")).toBeInTheDocument();

    // Settled now, so the export goes, with nothing left to save.
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalledOnce());
    expect(saveCoverLetterAction).toHaveBeenCalledOnce();
  });
});
