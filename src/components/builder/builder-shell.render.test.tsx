// @vitest-environment jsdom
// Spec 0010, AC-11 and AC-12: a keystroke re-renders only the section it
// was typed in. Unlike builder-shell.test.tsx, the section forms here are
// the real ones; only the panels around them, the server actions and the
// editor chunk are stubbed. That also makes it the place to check that "load
// newer" reaches each real form (spec 0014, at the end).
import { EN_EXPORT_MESSAGES } from "@/lib/test/export-messages";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock factories are hoisted above the imports, so the counters and the
// wrapper they use are hoisted too.
const { renders, memoKinds, count, countedModule } = vi.hoisted(() => {
  const renders = new Map<string, number>();
  const memoKinds = new Map<string, boolean>();
  const count = (key: string) => renders.set(key, (renders.get(key) ?? 0) + 1);

  // Wraps a real memoised form so each render of its body is counted. The
  // wrapper is memoised the same way (shallow props), so a count goes up
  // exactly when the real form would render; `memoKinds` checks that the
  // real export really is a memo. `keyOf` names the counter from props.
  function countedModule(name: string, keyOf: (props: Record<string, unknown>) => string) {
    return async (importOriginal: () => Promise<Record<string, unknown>>) => {
      const actual = await importOriginal();
      const { createElement, memo } = await import("react");
      const real = actual[name] as { $$typeof: symbol; type: ComponentType<object> };
      memoKinds.set(name, real.$$typeof === Symbol.for("react.memo"));
      const Counted = memo(function Counted(props: Record<string, unknown>) {
        count(keyOf(props));
        return createElement(real.type, props);
      });
      return { ...actual, [name]: Counted };
    };
  }

  return { renders, memoKinds, count, countedModule };
});

vi.mock(
  "@/components/builder/personal-details-form",
  countedModule("PersonalDetailsForm", () => "personal"),
);
vi.mock(
  "@/components/builder/links-form",
  countedModule("LinksForm", () => "links"),
);
vi.mock(
  "@/components/builder/employment-form",
  countedModule("EmploymentForm", () => "employment"),
);
vi.mock(
  "@/components/builder/education-form",
  countedModule("EducationForm", () => "education"),
);
vi.mock(
  "@/components/builder/skills-form",
  countedModule("SkillsForm", () => "skills"),
);
vi.mock(
  "@/components/builder/languages-form",
  countedModule("LanguagesForm", () => "languages"),
);
vi.mock(
  "@/components/builder/custom-section-editor",
  countedModule("CustomSectionEditor", (props) => `custom:${(props.value as { id: string }).id}`),
);

// The live editor, stood in by a textarea that counts its own renders
// (keyed by id, or by placeholder for a custom section item, which has no id).
// Like Tiptap, it reads its starting text once and ignores later changes to
// defaultValue, so a field left mounted on another entry keeps stale text.
vi.mock("@/components/builder/load-description-editor", async () => {
  const { createElement: h, useState } = await import("react");
  function StubEditor({
    id,
    label,
    placeholder,
    defaultValue,
    onChange,
  }: {
    id?: string;
    label?: string;
    placeholder?: string;
    defaultValue: string;
    onChange: (html: string) => void;
  }) {
    count(`editor:${id ?? placeholder ?? "?"}`);
    const [initial] = useState(defaultValue);
    return h("textarea", {
      id,
      "aria-label": label,
      placeholder,
      defaultValue: initial,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
    });
  }
  const loaded = Promise.resolve({ DescriptionEditor: StubEditor });
  return { loadDescriptionEditor: () => loaded };
});

