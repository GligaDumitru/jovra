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
import { allDocumentMessages } from "@/lib/test/translations";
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
    render(
      <SharedResumeViewer
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...baseProps()}
      />,
    );
    expect(screen.getByText("resume-preview (paginated: true)")).toBeInTheDocument();
  });

  it("hides the pager until ResumePreview reports more than one page", () => {
    render(
      <SharedResumeViewer
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...baseProps()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Next page" })).not.toBeInTheDocument();
  });

  it("shows and drives the pager once ResumePreview reports multiple pages", async () => {
    const goToPage = vi.fn();
    render(
      <SharedResumeViewer
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...baseProps()}
      />,
    );

    act(() => {
      capturedOnPageChange?.({ page: 0, totalPages: 2, goToPage });
    });

    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(goToPage).toHaveBeenCalledWith(1);
  });

  it("renders at the real physical page width for the resume's format, defaulting to A4", () => {
    const { container } = render(
      <SharedResumeViewer
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...baseProps()}
      />,
    );
    const wrapper = container.querySelector(".elev-2") as HTMLElement;
    expect(wrapper.style.maxWidth).toBe("794px");
  });

  it("renders at Letter's physical width when that's the resume's page format", () => {
    const { container } = render(
      <SharedResumeViewer
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...baseProps()}
        layoutSettings={{ ...defaultLayoutSettings, pageFormat: "letter" }}
      />,
    );
    const wrapper = container.querySelector(".elev-2") as HTMLElement;
    expect(wrapper.style.maxWidth).toBe("816px");
  });

  it("wraps the preview in a content element always rendered at the full physical page width, for the mobile scale-to-fit transform", () => {
    // Same technique builder-shell.tsx wires in (Phase 2) — ResumePreview
    // must always measure the untouched physical width (794/816px), never
    // a viewport-squeezed one, or its own pagination math would drift
    // from the real PDF export's page count on a narrow phone. The
    // scale-to-fit is a pure CSS transform on this wrapper, not a change
    // to ResumePreview's own rendered width.
    const { container } = render(
      <SharedResumeViewer
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        {...baseProps()}
      />,
    );
    const wrapper = container.querySelector(".elev-2") as HTMLElement;
    const content = wrapper.firstElementChild as HTMLElement;
    expect(content.style.width).toBe("794px");
  });
});
