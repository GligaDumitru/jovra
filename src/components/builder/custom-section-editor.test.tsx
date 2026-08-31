// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/builder/description-editor", () => ({
  DescriptionEditor: ({
    defaultValue,
    onChange,
  }: {
    defaultValue: string;
    onChange: (html: string) => void;
  }) => (
    <textarea
      aria-label="Description"
      defaultValue={defaultValue}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

import { CustomSectionEditor } from "@/components/builder/custom-section-editor";
import type { CustomSectionInput } from "@/lib/validations/resume";

function makeSection(overrides: Partial<CustomSectionInput> = {}): CustomSectionInput {
  return {
    id: "cs1",
    title: "Certifications",
    items: [],
    ...overrides,
  };
}

describe("CustomSectionEditor", () => {
  it("renders the section title input", () => {
    render(
      <CustomSectionEditor value={makeSection()} onValuesChange={vi.fn()} onRemove={vi.fn()} />,
    );
    expect(screen.getByLabelText("Section title")).toHaveValue("Certifications");
  });

  it("renders each item summarized by heading and date range", () => {
    render(
      <CustomSectionEditor
        value={makeSection({
          items: [
            {
              id: "i1",
              heading: "AWS Certified",
              subheading: "",
              dateRange: "2023",
              description: "",
            },
          ],
        })}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByText("AWS Certified · 2023")).toBeInTheDocument();
  });

  it("summarizes a blank item as 'New item'", () => {
    render(
      <CustomSectionEditor
        value={makeSection({
          items: [{ id: "i1", heading: "", subheading: "", dateRange: "", description: "" }],
        })}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByText("New item")).toBeInTheDocument();
  });

  it("adding an item appends a blank one", async () => {
    render(
      <CustomSectionEditor value={makeSection()} onValuesChange={vi.fn()} onRemove={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByText("New item")).toBeInTheDocument();
  });

  it("removing the whole section calls onRemove", async () => {
    const onRemove = vi.fn();
    render(
      <CustomSectionEditor value={makeSection()} onValuesChange={vi.fn()} onRemove={onRemove} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove section" }));
    expect(onRemove).toHaveBeenCalled();
  });

  it("removing an item shows undo, restoring on click", async () => {
    render(
      <CustomSectionEditor
        value={makeSection({
          items: [
            { id: "i1", heading: "AWS Certified", subheading: "", dateRange: "", description: "" },
          ],
        })}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove item" }));
    expect(screen.getByText("Item removed.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("AWS Certified")).toBeInTheDocument();
  });

  it("calls onValuesChange as fields are edited", async () => {
    const onValuesChange = vi.fn();
    render(
      <CustomSectionEditor
        value={makeSection()}
        onValuesChange={onValuesChange}
        onRemove={vi.fn()}
      />,
    );
    await userEvent.clear(screen.getByLabelText("Section title"));
    await userEvent.type(screen.getByLabelText("Section title"), "Awards");
    expect(onValuesChange).toHaveBeenCalledWith(expect.objectContaining({ title: "Awards" }));
  });
});