const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => router,
}));
// One stable mock per action, so a test can read what was saved.
vi.mock("@/app/actions/resume", () => {
  const ok = () => Promise.resolve({ version: 1 });
  const actions = new Map<string | symbol, ReturnType<typeof vi.fn>>();
  return new Proxy(
    {},
    {
      has: (_target, key) => key !== "then",
      get: (_target, key) => {
        if (key === "then") return undefined;
        if (!actions.has(key)) actions.set(key, vi.fn(ok));
        return actions.get(key);
      },
    },
  );
});
vi.mock("@/app/actions/photo", () => ({ removePhotoAction: vi.fn(), uploadPhotoAction: vi.fn() }));
vi.mock("@/app/actions/ai", () => ({ rewriteBulletAction: vi.fn() }));
vi.mock("@/components/builder/builder-header-bar", () => ({ BuilderHeaderBar: () => null }));
vi.mock("@/components/builder/customize-panel", () => ({ CustomizePanel: () => null }));
vi.mock("@/components/builder/recently-deleted-panel", () => ({
  RecentlyDeletedPanel: () => null,
}));
vi.mock("@/components/builder/resume-pager", () => ({ ResumePager: () => null }));
vi.mock("@/components/builder/resume-preview", () => ({ ResumePreview: () => null }));
vi.mock("@/components/builder/share-dialog", () => ({ ShareDialog: () => null }));
vi.mock("@/components/builder/ai-tools-fab", () => ({ AiToolsFab: () => null }));

import {
  saveCustomSectionsAction,
  saveEducationAction,
  saveEmploymentAction,
  saveLanguagesAction,
  saveLinksAction,
  savePersonalDetailsAction,
  saveSkillsAction,
} from "@/app/actions/resume";
import { BuilderShell } from "@/components/builder/builder-shell";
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

const labels = new Proxy(
  {
    upload: TEST_UPLOAD_LABELS,
    validation: TEST_VALIDATION_LABELS,
    exportMessages: EN_EXPORT_MESSAGES,
    uiText: enUiText,
  },
  { get: (target, key: string) => (key in target ? target[key as keyof typeof target] : key) },
) as unknown as BuilderLabels;

const job = (id: string, company: string) => ({
  id,
  company,
  title: "Engineer",
  location: "",
  startDate: "2020-01",
  endDate: "",
  current: true,
  description: `<p>${company} work</p>`,
});
const section = (id: string, title: string) => ({
  id,
  title,
  items: [{ id: `${id}-i`, heading: "Item", subheading: "", dateRange: "", description: "" }],
});

function renderShell(employment = [job("e1", "Acme"), job("e2", "Globex")]) {
  return render(
    <BuilderShell
      resumeId="r1"
      labels={labels}
      initialName="My Resume"
      initialPersonalDetails={{ ...defaultPersonalDetails, fullName: "Ada" }}
      initialLinks={[]}
      initialEmployment={employment}
      initialEducation={[]}
      initialSkills={[]}
      initialSkillsShowLevel
      initialLanguages={[]}
      initialLanguagesShowLevel
      initialCustomSections={[section("c1", "Awards"), section("c2", "Talks")]}
      initialSectionOrder={defaultSectionOrder}
      initialTemplateId="minimal"
      initialAccentColor={null}
      initialTextSettings={defaultTextSettings}
      initialLayoutSettings={defaultLayoutSettings}
      initialDocumentLanguage="en"
      documentMessages={allDocumentMessages}
      initialShareId={null}
      initialSharingEnabled={false}
      initialSectionVersions={resolveSectionVersions(null)}
    />,
  );
}

