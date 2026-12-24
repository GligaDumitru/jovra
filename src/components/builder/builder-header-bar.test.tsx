// @vitest-environment jsdom
import { EN_EXPORT_MESSAGES } from "@/lib/test/export-messages";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: vi.fn() }));
vi.mock("@/app/actions/resume", () => ({
  saveResumeNameAction: vi.fn().mockResolvedValue(undefined),
}));

import { useSearchParams } from "next/navigation";

import { saveResumeNameAction } from "@/app/actions/resume";
import { BuilderHeaderBar } from "@/components/builder/builder-header-bar";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";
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
  personalDetailsTitle: "",
  personalDetailsDescription: "",
  linksTitle: "",
  linksDescription: "",
  experienceTitle: "",
  experienceDescription: "",
  educationTitle: "",
  educationDescription: "",
  skillsTitle: "",
  skillsDescription: "",
  languagesTitle: "",
  languagesDescription: "",
  customSectionTitle: "",
  addCustomSection: "",
  editorLoadFailed: "",
  exportPdf: "",
  exportDocx: "",
  exportingPdf: "",
  exportingDocx: "",
  share: "",
  shared: "",
  shareTitle: "",
  sharingOn: "",
  sharingOff: "",
  copyLink: "",
  copied: "",
  shareDisabledHint: "",
  shareDone: "",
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
  vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as never);
});

describe("BuilderHeaderBar", () => {
  it("shows the document name", () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="My Resume"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("My Resume")).toBeInTheDocument();
  });

  it("shows 'Untitled' when the name is empty", () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName=""
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Untitled")).toBeInTheDocument();
  });

  it("does not show the 'My resumes' link on the anon-draft (no resumeId) route", () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.queryByRole("link", { name: "My resumes" })).not.toBeInTheDocument();
  });

  it("shows the 'My resumes' link when a resumeId is present", () => {
    render(
      <ResumeIdProvider resumeId="r1">
        <BuilderHeaderBar
          labels={labels}
          initialName="x"
          allCollapsed={false}
          onToggleAllCollapsed={vi.fn()}
        />
      </ResumeIdProvider>,
    );
    expect(screen.getByRole("link", { name: "My resumes" })).toHaveAttribute("href", "/dashboard");
  });

  it("shows the 'My resumes' link as an icon below sm, keeping its name through aria-label", () => {
    render(
      <ResumeIdProvider resumeId="r1">
        <BuilderHeaderBar
          labels={labels}
          initialName="x"
          allCollapsed={false}
          onToggleAllCollapsed={vi.fn()}
        />
      </ResumeIdProvider>,
    );
    const link = screen.getByRole("link", { name: "My resumes" });
    expect(link).toHaveAttribute("aria-label", "My resumes");
    expect(link.querySelector("svg")).toHaveClass("sm:hidden");
    expect(screen.getByText("My resumes")).toHaveClass("hidden", "sm:inline");
  });

  it("clicking the name switches it into an editable input", async () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="My Resume"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rename My Resume" }));
    expect(screen.getByLabelText("Document name")).toHaveValue("My Resume");
  });

  it("shows 'Edit' as active by default (no tab param)", () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Edit")).toHaveClass("bg-foreground");
  });

  it("shows 'Customize' as active when tab=customize", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=customize") as never);
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Customize")).toHaveClass("bg-foreground");
  });

  it("shows 'Preview' as active when tab=preview", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=preview") as never);
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Preview")).toHaveClass("bg-foreground");
  });

  it("the Preview tab link is mobile-only (lg:hidden)", () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Preview")).toHaveClass("lg:hidden");
  });

  it("hides expand-all/collapse-all and cover-letter controls on the Preview tab too", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=preview") as never);
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.queryByText("Expand all")).not.toBeInTheDocument();
    expect(screen.queryByText("Cover letter")).not.toBeInTheDocument();
  });

  it("hides expand-all/collapse-all and cover-letter controls on the Customize tab", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=customize") as never);
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.queryByText("Expand all")).not.toBeInTheDocument();
    expect(screen.queryByText("Cover letter")).not.toBeInTheDocument();
  });

  it("shows 'Expand all' when collapsed, 'Collapse all' when not", () => {
    const { rerender } = render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={true}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Expand all")).toBeInTheDocument();

    rerender(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Collapse all")).toBeInTheDocument();
  });

  it("calls onToggleAllCollapsed when the expand/collapse button is clicked", async () => {
    const onToggle = vi.fn();
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={onToggle}
      />,
    );
    await userEvent.click(screen.getByText("Collapse all"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("points the cover-letter link at the anon-draft path with no resumeId", () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="x"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    expect(screen.getByText("Cover letter")).toHaveAttribute("href", "/builder/cover-letter");
  });

  it("points the cover-letter link at the id-scoped path with a resumeId", () => {
    render(
      <ResumeIdProvider resumeId="r1">
        <BuilderHeaderBar
          labels={labels}
          initialName="x"
          allCollapsed={false}
          onToggleAllCollapsed={vi.fn()}
        />
      </ResumeIdProvider>,
    );
    expect(screen.getByText("Cover letter")).toHaveAttribute("href", "/builder/r1/cover-letter");
  });

  it("typing a new name and pressing Enter exits editing and autosaves it", async () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="My Resume"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rename My Resume" }));
    const input = screen.getByLabelText("Document name");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name{Enter}");
    expect(screen.queryByLabelText("Document name")).not.toBeInTheDocument();
    expect(screen.getByText("New Name")).toBeInTheDocument();
    await waitFor(() => expect(saveResumeNameAction).toHaveBeenCalledWith("New Name", undefined), {
      timeout: 2000,
    });
  });

  it("pressing Escape while editing also exits editing", async () => {
    render(
      <BuilderHeaderBar
        labels={labels}
        initialName="My Resume"
        allCollapsed={false}
        onToggleAllCollapsed={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rename My Resume" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByLabelText("Document name")).not.toBeInTheDocument();
  });
});
