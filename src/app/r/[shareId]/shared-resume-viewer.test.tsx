// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

let capturedOnPageChange:
  | ((info: { page: number; totalPages: number; goToPage: (page: number) => void }) => void)
  | undefined;

vi.mock("@/components/builder/resume-preview", () => ({
  ResumePreview: ({
    paginated,
    onPageChange,
  }: {
    paginated?: boolean;
    onPageChange?: (info: {
      page: number;
      totalPages: number;
      goToPage: (page: number) => void;
    }) => void;
  }) => {
    capturedOnPageChange = onPageChange;
    return <div>resume-preview (paginated: {String(paginated)})</div>;
  },
}));

import { SharedResumeViewer } from "@/app/r/[shareId]/shared-resume-viewer";
import {
  defaultLayoutSettings,
  defaultPersonalDetails,
  defaultTextSettings,
} from "@/lib/validations/resume";

function baseProps() {
  return {
    personalDetails: defaultPersonalDetails,
    links: [],
    employment: [],
    education: [],
    skills: [],
    skillsShowLevel: true,
    languages: [],
    languagesShowLevel: true,
    customSections: [],
    sectionOrder: [],
    templateId: "minimal" as const,
    accentColor: null,
    textSettings: defaultTextSettings,
    layoutSettings: defaultLayoutSettings,
  };
}

describe("SharedResumeViewer", () => {
  it("renders ResumePreview in paginated mode", () => {
    render(<SharedResumeViewer {...baseProps()} />);
    expect(screen.getByText("resume-preview (paginated: true)")).toBeInTheDocument();
  });

  it("hides the pager until ResumePreview reports more than one page", () => {
    render(<SharedResumeViewer {...baseProps()} />);
    expect(screen.queryByRole("button", { name: "Next page" })).not.toBeInTheDocument();
  });

  it("shows and drives the pager once ResumePreview reports multiple pages", async () => {
    const goToPage = vi.fn();
    render(<SharedResumeViewer {...baseProps()} />);

    act(() => {
      capturedOnPageChange?.({ page: 0, totalPages: 2, goToPage });
    });

    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(goToPage).toHaveBeenCalledWith(1);
  });
});
