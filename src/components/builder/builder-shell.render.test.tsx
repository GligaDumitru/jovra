// @vitest-environment jsdom
// Spec 0010, AC-11 and AC-12: a keystroke re-renders only the section it
// was typed in. Unlike builder-shell.test.tsx, the section forms here are
// the real ones; only the panels around them, the server actions and the
// editor chunk are stubbed.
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
vi.mock("@/components/builder/load-description-editor", async () => {
  const { createElement: h } = await import("react");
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
    return h("textarea", {
      id,
      "aria-label": label,
      placeholder,
      defaultValue,
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
    });
  }
  const loaded = Promise.resolve({ DescriptionEditor: StubEditor });
  return { loadDescriptionEditor: () => loaded };
});

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/actions/resume", () => {
  const ok = () => Promise.resolve({ updatedAt: null, conflict: false });
  return new Proxy({}, { get: (_target, key) => (key === "then" ? undefined : vi.fn(ok)) });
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

import { BuilderShell } from "@/components/builder/builder-shell";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { TEST_UPLOAD_LABELS } from "@/lib/test/upload-labels";
import {
  defaultLayoutSettings,
  defaultPersonalDetails,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

const labels = new Proxy(
  { upload: TEST_UPLOAD_LABELS, exportMessages: EN_EXPORT_MESSAGES },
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

function renderShell() {
  return render(
    <BuilderShell
      resumeId="r1"
      labels={labels}
      initialName="My Resume"
      initialPersonalDetails={{ ...defaultPersonalDetails, fullName: "Ada" }}
      initialLinks={[]}
      initialEmployment={[job("e1", "Acme"), job("e2", "Globex")]}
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
      initialShareId={null}
      initialSharingEnabled={false}
      initialUpdatedAt={null}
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
});
