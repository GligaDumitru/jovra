// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/photo", () => ({
  uploadPhotoAction: vi.fn(),
  removePhotoAction: vi.fn(),
}));
// Records what onCropped resolves with. The real dialog shows that message
// and stays open (photo-upload-dialog.test.tsx covers that half); all this
// component owes it is the message itself.
const { croppedResults, croppedBlob } = vi.hoisted(() => ({
  croppedResults: [] as (string | void)[],
  croppedBlob: { current: null as Blob | null },
}));

vi.mock("@/components/builder/photo-upload-dialog", () => ({
  PhotoUploadDialog: ({
    onCropped,
    onOpenChange,
  }: {
    onCropped: (blob: Blob) => Promise<string | void>;
    onOpenChange: (open: boolean) => void;
  }) => (
    <>
      <button
        type="button"
        onClick={async () => {
          croppedResults.push(
            await onCropped(croppedBlob.current ?? new Blob(["x"], { type: "image/jpeg" })),
          );
        }}
      >
        confirm-crop
      </button>
      <button type="button" onClick={() => onOpenChange(false)}>
        cancel-crop
      </button>
    </>
  ),
}));

import { removePhotoAction, uploadPhotoAction } from "@/app/actions/photo";
import { PhotoField } from "@/components/builder/photo-field";
import { TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import { UPLOAD_MAX_BYTES } from "@/lib/validations/upload";

function makeImageFile() {
  return new File(["fake-image-bytes"], "photo.png", { type: "image/png" });
}

beforeEach(() => {
  vi.resetAllMocks();
  croppedResults.length = 0;
  croppedBlob.current = null;
  URL.createObjectURL = vi.fn(() => "blob:fake-url");
  URL.revokeObjectURL = vi.fn();
});

describe("PhotoField", () => {
  it("shows 'Upload photo' and a placeholder when there's no photo", () => {
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Upload photo" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows the photo and 'Change photo'/'Remove' when one exists", () => {
    render(
      <PhotoField
        uploadLabels={TEST_UPLOAD_LABELS}
        value={{ url: "https://x.com/a.jpg", pathname: "a.jpg" }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Change photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("selecting a file opens the crop dialog", async () => {
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    expect(screen.getByRole("button", { name: "confirm-crop" })).toBeInTheDocument();
  });

  it("confirming the crop uploads the blob and calls onChange with the new photo", async () => {
    vi.mocked(uploadPhotoAction).mockResolvedValue({
      photo: { url: "https://x.com/new.jpg", pathname: "new.jpg" },
      updatedAt: "2024-01-01T00:00:00.000Z",
    });
    const onChange = vi.fn();
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={onChange} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    await userEvent.click(screen.getByRole("button", { name: "confirm-crop" }));

    expect(uploadPhotoAction).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith({ url: "https://x.com/new.jpg", pathname: "new.jpg" });
  });

  it("hands the upload's error back to the dialog and does not call onChange", async () => {
    vi.mocked(uploadPhotoAction).mockResolvedValue({ error: "Couldn't upload that photo." });
    const onChange = vi.fn();
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={onChange} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    await userEvent.click(screen.getByRole("button", { name: "confirm-crop" }));

    expect(croppedResults).toEqual(["Couldn't upload that photo."]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("removing a photo calls the remove action and onChange(null)", async () => {
    vi.mocked(removePhotoAction).mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" });
    const onChange = vi.fn();
    render(
      <PhotoField
        uploadLabels={TEST_UPLOAD_LABELS}
        value={{ url: "https://x.com/a.jpg", pathname: "a.jpg" }}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(removePhotoAction).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("shows an error and keeps the photo when removal fails", async () => {
    vi.mocked(removePhotoAction).mockResolvedValue({ error: "Couldn't remove that photo." });
    const onChange = vi.fn();
    render(
      <PhotoField
        uploadLabels={TEST_UPLOAD_LABELS}
        value={{ url: "https://x.com/a.jpg", pathname: "a.jpg" }}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't remove that photo.");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("canceling the file picker with no file chosen does nothing", async () => {
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={vi.fn()} />);
    const input = screen.getByLabelText("Choose photo file") as HTMLInputElement;
    await userEvent.upload(input, []);
    expect(screen.queryByRole("button", { name: "confirm-crop" })).not.toBeInTheDocument();
  });

  it("canceling the crop dialog closes it without uploading", async () => {
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    expect(screen.getByRole("button", { name: "confirm-crop" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "cancel-crop" }));
    expect(screen.queryByRole("button", { name: "confirm-crop" })).not.toBeInTheDocument();
    expect(uploadPhotoAction).not.toHaveBeenCalled();
  });

  it("refuses a cropped photo over the cap without calling the action", async () => {
    const big = new Blob(["x"], { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: UPLOAD_MAX_BYTES + 1 });
    croppedBlob.current = big;
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    await userEvent.click(screen.getByRole("button", { name: "confirm-crop" }));

    expect(croppedResults).toEqual([TEST_UPLOAD_LABELS.fileTooLarge]);
    expect(uploadPhotoAction).not.toHaveBeenCalled();
  });

  it("hands back the upload failed message when the upload call throws", async () => {
    vi.mocked(uploadPhotoAction).mockRejectedValue(new Error("Body exceeded 4mb limit"));
    render(<PhotoField uploadLabels={TEST_UPLOAD_LABELS} value={null} onChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    await userEvent.click(screen.getByRole("button", { name: "confirm-crop" }));

    expect(croppedResults).toEqual([TEST_UPLOAD_LABELS.uploadFailed]);
  });

  it("shows the remove failed message when the remove call throws", async () => {
    vi.mocked(removePhotoAction).mockRejectedValue(new Error("network"));
    render(
      <PhotoField
        uploadLabels={TEST_UPLOAD_LABELS}
        value={{ url: "https://x.com/a.jpg", pathname: "a.jpg" }}
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(TEST_UPLOAD_LABELS.removeFailed);
    expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled();
  });
});
