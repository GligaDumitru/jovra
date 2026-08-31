// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/photo", () => ({
  uploadPhotoAction: vi.fn(),
  removePhotoAction: vi.fn(),
}));
vi.mock("@/components/builder/photo-upload-dialog", () => ({
  PhotoUploadDialog: ({ onCropped }: { onCropped: (blob: Blob) => void }) => (
    <button type="button" onClick={() => onCropped(new Blob(["x"], { type: "image/jpeg" }))}>
      confirm-crop
    </button>
  ),
}));

import { removePhotoAction, uploadPhotoAction } from "@/app/actions/photo";
import { PhotoField } from "@/components/builder/photo-field";

function makeImageFile() {
  return new File(["fake-image-bytes"], "photo.png", { type: "image/png" });
}

beforeEach(() => {
  vi.resetAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:fake-url");
  URL.revokeObjectURL = vi.fn();
});

describe("PhotoField", () => {
  it("shows 'Upload photo' and a placeholder when there's no photo", () => {
    render(<PhotoField value={null} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Upload photo" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows the photo and 'Change photo'/'Remove' when one exists", () => {
    render(
      <PhotoField value={{ url: "https://x.com/a.jpg", pathname: "a.jpg" }} onChange={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Change photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("selecting a file opens the crop dialog", async () => {
    render(<PhotoField value={null} onChange={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    expect(screen.getByRole("button", { name: "confirm-crop" })).toBeInTheDocument();
  });

  it("confirming the crop uploads the blob and calls onChange with the new photo", async () => {
    vi.mocked(uploadPhotoAction).mockResolvedValue({
      photo: { url: "https://x.com/new.jpg", pathname: "new.jpg" },
      updatedAt: "2024-01-01T00:00:00.000Z",
    });
    const onChange = vi.fn();
    render(<PhotoField value={null} onChange={onChange} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    await userEvent.click(screen.getByRole("button", { name: "confirm-crop" }));

    expect(uploadPhotoAction).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith({ url: "https://x.com/new.jpg", pathname: "new.jpg" });
  });

  it("shows an error and does not call onChange when upload fails", async () => {
    vi.mocked(uploadPhotoAction).mockResolvedValue({ error: "Couldn't upload that photo." });
    const onChange = vi.fn();
    render(<PhotoField value={null} onChange={onChange} />);
    await userEvent.upload(screen.getByLabelText("Choose photo file"), makeImageFile());
    await userEvent.click(screen.getByRole("button", { name: "confirm-crop" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't upload that photo.");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("removing a photo calls the remove action and onChange(null)", async () => {
    vi.mocked(removePhotoAction).mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" });
    const onChange = vi.fn();
    render(
      <PhotoField value={{ url: "https://x.com/a.jpg", pathname: "a.jpg" }} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(removePhotoAction).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("shows an error and keeps the photo when removal fails", async () => {
    vi.mocked(removePhotoAction).mockResolvedValue({ error: "Couldn't remove that photo." });
    const onChange = vi.fn();
    render(
      <PhotoField value={{ url: "https://x.com/a.jpg", pathname: "a.jpg" }} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't remove that photo.");
    expect(onChange).not.toHaveBeenCalled();
  });
});
