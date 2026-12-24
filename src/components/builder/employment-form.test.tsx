// @vitest-environment jsdom
import { TEST_VALIDATION_LABELS } from "@/lib/test/validation-labels";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  saveEmploymentAction: vi.fn().mockResolvedValue(undefined),
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/app/actions/ai", () => ({ rewriteBulletAction: vi.fn() }));
// Like the real field, the stand in passes a change on inside a
// transition (spec 0010, AC-13), so these tests run the form's handler
// the same way the builder does.
vi.mock("@/components/builder/description-field", async () => {
  const { startTransition } = await import("react");
  return {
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
        onChange={(e) => {
          const html = e.target.value;
          startTransition(() => onChange(html));
        }}
      />
    ),
  };
});

import { rewriteBulletAction } from "@/app/actions/ai";
import { recordDeletedEntryAction, saveEmploymentAction } from "@/app/actions/resume";
import { EmploymentForm } from "@/components/builder/employment-form";
import type { EmploymentEntryInput } from "@/lib/validations/resume";

function makeEntry(overrides: Partial<EmploymentEntryInput> = {}): EmploymentEntryInput {
  return {
    id: crypto.randomUUID(),
    company: "Acme",
    title: "Engineer",
    location: "",
    startDate: "2020-01",
    endDate: "2022-01",
    current: false,
    description: "",
    ...overrides,
  };
}

