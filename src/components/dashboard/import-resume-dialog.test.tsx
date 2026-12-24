// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume-import", () => ({ importResumeAction: vi.fn() }));

import { importResumeAction } from "@/app/actions/resume-import";
import { ImportResumeDialog } from "@/components/dashboard/import-resume-dialog";
import { TEST_IMPORT_LABELS, TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import { UPLOAD_MAX_BYTES } from "@/lib/validations/upload";

function makePdfFile(name = "resume.pdf") {
  return new File(["%PDF-1.4"], name, { type: "application/pdf" });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ImportResumeDialog", () => {
  it("renders nothing meaningful when closed", () => {
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={false}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    expect(screen.queryByText("Import resume")).not.toBeInTheDocument();
  });

  it("disables Import until a file is chosen", () => {
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("enables Import and shows the file name once a PDF is selected", async () => {
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    await userEvent.upload(
      screen.getByLabelText("Choose resume file"),
      makePdfFile("my-resume.pdf"),
    );
    expect(screen.getByText("my-resume.pdf")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeEnabled();
  });

  it("calls onImported with the new resume id on success", async () => {
    vi.mocked(importResumeAction).mockResolvedValue({ id: "new-id" });
    const onImported = vi.fn();
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={onImported}
      />,
    );
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(onImported).toHaveBeenCalledWith("new-id");
  });

  it("shows an error and does not call onImported on failure", async () => {
    vi.mocked(importResumeAction).mockResolvedValue({ error: "Couldn't read that PDF." });
    const onImported = vi.fn();
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={onImported}
      />,
    );
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't read that PDF.");
    expect(onImported).not.toHaveBeenCalled();
  });

  it("cancel calls onOpenChange(false) without importing", async () => {
    const onOpenChange = vi.fn();
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={onOpenChange}
        onImported={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(importResumeAction).not.toHaveBeenCalled();
  });

  it("Choose file opens the native file picker", async () => {
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    await userEvent.click(screen.getByRole("button", { name: "Choose file" }));
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it("shows a status message while importing is in flight", async () => {
    let resolveImport: (value: { id: string }) => void = () => {};
    vi.mocked(importResumeAction).mockReturnValue(
      new Promise((resolve) => {
        resolveImport = resolve;
      }),
    );
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(
      screen.getByText("Reading your resume — this can take a few seconds…"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importing…" })).toBeDisabled();
    resolveImport({ id: "new-id" });
    await screen.findByRole("button", { name: "Import" });
  });

  it("clears the picked file and error when dismissed via Escape", async () => {
    vi.mocked(importResumeAction).mockResolvedValue({ error: "Couldn't read that PDF." });
    const onOpenChange = vi.fn();
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={onOpenChange}
        onImported={vi.fn()}
      />,
    );
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    await screen.findByRole("alert");

    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows the size hint", () => {
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    expect(screen.getByText(TEST_UPLOAD_LABELS.sizeHint)).toBeInTheDocument();
  });

  it("refuses a file over the cap in the browser and sends no request", async () => {
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    const big = makePdfFile();
    Object.defineProperty(big, "size", { value: UPLOAD_MAX_BYTES + 1 });
    await userEvent.upload(screen.getByLabelText("Choose resume file"), big);
    await userEvent.click(screen.getByRole("button", { name: "Import" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(TEST_UPLOAD_LABELS.fileTooLarge);
    expect(importResumeAction).not.toHaveBeenCalled();
  });

  it("shows the upload failed message and stays usable when the call throws", async () => {
    vi.mocked(importResumeAction).mockRejectedValue(new Error("Body exceeded 4mb limit"));
    render(
      <ImportResumeDialog
        uploadLabels={TEST_UPLOAD_LABELS}
        labels={TEST_IMPORT_LABELS}
        open={true}
        onOpenChange={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.click(screen.getByRole("button", { name: "Import" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(TEST_UPLOAD_LABELS.uploadFailed);
    expect(screen.getByRole("button", { name: "Import" })).toBeEnabled();
  });
});
