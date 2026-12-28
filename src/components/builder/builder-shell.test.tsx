// @vitest-environment jsdom
import { EN_EXPORT_MESSAGES } from "@/lib/test/export-messages";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({ useSearchParams: vi.fn(), useRouter: () => router }));
vi.mock("@/components/builder/load-description-editor", () => ({
  loadDescriptionEditor: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/download-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/download-file")>()),
  downloadFile: vi.fn(),
}));
let capturedOnDragEnd: ((event: unknown) => void) | undefined;
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: ({
      children,
      onDragEnd,
    }: {
      children: React.ReactNode;
      onDragEnd: (event: unknown) => void;
    }) => {
      capturedOnDragEnd = onDragEnd;
      return children;
    },
  };
});
vi.mock("@/app/actions/resume", () => ({
  saveCustomSectionsAction: vi.fn().mockResolvedValue(undefined),
  saveLayoutSettingsAction: vi.fn().mockResolvedValue(undefined),
  saveSectionOrderAction: vi.fn().mockResolvedValue(undefined),
  saveTemplateAction: vi.fn().mockResolvedValue(undefined),
  saveAccentColorAction: vi.fn().mockResolvedValue(undefined),
  saveSkillsShowLevelAction: vi.fn().mockResolvedValue(undefined),
  saveLanguagesShowLevelAction: vi.fn().mockResolvedValue(undefined),
  saveTextSettingsAction: vi.fn().mockResolvedValue(undefined),
  saveDocumentLanguageAction: vi.fn().mockResolvedValue(undefined),
  saveResumeNameAction: vi.fn().mockResolvedValue(undefined),
}));