describe("EmploymentForm", () => {
  it("puts every saved field into the server HTML before startup (spec 0012, AC-6)", () => {
    const html = renderToString(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ location: "Berlin" })]}
        onValuesChange={vi.fn()}
      />,
    );
    for (const saved of ["Acme", "Engineer", "Berlin", "2020-01", "2022-01"]) {
      expect(html).toContain(`value="${saved}"`);
    }
  });

  it("summarizes an entry by title at company and date range", () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Engineer at Acme · 2020-01 – 2022-01")).toBeInTheDocument();
  });

  it("summarizes a blank entry as 'New position'", () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ company: "", title: "", startDate: "", endDate: "" })]}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByText("New position")).toBeInTheDocument();
  });

  it("adding a position appends a blank one", async () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add position" }));
    expect(screen.getByText("New position")).toBeInTheDocument();
  });

  it("disables End and blocks it when 'Currently working here' is checked", async () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Currently working here" }));
    expect(screen.getByLabelText("End")).toBeDisabled();
  });

  it("shows a validation error for an end date before the start date", async () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ startDate: "2020-06", endDate: "" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("End"), "2020-01");
    await userEvent.tab();
    expect(await screen.findByText("End date can't be before the start date")).toBeInTheDocument();
  });

  it("Insert example fills the description field", async () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ title: "Software Engineer", description: "" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Insert example" }));
    expect(
      (screen.getByLabelText("Description") as HTMLTextAreaElement).value.length,
    ).toBeGreaterThan(0);
  });

  it("Rewrite with AI shows a suggestion card the user can Accept", async () => {
    vi.mocked(rewriteBulletAction).mockResolvedValue({ data: "Shipped a killer feature." });
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ description: "<p>did a thing</p>" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    expect(await screen.findByText("Shipped a killer feature.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe(
      "<p>Shipped a killer feature.</p>",
    );
  });

  // Spec 0007, AC-6: the suggestion is plain text, escaped on accept.
  it("accepting a suggestion escapes it instead of parsing it as HTML", async () => {
    vi.mocked(rewriteBulletAction).mockResolvedValue({ data: "Led R&D <5%" });
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ description: "<p>did a thing</p>" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    expect(await screen.findByText("Led R&D <5%")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe(
      "<p>Led R&amp;D &lt;5%</p>",
    );
  });

  // Spec 0007, AC-1.
  it("shows a signed out visitor a sign in link", async () => {
    vi.mocked(rewriteBulletAction).mockResolvedValue({ error: "Sign in first.", signIn: true });
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    expect(await screen.findByRole("link", { name: "Sign in first." })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  // covers: spec 0013 AC-8
  it("asks for the rewrite in the resume's language", async () => {
    vi.mocked(rewriteBulletAction).mockResolvedValue({ data: "A făcut ceva." });
    render(
      <EmploymentForm
        documentLanguage="ro"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ description: "<p>did a thing</p>" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    expect(rewriteBulletAction).toHaveBeenCalledWith("did a thing", "ro");
  });

  it("shows a rewrite error inline without crashing", async () => {
    vi.mocked(rewriteBulletAction).mockResolvedValue({ error: "Couldn't reach the AI provider." });
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    expect(await screen.findByText("Couldn't reach the AI provider.")).toBeInTheDocument();
  });

  it("removing a position shows undo, restoring on click", async () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove position" }));
    expect(screen.getByText("Position removed.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Engineer at Acme · 2020-01 – 2022-01")).toBeInTheDocument();
  });

  it("collapsing and expanding a position toggles its detail fields", async () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    const toggle = screen.getByRole("button", { name: "Engineer at Acme · 2020-01 – 2022-01" });
    expect(screen.getByLabelText("Company")).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.queryByLabelText("Company")).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.getByLabelText("Company")).toBeInTheDocument();
  });

  it("editing the description dismisses a pending suggestion (spec 0010, AC-14)", async () => {
    vi.mocked(rewriteBulletAction).mockResolvedValue({ data: "Suggested text." });
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ description: "<p>x</p>" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    await screen.findByText("Suggested text.");
    await userEvent.type(screen.getByLabelText("Description"), " more");
    expect(screen.queryByText("Suggested text.")).not.toBeInTheDocument();
  });

  it("Reword calls the rewrite action again", async () => {
    vi.mocked(rewriteBulletAction)
      .mockResolvedValueOnce({ data: "First try." })
      .mockResolvedValueOnce({ data: "Second try." });
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry({ description: "<p>x</p>" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    await screen.findByText("First try.");
    await userEvent.click(screen.getByRole("button", { name: "Reword" }));
    expect(await screen.findByText("Second try.")).toBeInTheDocument();
  });

  it("autosaves edits after the debounce window", async () => {
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Company"), "!");
    await waitFor(() => expect(saveEmploymentAction).toHaveBeenCalled(), { timeout: 2000 });
  });

  // The 20,000 character HTML cap is enforced on the server only (spec
  // 0004, AC-4): the form neither blocks the field nor shows an inline
  // error, and still hands the long text to the save action.
  it("does not block or flag a description over 20,000 characters", async () => {
    vi.mocked(saveEmploymentAction).mockClear();
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    const long = `<p>${"a".repeat(20_001)}</p>`;
    const description = screen.getByLabelText("Description");
    fireEvent.change(description, { target: { value: long } });
    fireEvent.blur(description);

    await waitFor(
      () =>
        expect(saveEmploymentAction).toHaveBeenCalledWith(
          [expect.objectContaining({ description: long })],
          undefined,
          undefined,
        ),
      { timeout: 2000 },
    );
    expect(screen.queryByText(/Keep it under|too long/i)).not.toBeInTheDocument();
  });

  it("a position that isn't undone in time records a tombstone", async () => {
    vi.useFakeTimers();
    render(
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[makeEntry()]}
        onValuesChange={vi.fn()}
      />,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Remove position" }).click();
    });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(recordDeletedEntryAction).toHaveBeenCalledWith(
      "employment",
      expect.objectContaining({ company: "Acme" }),
      undefined,
      undefined,
    );
    vi.useRealTimers();
  });

  it("on mobile, Move down reorders entries via the same ↑/↓ buttons links-form.tsx uses", async () => {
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
      <EmploymentForm
        documentLanguage="en"
        editorLoadFailedLabel="Load failed"
        validationLabels={TEST_VALIDATION_LABELS}
        defaultValues={[
          makeEntry({ company: "Acme", title: "Engineer" }),
          makeEntry({ company: "Widgets Inc", title: "Manager" }),
        ]}
        onValuesChange={vi.fn()}
      />,
    );
    const summaryOf = () => screen.getAllByRole("button", { name: /at (Acme|Widgets Inc)/ });
    expect(summaryOf().map((el) => el.textContent)).toEqual([
      "Engineer at Acme · 2020-01 – 2022-01",
      "Manager at Widgets Inc · 2020-01 – 2022-01",
    ]);

    await userEvent.click(screen.getAllByRole("button", { name: "Move down" })[0]);

    expect(summaryOf().map((el) => el.textContent)).toEqual([
      "Manager at Widgets Inc · 2020-01 – 2022-01",
      "Engineer at Acme · 2020-01 – 2022-01",
    ]);
    // @ts-expect-error -- test-only cleanup of a stubbed global
    delete window.matchMedia;
  });
});