// Lets mount effects, the editor chunk and any autosave settle, then
// starts counting from zero.
async function settle() {
  // The first test pays the cold import of the editor chunk, which can
  // pass the 1 s default when the whole suite shares the CPU.
  await waitFor(() => expect(document.getElementById("employment-1-description")).not.toBeNull(), {
    timeout: 5000,
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  renders.clear();
}

const snapshot = () => Object.fromEntries(renders);
const rendered = (key: string) => renders.get(key) ?? 0;
const editorKeys = () => [...renders.keys()].filter((key) => key.startsWith("editor:"));

beforeEach(() => {
  vi.clearAllMocks();
  renders.clear();
});

describe("BuilderShell render isolation (spec 0010, AC-11, AC-12)", () => {
  it("exports every section form as a memo", () => {
    expect(Object.fromEntries(memoKinds)).toEqual({
      PersonalDetailsForm: true,
      LinksForm: true,
      EmploymentForm: true,
      EducationForm: true,
      SkillsForm: true,
      LanguagesForm: true,
      CustomSectionEditor: true,
    });
  });

  it("typing the full name re-renders only the personal details form", async () => {
    renderShell();
    await settle();

    await userEvent.type(screen.getByLabelText("Full name"), "x");

    expect(rendered("personal")).toBeGreaterThan(0);
    const others = [
      "links",
      "employment",
      "education",
      "skills",
      "languages",
      "custom:c1",
      "custom:c2",
    ];
    expect(Object.fromEntries(others.map((key) => [key, rendered(key)]))).toEqual(
      Object.fromEntries(others.map((key) => [key, 0])),
    );
    expect(editorKeys(), JSON.stringify(snapshot())).toEqual([]);
  });

  it("typing a description re-renders only its own form and no editor", async () => {
    renderShell();
    await settle();

    await userEvent.type(document.getElementById("employment-0-description")!, "x");

    expect(rendered("employment")).toBeGreaterThan(0);
    const others = [
      "personal",
      "links",
      "education",
      "skills",
      "languages",
      "custom:c1",
      "custom:c2",
    ];
    expect(Object.fromEntries(others.map((key) => [key, rendered(key)]))).toEqual(
      Object.fromEntries(others.map((key) => [key, 0])),
    );
    expect(editorKeys(), JSON.stringify(snapshot())).toEqual([]);
  });

  it("typing a custom section title re-renders only that custom section", async () => {
    renderShell();
    await settle();

    await userEvent.type(screen.getAllByLabelText("Section title")[0], "x");

    expect(rendered("custom:c1")).toBeGreaterThan(0);
    const others = [
      "personal",
      "links",
      "employment",
      "education",
      "skills",
      "languages",
      "custom:c2",
    ];
    expect(Object.fromEntries(others.map((key) => [key, rendered(key)]))).toEqual(
      Object.fromEntries(others.map((key) => [key, 0])),
    );
    expect(editorKeys(), JSON.stringify(snapshot())).toEqual([]);
  });

  // DescriptionField's memo ignores defaultValue and onChange (AC-11), and
  // the editor reads its text only on mount. Removing the first of three
  // entries moves the third into the slot the second held, so if anything
  // around the field were keyed by position, the third entry would keep
  // the second's editor and text. Each block is keyed by its entry id.
  it("removing an entry leaves each later description showing and saving its own text", async () => {
    renderShell([job("e1", "Acme"), job("e2", "Globex"), job("e3", "Initech")]);
    await settle();

    // The entry goes once its 5 second undo window ends.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(screen.getAllByRole("button", { name: "Remove position" })[0]);
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(document.getElementById("employment-2-description")).toBeNull());
    const description = (index: number) =>
      document.getElementById(`employment-${index}-description`) as HTMLTextAreaElement;
    await waitFor(() => expect(description(1)).not.toBeNull());
    expect(description(0).value).toBe("<p>Globex work</p>");
    expect(description(1).value).toBe("<p>Initech work</p>");

    vi.mocked(saveEmploymentAction).mockClear();
    await userEvent.type(description(1), "x");

    await waitFor(
      () => {
        expect(vi.mocked(saveEmploymentAction).mock.lastCall?.[0]).toEqual([
          expect.objectContaining({ id: "e2", description: "<p>Globex work</p>" }),
          expect.objectContaining({ id: "e3", description: "<p>Initech work</p>x" }),
        ]);
      },
      { timeout: 3000 },
    );
  });
});

describe("BuilderShell after a refused save (spec 0014)", () => {
  const school = {
    id: "s1",
    school: "Newer school",
    degree: "",
    field: "",
    startDate: "2015-01",
    endDate: "",
    current: true,
    description: "",
  };
  const photo = { url: "https://blob.test/newer.jpg", pathname: "resume-photos/newer.jpg" };
  const typeInto = (find: () => HTMLElement) => () => userEvent.type(find(), "x");
  const byId = (id: string) => () => document.getElementById(id)!;
  const addNamed = (label: string) => () =>
    userEvent.type(screen.getByRole("textbox", { name: label }), "Mine{Enter}");

  type Case = {
    section: string;
    action: unknown;
    newer: unknown;
    edit: () => Promise<unknown>;
    shows: () => void;
  };
  const cases: Case[] = [
    {
      section: "Personal details",
      action: savePersonalDetailsAction,
      newer: { ...defaultPersonalDetails, fullName: "Newer name", photo },
      edit: typeInto(byId("fullName")),
      // The stored photo comes with it, though autosave never sends one.
      shows: () => {
        expect(byId("fullName")()).toHaveValue("Newer name");
        expect(document.querySelector(`img[src="${photo.url}"]`)).not.toBeNull();
      },
    },
    {
      section: "Links",
      action: saveLinksAction,
      newer: [{ id: "l1", type: "other", label: "Newer link", url: "https://newer.dev" }],
      edit: () => userEvent.click(screen.getByRole("button", { name: "Add link" })),
      shows: () => expect(byId("link-0-label")()).toHaveValue("Newer link"),
    },
    {
      section: "Experience",
      action: saveEmploymentAction,
      newer: [job("e9", "Newer company")],
      edit: typeInto(byId("employment-0-company")),
      shows: () => {
        expect(byId("employment-0-company")()).toHaveValue("Newer company");
        expect(byId("employment-1-company")()).toBeNull();
      },
    },
    {
      section: "Education",
      action: saveEducationAction,
      newer: [school],
      edit: () => userEvent.click(screen.getByRole("button", { name: "Add education" })),
      shows: () => expect(byId("education-0-school")()).toHaveValue("Newer school"),
    },
    {
      section: "Skills",
      action: saveSkillsAction,
      newer: [{ id: "k1", name: "Newer skill", level: null }],
      edit: addNamed("Skill"),
      shows: () => {
        expect(screen.getByText("Newer skill")).toBeInTheDocument();
        expect(screen.queryByText("Mine")).not.toBeInTheDocument();
      },
    },
    {
      section: "Languages",
      action: saveLanguagesAction,
      newer: [{ id: "g1", name: "Newer language", level: null }],
      edit: addNamed("Language"),
      shows: () => {
        expect(screen.getByText("Newer language")).toBeInTheDocument();
        expect(screen.queryByText("Mine")).not.toBeInTheDocument();
      },
    },
    {
      section: "Custom sections",
      action: saveCustomSectionsAction,
      newer: [section("c1", "Newer awards")],
      edit: typeInto(() => screen.getAllByLabelText("Section title")[0]),
      shows: () => {
        const titles = screen.getAllByLabelText("Section title");
        expect(titles.map((title) => (title as HTMLInputElement).value)).toEqual(["Newer awards"]);
      },
    },
  ];

  const refuse = (action: unknown, value: unknown) =>
    vi
      .mocked(action as typeof saveEmploymentAction)
      .mockResolvedValueOnce({ error: "refused", conflict: { version: 4, value } } as never);

  it.each(cases)(
    "AC-3, AC-4: $section names itself, and its form shows the newer content",
    async ({ section, action, newer, edit, shows }) => {
      refuse(action, newer);
      renderShell();
      await settle();
      await edit();

      await screen.findByText(new RegExp(`^${section}: not saved`), undefined, { timeout: 3000 });
      await userEvent.click(screen.getByRole("button", { name: "Load newer version" }));

      shows();
      expect(screen.queryByRole("button", { name: "Load newer version" })).toBeNull();
      expect(action).toHaveBeenCalledTimes(1);
    },
  );

  it("AC-2, AC-4: another section keeps saving and keeps its text", async () => {
    refuse(saveEmploymentAction, [job("e9", "Newer company")]);
    renderShell();
    await settle();
    await userEvent.type(byId("employment-0-company")(), "x");
    await screen.findByText(/^Experience: not saved/, undefined, { timeout: 3000 });

    await userEvent.type(byId("fullName")(), " Lovelace");
    await waitFor(
      () =>
        expect(savePersonalDetailsAction).toHaveBeenLastCalledWith(
          expect.objectContaining({ fullName: "Ada Lovelace" }),
          "r1",
          0,
        ),
      { timeout: 3000 },
    );
    expect(screen.getByText(/^Experience: not saved/)).toBeInTheDocument();

    await userEvent.type(byId("fullName")(), " King");
    await userEvent.click(screen.getByRole("button", { name: "Load newer version" }));
    expect(byId("employment-0-company")()).toHaveValue("Newer company");
    expect(byId("fullName")()).toHaveValue("Ada Lovelace King");
  });
});
