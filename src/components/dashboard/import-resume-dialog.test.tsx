// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume-import", () => ({ importResumeFromPdfAction: vi.fn() }));

import { importResumeFromPdfAction } from "@/app/actions/resume-import";
import { ImportResumeDialog } from "@/components/dashboard/import-resume-dialog";

function makePdfFile(name = "resume.pdf") {
  return new File(["%PDF-1.4"], name, { type: "application/pdf" });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ImportResumeDialog", () => {
  it("renders nothing meaningful when closed", () => {
    render(<ImportResumeDialog open={false} onOpenChange={vi.fn()} onImported={vi.fn()} />);
    expect(screen.queryByText("Import from PDF")).not.toBeInTheDocument();
  });

  it("disables Import until a file is chosen", () => {
    render(<ImportResumeDialog open={true} onOpenChange={vi.fn()} onImported={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("enables Import and shows the file name once a PDF is selected", async () => {
    render(<ImportResumeDialog open={true} onOpenChange={vi.fn()} onImported={vi.fn()} />);
    await userEvent.upload(
      screen.getByLabelText("Choose resume PDF file"),
      makePdfFile("my-resume.pdf"),
    );
    expect(screen.getByText("my-resume.pdf")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeEnabled();
  });

  it("calls onImported with the new resume id on success", async () => {
    vi.mocked(importResumeFromPdfAction).mockResolvedValue({ id: "new-id" });
    const onImported = vi.fn();
    render(<ImportResumeDialog open={true} onOpenChange={vi.fn()} onImported={onImported} />);
    await userEvent.upload(screen.getByLabelText("Choose resume PDF file"), makePdfFile());
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(onImported).toHaveBeenCalledWith("new-id");
  });

  it("shows an error and does not call onImported on failure", async () => {
    vi.mocked(importResumeFromPdfAction).mockResolvedValue({ error: "Couldn't read that PDF." });
    const onImported = vi.fn();
    render(<ImportResumeDialog open={true} onOpenChange={vi.fn()} onImported={onImported} />);
    await userEvent.upload(screen.getByLabelText("Choose resume PDF file"), makePdfFile());
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't read that PDF.");
    expect(onImported).not.toHaveBeenCalled();
  });

  it("cancel calls onOpenChange(false) without importing", async () => {
    const onOpenChange = vi.fn();
    render(<ImportResumeDialog open={true} onOpenChange={onOpenChange} onImported={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(importResumeFromPdfAction).not.toHaveBeenCalled();
  });
});
