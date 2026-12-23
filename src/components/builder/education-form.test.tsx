// @vitest-environment jsdom
import { TEST_VALIDATION_LABELS } from "@/lib/test/validation-labels";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  saveEducationAction: vi.fn().mockResolvedValue(undefined),
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/builder/description-field", () => ({
  DescriptionField: ({
    id,
    defaultValue,
    onChange,
  }: {
    id: string;
    defaultValue: string;
    onChange: (html: string) => void;
  }) => (
    <textarea
      aria-label="Description"
      id={id}
      defaultValue={defaultValue}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

import { recordDeletedEntryAction } from "@/app/actions/resume";
import { EducationForm } from "@/components/builder/education-form";
import type { EducationEntryInput } from "@/lib/validations/resume";

function makeEntry(overrides: Partial<EducationEntryInput> = {}): EducationEntryInput {
  return {
    id: crypto.randomUUID(),
    school: "MIT",
    degree: "BSc",
    field: "CS",
    startDate: "2016-09",
    endDate: "2020-05",
    current: false,
    description: "",
    ...overrides,
  };
}

describe("EducationForm", () => {
  it("puts every saved field into the server HTML before startup (spec 0012, AC-6)", () => {
    const html = renderToString(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    for (const saved of ["MIT", "BSc", "CS", "2016-09", "2020-05"]) {
      expect(html).toContain(`value="${saved}"`);
    }
  });

  it("renders an entry summarized by degree/school and date range", () => {
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByText("BSc at MIT · 2016-09 – 2020-05")).toBeInTheDocument();
  });

  it("summarizes a blank entry as 'New education'", () => {
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ school: "", degree: "", startDate: "", endDate: "" })]}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByText("New education")).toBeInTheDocument();
  });

  it("adding an entry appends a blank one", async () => {
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add education" }));
    expect(screen.getByText("New education")).toBeInTheDocument();
  });

  it("disables the End field and blocks entry when 'Currently studying here' is checked", async () => {
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Currently studying here" }));
    expect(screen.getByLabelText("End")).toBeDisabled();
  });

  it("shows a validation error for an end date before the start date", async () => {
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ startDate: "2020-01", endDate: "" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("End"), "2019-01");
    await userEvent.tab();
    expect(await screen.findByText("End date can't be before the start date")).toBeInTheDocument();
  });

  it("removing an entry shows an undo option, restoring on click", async () => {
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove education entry" }));
    expect(screen.getByText("Education entry removed.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("BSc at MIT · 2016-09 – 2020-05")).toBeInTheDocument();
  });

  it("collapsing an entry hides its fields without losing typed values", async () => {
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "BSc at MIT · 2016-09 – 2020-05" }));
    expect(screen.queryByLabelText("School")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "BSc at MIT · 2016-09 – 2020-05" }));
    expect(screen.getByLabelText("School")).toHaveValue("MIT");
  });

  it("an entry that isn't undone in time records a tombstone", async () => {
    vi.useFakeTimers();
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Remove education entry" }).click();
    });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(recordDeletedEntryAction).toHaveBeenCalledWith(
      "education",
      expect.objectContaining({ school: "MIT" }),
      undefined,
      undefined,
    );
    vi.useRealTimers();
  });

  it("on mobile, Move up/down reorders entries instead of showing a drag handle", async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      media: "",
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as typeof window.matchMedia;
    render(
      <EducationForm
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[
          makeEntry({ school: "MIT", degree: "BSc" }),
          makeEntry({ school: "Stanford", degree: "MSc" }),
        ]}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Drag to reorder" })).not.toBeInTheDocument();
    const summaryOf = () => screen.getAllByRole("button", { name: /at (MIT|Stanford)/ });
    expect(summaryOf()[0]).toHaveTextContent("BSc at MIT");

    await userEvent.click(screen.getAllByRole("button", { name: "Move down" })[0]);

    expect(summaryOf()[0]).toHaveTextContent("MSc at Stanford");
    // @ts-expect-error -- test-only cleanup of a stubbed global
    delete window.matchMedia;
  });
});
