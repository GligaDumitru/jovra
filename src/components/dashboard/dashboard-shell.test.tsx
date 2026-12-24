// @vitest-environment jsdom
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: vi.fn() }));
vi.mock("@/app/actions/resume", () => ({
  archiveResumeAction: vi.fn(),
  createResumeAction: vi.fn(),
  duplicateResumeAction: vi.fn(),
  listArchivedResumesAction: vi.fn(),
  renameResumeAction: vi.fn(),
  restoreArchivedResumeAction: vi.fn(),
}));
vi.mock("@/components/builder/resume-preview", () => ({
  ResumePreview: () => <div>resume-preview</div>,
}));
vi.mock("@/components/dashboard/import-resume-dialog", () => ({
  ImportResumeDialog: ({
    open,
    onImported,
  }: {
    open: boolean;
    onImported: (id: string) => void;
  }) =>
    open ? (
      <div>
        import-dialog-open
        <button onClick={() => onImported("imported-id")}>simulate-import</button>
      </div>
    ) : null,
}));

import { useRouter } from "next/navigation";

import {
  archiveResumeAction,
  createResumeAction,
  duplicateResumeAction,
  listArchivedResumesAction,
  renameResumeAction,
  restoreArchivedResumeAction,
} from "@/app/actions/resume";
import {
  DashboardShell,
  type DashboardLabels,
  type DashboardResumeItem,
} from "@/components/dashboard/dashboard-shell";
import { documentText } from "@/lib/test/translations";
import { TEST_IMPORT_LABELS, TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import {
  defaultLayoutSettings,
  defaultPersonalDetails,
  defaultTextSettings,
} from "@/lib/validations/resume";

const labels: DashboardLabels = {
  locale: "en",
  upload: TEST_UPLOAD_LABELS,
  import: TEST_IMPORT_LABELS,
  title: "My resumes",
  importFromPdf: "Import from PDF",
  newResume: "New resume",
  creatingResume: "Creating…",
  editedOn: "Edited {date}",
  exportedOn: " · Exported {date}",
  duplicate: "Duplicate",
  delete: "Delete",
  renameAriaLabel: "Rename {name}",
  recentlyDeleted: "Recently deleted resumes",
  loading: "Loading…",
  nothingDeleted: "Nothing deleted in the last 30 days.",
  restoring: "Restoring…",
  restore: "Restore",
  emptyHeadline: "No resumes yet",
  emptyDescription: "Create your first resume to get started, or import one you already have.",
};

function makeResume(overrides: Partial<DashboardResumeItem> = {}): DashboardResumeItem {
  return {
    id: "r1",
    name: "My Resume",
    templateId: "minimal",
    accentColor: null,
    updatedAt: new Date("2024-01-01T00:00:00.000Z"),
    lastExportedAt: null,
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
    textSettings: defaultTextSettings,
    layoutSettings: defaultLayoutSettings,
    documentText: documentText("en"),
    ...overrides,
  };
}

const push = vi.fn();
const refresh = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useRouter).mockReturnValue({ push, refresh } as never);
  vi.mocked(listArchivedResumesAction).mockResolvedValue([]);
  vi.mocked(restoreArchivedResumeAction).mockResolvedValue(undefined);
});

