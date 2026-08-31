// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  saveEmploymentAction: vi.fn().mockResolvedValue(undefined),
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/app/actions/ai", () => ({ rewriteBulletAction: vi.fn() }));
vi.mock("@/components/builder/description-editor", () => ({
  DescriptionEditor: ({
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

import { rewriteBulletAction } from "@/app/actions/ai";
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
  it("summarizes an entry by title at company and date range", () => {
    render(<EmploymentForm defaultValues={[makeEntry()]} onValuesChange={vi.fn()} />);
    expect(screen.getByText("Engineer at Acme · 2020-01 – 2022-01")).toBeInTheDocument();
  });

  it("summarizes a blank entry as 'New position'", () => {
    render(
      <EmploymentForm
        defaultValues={[makeEntry({ company: "", title: "", startDate: "", endDate: "" })]}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByText("New position")).toBeInTheDocument();
  });

  it("adding a position appends a blank one", async () => {
    render(<EmploymentForm defaultValues={[]} onValuesChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add position" }));
    expect(screen.getByText("New position")).toBeInTheDocument();
  });

  it("disables End and blocks it when 'Currently working here' is checked", async () => {
    render(<EmploymentForm defaultValues={[makeEntry()]} onValuesChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Currently working here" }));
    expect(screen.getByLabelText("End")).toBeDisabled();
  });

  it("shows a validation error for an end date before the start date", async () => {
    render(
      <EmploymentForm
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
        defaultValues={[makeEntry({ description: "<p>did a thing</p>" })]}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    expect(await screen.findByText("Shipped a killer feature.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe(
      "Shipped a killer feature.",
    );
  });

  it("shows a rewrite error inline without crashing", async () => {
    vi.mocked(rewriteBulletAction).mockResolvedValue({ error: "Couldn't reach the AI provider." });
    render(<EmploymentForm defaultValues={[makeEntry()]} onValuesChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Rewrite with AI" }));
    expect(await screen.findByText("Couldn't reach the AI provider.")).toBeInTheDocument();
  });

  it("removing a position shows undo, restoring on click", async () => {
    render(<EmploymentForm defaultValues={[makeEntry()]} onValuesChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove position" }));
    expect(screen.getByText("Position removed.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Engineer at Acme · 2020-01 – 2022-01")).toBeInTheDocument();
  });
});
