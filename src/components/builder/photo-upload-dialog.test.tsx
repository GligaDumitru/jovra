// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// react-easy-crop drives real canvas/image geometry — not something jsdom
// can usefully exercise. Stub it down to a button that fires
// onCropComplete with a fixed crop rect, so this file's own save/error/
// disabled-state logic (the actual app logic) still gets exercised for real.
vi.mock("react-easy-crop", () => ({
  default: ({
    onCropComplete,
  }: {
    onCropComplete: (area: unknown, areaPixels: unknown) => void;
  }) => (
    <button onClick={() => onCropComplete({}, { x: 0, y: 0, width: 100, height: 100 })}>
      simulate-crop
    </button>
  ),
}));
vi.mock("@/lib/photo/crop-image-client", () => ({ getCroppedImageBlob: vi.fn() }));

import { PhotoUploadDialog } from "@/components/builder/photo-upload-dialog";
import { getCroppedImageBlob } from "@/lib/photo/crop-image-client";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("PhotoUploadDialog", () => {
  it("disables Save until a crop has been completed", () => {
    render(
      <PhotoUploadDialog
        sizeHint="Files up to 4 MB."
        imageSrc="blob:x"
        open
        onOpenChange={vi.fn()}
        onCropped={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Save photo" })).toBeDisabled();
  });

  it("saves the cropped blob and closes on success", async () => {
    const blob = new Blob(["x"]);
    vi.mocked(getCroppedImageBlob).mockResolvedValue(blob);
    const onCropped = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    render(
      <PhotoUploadDialog
        sizeHint="Files up to 4 MB."
        imageSrc="blob:x"
        open
        onOpenChange={onOpenChange}
        onCropped={onCropped}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "simulate-crop" }));
    await userEvent.click(screen.getByRole("button", { name: "Save photo" }));
    expect(onCropped).toHaveBeenCalledWith(blob);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows an error and stays open when processing the photo fails", async () => {
    vi.mocked(getCroppedImageBlob).mockRejectedValue(new Error("boom"));
    const onOpenChange = vi.fn();
    render(
      <PhotoUploadDialog
        sizeHint="Files up to 4 MB."
        imageSrc="blob:x"
        open
        onOpenChange={onOpenChange}
        onCropped={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "simulate-crop" }));
    await userEvent.click(screen.getByRole("button", { name: "Save photo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't process that photo. Try again.",
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  // The other half of the same rule, for the upload rather than the crop.
  // A failed upload used to close this dialog exactly as a successful one
  // did, leaving its message behind in photo-field.tsx — so the photo
  // simply never appeared, with the explanation somewhere the user had
  // already stopped looking.
  it("shows the upload's own message and stays open when onCropped reports a failure", async () => {
    vi.mocked(getCroppedImageBlob).mockResolvedValue(new Blob(["x"]));
    const onOpenChange = vi.fn();
    render(
      <PhotoUploadDialog
        sizeHint="Files up to 4 MB."
        imageSrc="blob:x"
        open
        onOpenChange={onOpenChange}
        onCropped={vi.fn().mockResolvedValue("Couldn't upload that photo.")}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "simulate-crop" }));
    await userEvent.click(screen.getByRole("button", { name: "Save photo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't upload that photo.");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("Cancel closes the dialog without saving", async () => {
    const onOpenChange = vi.fn();
    render(
      <PhotoUploadDialog
        sizeHint="Files up to 4 MB."
        imageSrc="blob:x"
        open
        onOpenChange={onOpenChange}
        onCropped={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(getCroppedImageBlob).not.toHaveBeenCalled();
  });
});