describe("DashboardShell", () => {
  it("shows the empty state when there are no resumes", () => {
    render(<DashboardShell initialResumes={[]} labels={labels} />);
    expect(screen.getByText("No resumes yet")).toBeInTheDocument();
  });

  it("renders a card per resume with its name", () => {
    render(
      <DashboardShell
        initialResumes={[
          makeResume({ name: "Resume A" }),
          makeResume({ id: "r2", name: "Resume B" }),
        ]}
        labels={labels}
      />,
    );
    expect(screen.getByDisplayValue("Resume A")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Resume B")).toBeInTheDocument();
  });

  it("shows the edited/exported meta line, composed via formatMessage", () => {
    render(
      <DashboardShell
        initialResumes={[makeResume({ lastExportedAt: new Date("2024-02-01T00:00:00.000Z") })]}
        labels={labels}
      />,
    );
    expect(screen.getByText(/Edited .* · Exported/)).toBeInTheDocument();
  });

  // Spec 0013: the card date follows the UI locale, not a fixed en-US.
  it("formats the card date in the UI locale", () => {
    render(
      <DashboardShell
        initialResumes={[makeResume({ updatedAt: new Date("2024-03-15T12:00:00.000Z") })]}
        labels={{ ...labels, locale: "fr", editedOn: "Modifié le {date}" }}
      />,
    );
    expect(screen.getByText("Modifié le 15 mars")).toBeInTheDocument();
  });

  it("clicking the thumbnail navigates to the builder route", async () => {
    const { container } = render(
      <DashboardShell initialResumes={[makeResume()]} labels={labels} />,
    );
    const thumbnail = container.querySelector('[role="button"]');
    expect(thumbnail).toBeTruthy();
    await userEvent.click(thumbnail!);
    expect(push).toHaveBeenCalledWith("/builder/r1");
  });

  it("creating a resume calls the action and navigates to it", async () => {
    vi.mocked(createResumeAction).mockResolvedValue({ id: "new-id" });
    render(<DashboardShell initialResumes={[]} labels={labels} />);
    await userEvent.click(screen.getAllByRole("button", { name: "New resume" })[0]);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/builder/new-id"));
  });

  it("shows a create error without navigating", async () => {
    vi.mocked(createResumeAction).mockResolvedValue({ error: "Couldn't create a new resume." });
    render(<DashboardShell initialResumes={[]} labels={labels} />);
    await userEvent.click(screen.getAllByRole("button", { name: "New resume" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't create a new resume.");
    expect(push).not.toHaveBeenCalled();
  });

  it("hides the decorative preview thumbnail from assistive tech (ResumePreview's own h1/h3 structure would otherwise break page heading order)", () => {
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    const wrapper = screen.getByText("resume-preview").closest('[aria-hidden="true"]');
    expect(wrapper).not.toBeNull();
  });

  it("mounts an off screen card's preview only once it comes near the screen, then keeps it (spec 0012, AC-9)", () => {
    const observers: {
      callback: IntersectionObserverCallback;
      options?: IntersectionObserverInit;
    }[] = [];
    class ControlledObserver {
      constructor(
        public callback: IntersectionObserverCallback,
        public options?: IntersectionObserverInit,
      ) {
        observers.push(this);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", ControlledObserver);
    try {
      const { container } = render(
        <DashboardShell initialResumes={[makeResume()]} labels={labels} />,
      );
      const box = container.querySelector("[data-resume-thumbnail]");
      expect(box).not.toBeNull();
      expect(screen.queryByText("resume-preview")).not.toBeInTheDocument();
      expect(observers).toHaveLength(1);
      expect(observers[0].options).toEqual({ rootMargin: "100% 0px" });

      const report = (isIntersecting: boolean) =>
        act(() => {
          observers
            .at(-1)!
            .callback(
              [{ target: box!, isIntersecting } as IntersectionObserverEntry],
              observers.at(-1) as unknown as IntersectionObserver,
            );
        });

      report(false);
      expect(screen.queryByText("resume-preview")).not.toBeInTheDocument();

      report(true);
      expect(screen.getByText("resume-preview")).toBeInTheDocument();

      // Scrolled away again: the preview stays, and no new observer starts.
      report(false);
      expect(screen.getByText("resume-preview")).toBeInTheDocument();
      expect(observers).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renaming a resume calls renameResumeAction with the trimmed name", async () => {
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    const input = screen.getByDisplayValue("My Resume");
    await userEvent.clear(input);
    await userEvent.type(input, "  New Name  ");
    await userEvent.tab();
    expect(renameResumeAction).toHaveBeenCalledWith("r1", "New Name");
  });

  it("reverts the input and shows an error when the rename fails server-side", async () => {
    vi.mocked(renameResumeAction).mockResolvedValue({ error: "Name is too long." });
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    const input = screen.getByDisplayValue("My Resume");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    await userEvent.tab();
    expect(await screen.findByRole("alert")).toHaveTextContent("Name is too long.");
    expect(input).toHaveValue("My Resume");
  });

  it("does not rename when the trimmed value is empty (reverts instead)", async () => {
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    const input = screen.getByDisplayValue("My Resume");
    await userEvent.clear(input);
    await userEvent.type(input, "   ");
    await userEvent.tab();
    expect(renameResumeAction).not.toHaveBeenCalled();
    expect(input).toHaveValue("My Resume");
  });

  it("duplicating a resume calls the action and refreshes", async () => {
    vi.mocked(duplicateResumeAction).mockResolvedValue({ id: "copy-id" });
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    await userEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(duplicateResumeAction).toHaveBeenCalledWith("r1");
  });

  it("deleting a resume removes its card optimistically", async () => {
    vi.mocked(archiveResumeAction).mockResolvedValue(undefined);
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByDisplayValue("My Resume")).not.toBeInTheDocument());
  });

  it("opening the import dialog shows it", async () => {
    render(<DashboardShell initialResumes={[]} labels={labels} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Import from PDF" })[0]);
    expect(screen.getByText("import-dialog-open")).toBeInTheDocument();
  });

  it("Recently deleted panel fetches on open and shows the empty state", async () => {
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted resumes" }));
    expect(await screen.findByText("Nothing deleted in the last 30 days.")).toBeInTheDocument();
  });

  it("shows an error and refreshes when deleting fails", async () => {
    vi.mocked(archiveResumeAction).mockResolvedValue({ error: "Couldn't delete that resume." });
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't delete that resume.");
    expect(refresh).toHaveBeenCalled();
  });

  it("importing a resume closes the dialog and navigates to the new resume", async () => {
    render(<DashboardShell initialResumes={[]} labels={labels} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Import from PDF" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "simulate-import" }));
    expect(push).toHaveBeenCalledWith("/builder/imported-id");
    expect(screen.queryByText("import-dialog-open")).not.toBeInTheDocument();
  });

  it("restoring a recently-deleted resume removes it from the list and refreshes", async () => {
    vi.mocked(listArchivedResumesAction).mockResolvedValue([
      {
        id: "d1",
        name: "Deleted Resume",
        templateId: "minimal",
        updatedAt: new Date(),
        lastExportedAt: null,
      },
    ]);
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    await userEvent.click(screen.getByRole("button", { name: "Recently deleted resumes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));
    expect(restoreArchivedResumeAction).toHaveBeenCalledWith("d1");
    await waitFor(() => expect(screen.queryByText("Deleted Resume")).not.toBeInTheDocument());
    expect(refresh).toHaveBeenCalled();
  });

  it("uses a tablet-width (md) breakpoint for the 2-up card grid, not the narrower sm", () => {
    const { container } = render(
      <DashboardShell initialResumes={[makeResume()]} labels={labels} />,
    );
    const grid = container.querySelector(".grid")!;
    expect(grid).toHaveClass("md:grid-cols-2");
    expect(grid).not.toHaveClass("sm:grid-cols-2");
  });

  it("hides the header's own New-resume button below lg — MobileTabBar's + New already covers it there", () => {
    render(<DashboardShell initialResumes={[makeResume()]} labels={labels} />);
    const headerButton = screen.getByRole("button", { name: "New resume" });
    expect(headerButton).toHaveClass("hidden");
    expect(headerButton).toHaveClass("lg:inline-flex");
  });
});
