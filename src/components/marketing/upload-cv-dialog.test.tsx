// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/app/actions/resume-import", () => ({ uploadCvAction: vi.fn() }));

import { uploadCvAction } from "@/app/actions/resume-import";
import { UploadCvDialog } from "@/components/marketing/upload-cv-dialog";
import { TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import { UPLOAD_MAX_BYTES } from "@/lib/validations/upload";

function makePdfFile(name = "resume.pdf") {
  return new File(["%PDF-1.4"], name, { type: "application/pdf" });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("UploadCvDialog", () => {
  it("renders nothing meaningful when closed", () => {
    render(
      <UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open={false} onOpenChange={vi.fn()} />,
    );
    expect(screen.queryByText("Upload resume")).not.toBeInTheDocument();
  });

  it("disables submit until both a file and an email are provided", async () => {
    render(<UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open onOpenChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Improve my resume" })).toBeDisabled();

    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    expect(screen.getByRole("button", { name: "Improve my resume" })).toBeDisabled();

    await userEvent.type(
      screen.getByLabelText("Please share your email address to continue"),
      "a@b.com",
    );
    expect(screen.getByRole("button", { name: "Improve my resume" })).toBeEnabled();
  });

  it("submits the file and email, then navigates to the new resume on success", async () => {
    vi.mocked(uploadCvAction).mockResolvedValue({ id: "new-id" });
    render(<UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open onOpenChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.type(
      screen.getByLabelText("Please share your email address to continue"),
      "a@b.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Improve my resume" }));

    expect(uploadCvAction).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/builder/new-id");
  });

  it("shows the collision error inline and never navigates on an existing email", async () => {
    vi.mocked(uploadCvAction).mockResolvedValue({
      error:
        "A user with the email address provided already exists! Go check your email! It has a magic link to sign you in.",
    });
    render(<UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open onOpenChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.type(
      screen.getByLabelText("Please share your email address to continue"),
      "taken@b.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Improve my resume" }));

    expect(await screen.findByText(/already exists! Go check your email!/)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("cancel calls onOpenChange(false) without submitting", async () => {
    const onOpenChange = vi.fn();
    render(<UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(uploadCvAction).not.toHaveBeenCalled();
  });

  // covers: AC-13 (the whole hint, file kinds included, is one translated string)
  it("shows the translated file kinds and size hint as one sentence", () => {
    render(<UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open onOpenChange={vi.fn()} />);
    expect(screen.getByText(TEST_UPLOAD_LABELS.fileKindsHint)).toBeInTheDocument();
  });

  it("refuses a file over the cap in the browser and sends no request", async () => {
    render(<UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open onOpenChange={vi.fn()} />);
    const big = makePdfFile();
    Object.defineProperty(big, "size", { value: UPLOAD_MAX_BYTES + 1 });
    await userEvent.upload(screen.getByLabelText("Choose resume file"), big);
    await userEvent.type(
      screen.getByLabelText("Please share your email address to continue"),
      "a@b.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Improve my resume" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(TEST_UPLOAD_LABELS.fileTooLarge);
    expect(uploadCvAction).not.toHaveBeenCalled();
  });

  it("shows the upload failed message and stays usable when the call throws", async () => {
    vi.mocked(uploadCvAction).mockRejectedValue(new Error("network"));
    render(<UploadCvDialog uploadLabels={TEST_UPLOAD_LABELS} open onOpenChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose resume file"), makePdfFile());
    await userEvent.type(
      screen.getByLabelText("Please share your email address to continue"),
      "a@b.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Improve my resume" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(TEST_UPLOAD_LABELS.uploadFailed);
    expect(screen.getByRole("button", { name: "Improve my resume" })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });
});
