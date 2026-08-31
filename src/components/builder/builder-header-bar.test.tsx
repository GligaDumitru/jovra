// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: vi.fn() }));
vi.mock("@/app/actions/resume", () => ({
  saveResumeNameAction: vi.fn().mockResolvedValue(undefined),
}));

import { useSearchParams } from "next/navigation";

import { BuilderHeaderBar } from "@/components/builder/builder-header-bar";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";

const labels: BuilderLabels = {
  myResumes: "My resumes",
  untitled: "Untitled",
  renameAriaLabel: "Rename {name}",
  documentNameAriaLabel: "Document name",
  edit: "Edit",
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
  exportPdf: "",
  exportDocx: "",
  share: "",
  shared: "",
  shareTitle: "",
  sharingOn: "",
  sharingOff: "",
  copyLink: "",
  copied: "",
  shareDisabledHint: "",
  shareDone: "",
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
    expect(screen.queryByText("My resumes")).not.toBeInTheDocument();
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
    expect(screen.getByText("My resumes")).toHaveAttribute("href", "/dashboard");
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
});
