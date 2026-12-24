// @vitest-environment jsdom
import { EN_EXPORT_MESSAGES } from "@/lib/test/export-messages";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({ setSharingAction: vi.fn() }));

import { setSharingAction } from "@/app/actions/resume";
import { ShareDialog } from "@/components/builder/share-dialog";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { enUiText } from "@/lib/test/translations";
import { TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import { TEST_VALIDATION_LABELS } from "@/lib/test/validation-labels";

const labels: BuilderLabels = {
  myResumes: "My resumes",
  jumpToSection: "Jump to section",
  untitled: "Untitled",
  renameAriaLabel: "Rename {name}",
  documentNameAriaLabel: "Document name",
  edit: "Edit",
  preview: "Preview",
  customize: "Customize",
  expandAll: "Expand all",
  collapseAll: "Collapse all",
  coverLetter: "Cover letter",
  personalDetailsTitle: "Personal details",
  personalDetailsDescription: "",
  linksTitle: "Links",
  linksDescription: "",
  experienceTitle: "Experience",
  experienceDescription: "",
  educationTitle: "Education",
  educationDescription: "",
  skillsTitle: "Skills",
  skillsDescription: "",
  languagesTitle: "Languages",
  languagesDescription: "",
  customSectionTitle: "Custom section",
  addCustomSection: "Add custom section",
  editorLoadFailed: "Couldn't load the editor. Reload the page to edit this description.",
  exportPdf: "Export PDF",
  exportDocx: "Export DOCX",
  exportingPdf: "Exporting PDF…",
  exportingDocx: "Exporting DOCX…",
  share: "Share",
  shared: "Shared",
  shareTitle: "Share this resume",
  sharingOn: "Sharing on",
  sharingOff: "Sharing off",
  copyLink: "Copy link",
  copied: "Copied",
  shareDisabledHint: "Nothing is shared until you turn sharing on.",
  shareDone: "Done",
  shareNewLink: "Get a new link",
  shareNewLinkCreated: "New link created",
  shareExpiresHint: "Links expire 90 days after sharing is turned on.",
  upload: TEST_UPLOAD_LABELS,
  validation: TEST_VALIDATION_LABELS,
  exportMessages: EN_EXPORT_MESSAGES,
  uiText: enUiText,
};

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
});

describe("ShareDialog", () => {
  it("shows 'Share' on the trigger when sharing is disabled", () => {
    render(
      <ShareDialog
        labels={labels}
        initialShareId={null}
        initialShareExpiresAt={null}
        initialSharingEnabled={false}
      />,
    );
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });

  it("shows 'Shared' on the trigger when sharing is already enabled", () => {
    render(
      <ShareDialog
        labels={labels}
        initialShareId="abc"
        initialShareExpiresAt={null}
        initialSharingEnabled={true}
      />,
    );
    expect(screen.getByRole("button", { name: "Shared" })).toBeInTheDocument();
  });

  it("opens the dialog on click, showing the disabled hint when sharing is off", async () => {
    render(
      <ShareDialog
        labels={labels}
        initialShareId={null}
        initialShareExpiresAt={null}
        initialSharingEnabled={false}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(screen.getByText("Share this resume")).toBeInTheDocument();
    expect(screen.getByText("Nothing is shared until you turn sharing on.")).toBeInTheDocument();
  });

  it("does not show the share link when sharing is off", async () => {
    render(
      <ShareDialog
        labels={labels}
        initialShareId={null}
        initialShareExpiresAt={null}
        initialSharingEnabled={false}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(screen.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument();
  });

  it("shows the share link and copy button when sharing is already on", async () => {
    render(
      <ShareDialog
        labels={labels}
        initialShareId="abc123"
        initialShareExpiresAt={null}
        initialSharingEnabled={true}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Shared" }));
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.getByText(/\/r\/abc123/)).toBeInTheDocument();
  });

  it("enabling sharing calls setSharingAction and shows the resulting link", async () => {
    vi.mocked(setSharingAction).mockResolvedValue({
      shareId: "new-share-id",
      sharingEnabled: true,
      updatedAt: "2024-01-01T00:00:00.000Z",
    });
    render(
      <ShareDialog
        labels={labels}
        initialShareId={null}
        initialShareExpiresAt={null}
        initialSharingEnabled={false}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    await userEvent.click(screen.getByRole("switch", { name: "Sharing off" }));

    expect(setSharingAction).toHaveBeenCalledWith(true, undefined);
    expect(await screen.findByText(/\/r\/new-share-id/)).toBeInTheDocument();
  });

  it("shows an error message when the action fails, without changing the toggle", async () => {
    vi.mocked(setSharingAction).mockResolvedValue({
      shareId: null,
      sharingEnabled: false,
      error: "Couldn't update sharing.",
    });
    render(
      <ShareDialog
        labels={labels}
        initialShareId={null}
        initialShareExpiresAt={null}
        initialSharingEnabled={false}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    await userEvent.click(screen.getByRole("switch", { name: "Sharing off" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update sharing.");
  });

  it("copying the link calls the clipboard API and flips the button text to 'Copied'", async () => {
    render(
      <ShareDialog
        labels={labels}
        initialShareId="abc123"
        initialShareExpiresAt={null}
        initialSharingEnabled={true}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Shared" }));
    await userEvent.click(screen.getByRole("button", { name: "Copy link" }));

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining("/r/abc123"),
    );
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("closing via Done hides the dialog", async () => {
    render(
      <ShareDialog
        labels={labels}
        initialShareId={null}
        initialShareExpiresAt={null}
        initialSharingEnabled={false}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText("Share this resume")).not.toBeInTheDocument();
  });
});