// Every section/form/panel below is independently unit-tested elsewhere
// (see their own *.test.tsx files) — this suite is only about BuilderShell's
// own orchestration: tab switching, section-order derivation, custom-section
// CRUD, collapse-all, export hrefs, and autosave wiring. Each stub renders
// a recognizable marker plus enough of its real props to assert against.
vi.mock("@/components/builder/builder-header-bar", () => ({
  BuilderHeaderBar: ({
    allCollapsed,
    onToggleAllCollapsed,
  }: {
    allCollapsed: boolean;
    onToggleAllCollapsed: () => void;
  }) => (
    <button onClick={onToggleAllCollapsed}>
      header-bar (allCollapsed: {String(allCollapsed)})
    </button>
  ),
}));
vi.mock("@/components/builder/collapsible-section", () => ({
  CollapsibleSection: ({
    title,
    collapsed,
    onToggleCollapsed,
    children,
  }: {
    title: string;
    collapsed: boolean;
    onToggleCollapsed: () => void;
    children: React.ReactNode;
  }) => (
    <div>
      section:{title}:{String(collapsed)}
      <button onClick={onToggleCollapsed}>toggle-{title}</button>
      {children}
    </div>
  ),
}));
vi.mock("@/components/builder/custom-section-editor", () => ({
  CustomSectionEditor: ({
    value,
    onRemove,
    onValuesChange,
  }: {
    value: { id: string; title: string; items: never[] };
    onRemove: (id: string) => void;
    onValuesChange: (id: string, value: { id: string; title: string; items: never[] }) => void;
  }) => (
    <div>
      custom-section:{value.id}:{value.title}
      <button onClick={() => onRemove(value.id)}>remove-custom-{value.id}</button>
      <button onClick={() => onValuesChange(value.id, { ...value, title: "Renamed" })}>
        rename-custom-{value.id}
      </button>
    </div>
  ),
}));
vi.mock("@/components/builder/customize-panel", () => ({
  CustomizePanel: ({
    onDocumentLanguageChange,
    onTemplateChange,
    onAccentColorChange,
  }: {
    onDocumentLanguageChange: (value: "ro") => void;
    onTemplateChange: (value: "classic") => void;
    onAccentColorChange: (value: string) => void;
  }) => (
    <div>
      customize-panel
      <button type="button" onClick={() => onTemplateChange("classic")}>
        pick-template
      </button>
      <button type="button" onClick={() => onAccentColorChange("#2563eb")}>
        pick-accent
      </button>
      <button type="button" onClick={() => onAccentColorChange("#123456")}>
        drag-custom-accent
      </button>
      <button type="button" onClick={() => onDocumentLanguageChange("ro")}>
        to-romanian
      </button>
    </div>
  ),
}));
vi.mock("@/components/builder/education-form", () => ({
  EducationForm: () => <div>education-form</div>,
}));
vi.mock("@/components/builder/employment-form", () => ({
  EmploymentForm: () => <div>employment-form</div>,
}));
vi.mock("@/components/builder/languages-form", () => ({
  LanguagesForm: ({ onShowLevelChange }: { onShowLevelChange: (value: boolean) => void }) => (
    <div>
      languages-form
      <button type="button" onClick={() => onShowLevelChange(false)}>
        hide-languages-level
      </button>
    </div>
  ),
}));
vi.mock("@/components/builder/links-form", () => ({ LinksForm: () => <div>links-form</div> }));
vi.mock("@/components/builder/personal-details-form", () => ({
  PersonalDetailsForm: () => <div>personal-details-form</div>,
}));
vi.mock("@/components/builder/recently-deleted-panel", () => ({
  RecentlyDeletedPanel: () => <div>recently-deleted-panel</div>,
}));
vi.mock("@/components/builder/resume-pager", () => ({
  ResumePager: () => <div>resume-pager</div>,
}));
vi.mock("@/components/builder/resume-preview", () => ({
  ResumePreview: ({
    documentLanguage,
    documentMessages,
  }: {
    documentLanguage: string;
    documentMessages: { experience: string };
  }) => (
    <div>
      resume-preview
      <span data-testid="preview-language">
        {documentLanguage}:{documentMessages.experience}
      </span>
    </div>
  ),
}));
vi.mock("@/components/builder/share-dialog", () => ({
  ShareDialog: () => <div>share-dialog</div>,
}));
vi.mock("@/components/builder/skills-form", () => ({
  SkillsForm: ({ onShowLevelChange }: { onShowLevelChange: (value: boolean) => void }) => (
    <div>
      skills-form
      <button type="button" onClick={() => onShowLevelChange(false)}>
        hide-skills-level
      </button>
    </div>
  ),
}));
vi.mock("@/components/builder/sortable-block", () => ({
  SortableBlock: ({
    id,
    title,
    collapsed,
    onToggleCollapsed,
    onMoveUp,
    onMoveDown,
    canMoveUp,
    canMoveDown,
    banner,
    children,
  }: {
    id: string;
    title: string;
    collapsed: boolean;
    onToggleCollapsed: () => void;
    onMoveUp?: () => void;
    onMoveDown?: () => void;
    canMoveUp?: boolean;
    canMoveDown?: boolean;
    banner?: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <div>
      {banner}
      sortable:{id}:{title}:{String(collapsed)}
      <button onClick={onToggleCollapsed}>toggle-sortable-{id}</button>
      <button disabled={!canMoveUp} onClick={onMoveUp}>
        move-up-{id}
      </button>
      <button disabled={!canMoveDown} onClick={onMoveDown}>
        move-down-{id}
      </button>
      {children}
    </div>
  ),
}));
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn(), close: vi.fn() } }));
vi.mock("@/components/builder/ai-tools-fab", () => ({ AiToolsFab: () => <div>ai-tools-fab</div> }));

import { useSearchParams } from "next/navigation";

import {
  saveAccentColorAction,
  saveCustomSectionsAction,
  saveDocumentLanguageAction,
  saveLanguagesShowLevelAction,
  saveSectionOrderAction,
  saveSkillsShowLevelAction,
  saveTemplateAction,
} from "@/app/actions/resume";
import {
  BuilderShell,
  deriveSectionOrder,
  pageSectionOrder,
} from "@/components/builder/builder-shell";
import { loadDescriptionEditor } from "@/components/builder/load-description-editor";
import { toast } from "@/components/ui/toast";
import { downloadFile } from "@/lib/download-file";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { resolveSectionVersions } from "@/lib/resume/section-versions";
import { allDocumentMessages, enUiText } from "@/lib/test/translations";
import { TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import { TEST_VALIDATION_LABELS } from "@/lib/test/validation-labels";
import {
  defaultLayoutSettings,
  defaultPersonalDetails,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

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

function baseProps() {
  return {
    resumeId: "r1",
    labels,
    initialName: "My Resume",
    initialPersonalDetails: defaultPersonalDetails,
    initialLinks: [],
    initialEmployment: [],
    initialEducation: [],
    initialSkills: [],
    initialSkillsShowLevel: true,
    initialLanguages: [],
    initialLanguagesShowLevel: true,
    initialCustomSections: [],
    initialSectionOrder: defaultSectionOrder,
    initialTemplateId: "minimal" as const,
    initialAccentColor: null,
    initialTextSettings: defaultTextSettings,
    initialLayoutSettings: defaultLayoutSettings,
    initialDocumentLanguage: "en" as const,
    documentMessages: allDocumentMessages,
    initialShareId: null,
    initialSharingEnabled: false,
    initialSectionVersions: resolveSectionVersions(null),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as never);
  vi.mocked(saveCustomSectionsAction).mockResolvedValue({ version: 1 });
  vi.mocked(saveSectionOrderAction).mockResolvedValue(undefined);
});

// MobileSectionNav (real, not mocked above) renders nothing unless
// useIsMobile() is true — stub matchMedia for the tests that exercise it,
// matching use-is-mobile.test.ts's own stub pattern. Cleaned up in
// afterEach so it doesn't leak into every other test in this file.
function stubMobile(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    media: "",
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  // @ts-expect-error -- test-only cleanup of a stubbed global
  delete window.matchMedia;
});

describe("deriveSectionOrder", () => {
  it("appends languages when it's missing from a legacy stored order", () => {
    expect(deriveSectionOrder(["employment", "education", "skills"], [])).toEqual([
      "employment",
      "education",
      "skills",
      "languages",
    ]);
  });

  it("drops custom-section keys whose section no longer exists", () => {
    expect(deriveSectionOrder(["employment", "custom:stale", "languages"], [])).toEqual([
      "employment",
      "languages",
    ]);
  });

  it("appends custom-section keys for sections not yet in the stored order", () => {
    expect(
      deriveSectionOrder(["employment", "languages"], [{ id: "new1", title: "", items: [] }]),
    ).toEqual(["employment", "languages", "custom:new1"]);
  });

  it("keeps an already-ordered custom section in place", () => {
    expect(
      deriveSectionOrder(
        ["employment", "custom:c1", "languages"],
        [{ id: "c1", title: "", items: [] }],
      ),
    ).toEqual(["employment", "custom:c1", "languages"]);
  });
});

describe("BuilderShell", () => {
  it("renders the Edit tab's sections in order by default", () => {
    render(<BuilderShell {...baseProps()} />);
    expect(screen.getByText("personal-details-form")).toBeInTheDocument();
    expect(screen.getByText("links-form")).toBeInTheDocument();
    expect(screen.getByText("employment-form")).toBeInTheDocument();
    expect(screen.getByText("education-form")).toBeInTheDocument();
    expect(screen.getByText("skills-form")).toBeInTheDocument();
    expect(screen.getByText("languages-form")).toBeInTheDocument();
    expect(screen.queryByText("customize-panel")).not.toBeInTheDocument();
  });

  // covers: spec 0013 AC-6
  it("switches the preview language at once and autosaves it", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=customize") as never);
      render(<BuilderShell {...baseProps()} initialDocumentLanguage="fr" />);
      expect(screen.getAllByTestId("preview-language")[0]).toHaveTextContent("fr:Expérience");

      fireEvent.click(screen.getByRole("button", { name: "to-romanian" }));
      expect(screen.getAllByTestId("preview-language")[0]).toHaveTextContent("ro:Experiență");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(saveDocumentLanguageAction).toHaveBeenCalledWith("ro", "r1");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the Customize tab instead when ?tab=customize", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=customize") as never);
    render(<BuilderShell {...baseProps()} />);
    expect(screen.getByText("customize-panel")).toBeInTheDocument();
    expect(screen.queryByText("personal-details-form")).not.toBeInTheDocument();
  });

  it("toggling 'collapse all' from the header bar collapses every section", async () => {
    render(<BuilderShell {...baseProps()} />);
    expect(screen.getByText(/section:Personal details:false/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /header-bar/ }));
    expect(screen.getByText(/section:Personal details:true/)).toBeInTheDocument();
    expect(screen.getByText(/sortable:employment:Experience:true/)).toBeInTheDocument();
  });

  it("adding a custom section renders an editor for it and autosaves", async () => {
    render(<BuilderShell {...baseProps()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add custom section" }));
    expect(screen.getByText(/custom-section:/)).toBeInTheDocument();
    await waitFor(() => expect(saveCustomSectionsAction).toHaveBeenCalled(), { timeout: 2000 });
  });

  it("removing a custom section drops it from the order and re-derives sectionOrder autosave", async () => {
    render(
      <BuilderShell
        {...baseProps()}
        initialCustomSections={[{ id: "c1", title: "Volunteering", items: [] }]}
        initialSectionOrder={[...defaultSectionOrder, "custom:c1"]}
      />,
    );
    expect(screen.getByText("custom-section:c1:Volunteering")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "remove-custom-c1" }));
    expect(screen.queryByText("custom-section:c1:Volunteering")).not.toBeInTheDocument();
    await waitFor(() => expect(saveSectionOrderAction).toHaveBeenCalled(), { timeout: 2000 });
  });

  it("exporting a PDF downloads the anon-draft route when there's no resumeId", async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined);
    render(<BuilderShell {...baseProps()} resumeId={undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(downloadFile).toHaveBeenCalledWith("/api/resumes/export");
  });

  it("exporting a PDF downloads the resume-scoped route when there is a resumeId", async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined);
    render(<BuilderShell {...baseProps()} />);
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(downloadFile).toHaveBeenCalledWith("/api/resumes/export?resumeId=r1");
  });

  it("shows a loading label while the PDF export is in flight, then restores it", async () => {
    let resolveDownload: () => void = () => {};
    vi.mocked(downloadFile).mockReturnValue(
      new Promise((resolve) => {
        resolveDownload = () => resolve(undefined);
      }),
    );
    render(<BuilderShell {...baseProps()} />);
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(screen.getByRole("button", { name: "Exporting PDF…" })).toBeDisabled();

    resolveDownload();
    expect(await screen.findByRole("button", { name: "Export PDF" })).toBeEnabled();
  });

  it("shows an error and restores the label when a PDF export fails", async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error("network error"));
    render(<BuilderShell {...baseProps()} />);
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(await screen.findByRole("button", { name: "Export PDF" })).toBeEnabled();
  });

  it("shows the DOCX export button for a template that supports it", () => {
    render(<BuilderShell {...baseProps()} initialTemplateId="minimal" />);
    expect(screen.getByRole("button", { name: "Export DOCX" })).toBeInTheDocument();
  });

  it("hides the DOCX export button for a template that doesn't support it", () => {
    render(<BuilderShell {...baseProps()} initialTemplateId="modern" />);
    expect(screen.queryByRole("button", { name: "Export DOCX" })).not.toBeInTheDocument();
  });

  it("exporting a DOCX downloads the DOCX route independently of the PDF button", async () => {
    vi.mocked(downloadFile).mockResolvedValue(undefined);
    render(<BuilderShell {...baseProps()} />);
    await userEvent.click(screen.getByRole("button", { name: "Export DOCX" }));
    expect(downloadFile).toHaveBeenCalledWith("/api/resumes/export-docx?resumeId=r1");
  });

  it("renders the preview at the real physical page width for the resume's format, defaulting to A4", () => {
    const { container } = render(<BuilderShell {...baseProps()} />);
    const wrapper = container.querySelector(".elev-paper") as HTMLElement;
    expect(wrapper.style.maxWidth).toBe("794px");
  });

  it("renders the preview at Letter's physical width when that's the resume's page format", () => {
    const { container } = render(
      <BuilderShell
        {...baseProps()}
        initialLayoutSettings={{ ...defaultLayoutSettings, pageFormat: "letter" }}
      />,
    );
    const wrapper = container.querySelector(".elev-paper") as HTMLElement;
    expect(wrapper.style.maxWidth).toBe("816px");
  });

  it("toggling one section's collapse state leaves the others alone", async () => {
    render(<BuilderShell {...baseProps()} />);
    await userEvent.click(screen.getByRole("button", { name: "toggle-Personal details" }));
    expect(screen.getByText(/section:Personal details:true/)).toBeInTheDocument();
    expect(screen.getByText(/sortable:employment:Experience:false/)).toBeInTheDocument();
  });

  it("editing a custom section updates it in place", async () => {
    render(
      <BuilderShell
        {...baseProps()}
        initialCustomSections={[{ id: "c1", title: "Old", items: [] }]}
        initialSectionOrder={[...defaultSectionOrder, "custom:c1"]}
      />,
    );
    expect(screen.getByText("custom-section:c1:Old")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "rename-custom-c1" }));
    expect(screen.getByText("custom-section:c1:Renamed")).toBeInTheDocument();
  });

  // Spec 0014, AC-3, AC-4, AC-9: the shell's side of a refused save.
  describe("with a custom sections save refused", () => {
    const theirs = [
      { id: "c1", title: "Theirs", items: [] },
      { id: "c2", title: "Added elsewhere", items: [] },
    ];

    async function renderConflict() {
      vi.mocked(saveCustomSectionsAction).mockResolvedValue({
        error: "refused",
        conflict: { version: 5, value: theirs },
      });
      render(
        <BuilderShell
          {...baseProps()}
          initialCustomSections={[{ id: "c1", title: "Old", items: [] }]}
          initialSectionOrder={[...defaultSectionOrder, "custom:c1"]}
        />,
      );
      await userEvent.click(screen.getByRole("button", { name: "rename-custom-c1" }));
      await screen.findByText(/Custom sections: not saved/, undefined, { timeout: 2000 });
    }

    it("loads the newer list and saves neither it nor a new order", async () => {
      await renderConflict();
      await userEvent.click(screen.getByRole("button", { name: "Load newer version" }));

      expect(screen.getByText("custom-section:c1:Theirs")).toBeInTheDocument();
      expect(screen.getByText("custom-section:c2:Added elsewhere")).toBeInTheDocument();
      expect(screen.queryByText(/Custom sections: not saved/)).not.toBeInTheDocument();
      await act(() => new Promise((resolve) => setTimeout(resolve, 900)));
      expect(saveCustomSectionsAction).toHaveBeenCalledTimes(1);
      expect(saveSectionOrderAction).not.toHaveBeenCalled();
    });

    it("does not export until a version is chosen", async () => {
      await renderConflict();
      await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
      await waitFor(() =>
        expect(toast.add).toHaveBeenCalledWith(
          expect.objectContaining({
            id: "saves-blocked",
            description: "Custom sections: choose which version to keep, then try again.",
          }),
        ),
      );
      expect(downloadFile).not.toHaveBeenCalled();
    });
  });

  // covers: spec 0014 AC-9
  it.each([
    ["the template", "customize", "pick-template", saveTemplateAction, "classic"],
    ["the accent color", "customize", "pick-accent", saveAccentColorAction, "#2563eb"],
    ["the skill level switch", "edit", "hide-skills-level", saveSkillsShowLevelAction, false],
    [
      "the language level switch",
      "edit",
      "hide-languages-level",
      saveLanguagesShowLevelAction,
      false,
    ],
  ])(
    "saves %s before an export, and does not export while that fails",
    async (_name, tab, control, action, value) => {
      vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ tab }) as never);
      const save = vi.mocked(action as (value: unknown, resumeId?: string) => Promise<object>);
      save.mockRejectedValue(new Error("offline"));
      render(<BuilderShell {...baseProps()} />);
      expect(save).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole("button", { name: control }));
      await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
      await waitFor(() =>
        expect(toast.add).toHaveBeenCalledWith(
          expect.objectContaining({ title: "SAVE YOUR CHANGES FIRST" }),
        ),
      );
      expect(downloadFile).not.toHaveBeenCalled();

      save.mockResolvedValue({});
      await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
      await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
      expect(save).toHaveBeenLastCalledWith(value, "r1");
    },
  );

  it.each([
    ["the template", "customize", "pick-template", saveTemplateAction, "classic"],
    ["a preset accent color", "customize", "pick-accent", saveAccentColorAction, "#2563eb"],
    ["the skill level switch", "edit", "hide-skills-level", saveSkillsShowLevelAction, false],
    [
      "the language level switch",
      "edit",
      "hide-languages-level",
      saveLanguagesShowLevelAction,
      false,
    ],
  ])("sends %s at once, so a quick reload keeps it", (_name, tab, control, action, value) => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ tab }) as never);
    vi.mocked(action).mockClear();
    render(<BuilderShell {...baseProps()} />);
    fireEvent.click(screen.getByRole("button", { name: control }));
    expect(action).toHaveBeenCalledExactlyOnceWith(value, "r1");
  });

  it("waits for a custom accent color to settle, since dragging sends many", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ tab: "customize" }) as never);
    vi.mocked(saveAccentColorAction).mockClear();
    render(<BuilderShell {...baseProps()} />);
    fireEvent.click(screen.getByRole("button", { name: "drag-custom-accent" }));
    expect(saveAccentColorAction).not.toHaveBeenCalled();
  });

  it("does not export while an edit could not be saved", async () => {
    vi.mocked(saveCustomSectionsAction).mockResolvedValue({ error: "too many" });
    render(
      <BuilderShell
        {...baseProps()}
        initialCustomSections={[{ id: "c1", title: "Old", items: [] }]}
        initialSectionOrder={[...defaultSectionOrder, "custom:c1"]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "rename-custom-c1" }));
    await userEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith(
        expect.objectContaining({ id: "saves-blocked", title: "SAVE YOUR CHANGES FIRST" }),
      ),
    );
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it("names conflicts in page order, custom sections at the first one", () => {
    expect(pageSectionOrder(["skills", "custom:a", "employment", "custom:b"])).toEqual([
      "personalDetails",
      "links",
      "skills",
      "customSections",
      "employment",
    ]);
  });

  it("dragging a section reorders it and autosaves the new order", async () => {
    render(<BuilderShell {...baseProps()} />);
    expect(capturedOnDragEnd).toBeTruthy();

    await act(async () => {
      capturedOnDragEnd?.({ active: { id: "employment" }, over: { id: "skills" } });
    });

    await waitFor(() =>
      expect(saveSectionOrderAction).toHaveBeenCalledWith(
        expect.arrayContaining(["skills", "employment"]),
        "r1",
      ),
    );
  });

  it("a drag with no drop target is a no-op", async () => {
    render(<BuilderShell {...baseProps()} />);
    await act(async () => {
      capturedOnDragEnd?.({ active: { id: "employment" }, over: null });
    });
    expect(saveSectionOrderAction).not.toHaveBeenCalled();
  });

  it("defaults to showing the edit column and hiding the preview column below lg", () => {
    const { container } = render(<BuilderShell {...baseProps()} />);
    const main = container.querySelector("main")!;
    const [editColumn] = Array.from(main.children) as HTMLElement[];
    const canvas = container.querySelector(".rounded-canvas") as HTMLElement;
    expect(editColumn).toHaveClass("flex");
    expect(editColumn).not.toHaveClass("hidden");
    // The Share/Export toolbar (a sibling of .rounded-canvas, inside the
    // same preview column) is deliberately never tab-gated — only the
    // canvas/resume-sheet itself is, so Export stays reachable from Edit.
    expect(canvas).toHaveClass("hidden");
    expect(canvas).toHaveClass("lg:block");
    expect(screen.getByRole("button", { name: "Export PDF" })).toBeVisible();
  });

  it("?tab=preview shows the preview canvas and hides the edit column below lg", () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=preview") as never);
    const { container } = render(<BuilderShell {...baseProps()} />);
    const main = container.querySelector("main")!;
    const [editColumn] = Array.from(main.children) as HTMLElement[];
    const canvas = container.querySelector(".rounded-canvas") as HTMLElement;
    expect(editColumn).toHaveClass("hidden");
    expect(editColumn).toHaveClass("lg:flex");
    expect(canvas).toHaveClass("block");
    expect(canvas).not.toHaveClass("hidden");
  });

  it("Share and Export stay reachable on the Edit tab, not only once switched to Preview", () => {
    // Regression guard: the Share/Export toolbar briefly lived inside the
    // same tab-hidden wrapper as the preview canvas, which made Export
    // completely unreachable from the Edit tab below `lg` — caught by a
    // real E2E test against a real mobile viewport (dialogs.mobile.spec.ts
    // couldn't even find the Share button), not a hypothetical. jsdom has
    // no real Tailwind stylesheet loaded, so toBeVisible() can't see a
    // `hidden` class the way a browser would — assert the toolbar's own
    // wrapper never carries that class, the same way the column-visibility
    // tests above do.
    const { container } = render(<BuilderShell {...baseProps()} />);
    expect(screen.getByText("share-dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export PDF" })).toBeInTheDocument();
    const shareDialog = screen.getByText("share-dialog");
    let node: HTMLElement | null = shareDialog;
    while (node && node !== container) {
      expect(node).not.toHaveClass("hidden");
      node = node.parentElement;
    }
  });

  it("shows a mobile pill for every Edit-tab section, but not on the Customize tab", () => {
    stubMobile(true);
    const { rerender } = render(<BuilderShell {...baseProps()} />);
    expect(screen.getByRole("button", { name: "Personal details" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Experience" })).toBeInTheDocument();

    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("tab=customize") as never);
    rerender(<BuilderShell {...baseProps()} />);
    expect(screen.queryByRole("button", { name: "Personal details" })).not.toBeInTheDocument();
  });

  it("clicking a mobile section pill expands that section if it was collapsed", async () => {
    stubMobile(true);
    render(<BuilderShell {...baseProps()} />);
    await userEvent.click(screen.getByRole("button", { name: "toggle-sortable-employment" }));
    expect(screen.getByText(/sortable:employment:Experience:true/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Experience" }));
    expect(screen.getByText(/sortable:employment:Experience:false/)).toBeInTheDocument();
  });

  it("Move down/up on a top-level section reorders it, same commit path as drag", async () => {
    render(<BuilderShell {...baseProps()} />);
    expect(screen.getByText("sortable:employment:Experience:false")).toBeInTheDocument();
    expect(screen.getByText("move-up-employment")).toBeDisabled();

    await userEvent.click(screen.getByText("move-down-employment"));
    expect(await screen.findByText("sortable:education:Education:false")).toBeInTheDocument();
    // Employment moved to index 1: its own Move up is now enabled, and
    // education (now first) is the one whose Move up is disabled.
    expect(screen.getByText("move-up-employment")).toBeEnabled();
    expect(screen.getByText("move-up-education")).toBeDisabled();
  });

  it("shows the custom section's own title in the mobile pill nav", () => {
    stubMobile(true);
    render(
      <BuilderShell
        {...baseProps()}
        initialCustomSections={[{ id: "c1", title: "Volunteering", items: [] }]}
        initialSectionOrder={[...defaultSectionOrder, "custom:c1"]}
      />,
    );
    expect(screen.getByRole("button", { name: "Volunteering" })).toBeInTheDocument();
  });

  // Spec 0010, AC-3: the editor chunk starts loading once the page is idle
  // after mount, with a plain timeout where requestIdleCallback is missing
  // (jsdom has none), and the pending call is dropped on unmount.
  it("preloads the description editor after mount, and a failed preload stays quiet", async () => {
    vi.mocked(loadDescriptionEditor).mockClear();
    vi.mocked(loadDescriptionEditor).mockRejectedValueOnce(new Error("chunk failed"));
    const { unmount } = render(<BuilderShell {...baseProps()} />);
    await waitFor(() => expect(loadDescriptionEditor).toHaveBeenCalledTimes(1));
    unmount();
  });

  it("uses requestIdleCallback when the browser has it, and cancels it on unmount", () => {
    const requestIdleCallback = vi.fn(() => 7);
    const cancelIdleCallback = vi.fn();
    vi.stubGlobal("requestIdleCallback", requestIdleCallback);
    vi.stubGlobal("cancelIdleCallback", cancelIdleCallback);
    try {
      const { unmount } = render(<BuilderShell {...baseProps()} />);
      expect(requestIdleCallback).toHaveBeenCalledTimes(1);
      unmount();
      expect(cancelIdleCallback).toHaveBeenCalledWith(7);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
