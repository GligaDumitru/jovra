// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/builder/description-field", () => ({
  DescriptionField: ({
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

import { recordDeletedEntryAction } from "@/app/actions/resume";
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
  it("puts the title and every saved item field into the server HTML before startup (spec 0012, AC-6)", () => {
    const html = renderToString(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection({
          items: [
            {
              id: "i1",
              heading: "AWS Certified",
              subheading: "Amazon",
              dateRange: "2023",
              description: "",
            },
          ],
        })}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    for (const saved of ["Certifications", "AWS Certified", "Amazon", "2023"]) {
      expect(html).toContain(`value="${saved}"`);
    }
  });

  it("renders the section title input", () => {
    render(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection()}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Section title")).toHaveValue("Certifications");
  });

  it("renders each item summarized by heading and date range", () => {
    render(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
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
        editorLoadFailedLabel="Load failed"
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
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection()}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByText("New item")).toBeInTheDocument();
  });

  it("removing the whole section calls onRemove", async () => {
    const onRemove = vi.fn();
    render(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection()}
        onValuesChange={vi.fn()}
        onRemove={onRemove}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove section" }));
    expect(onRemove).toHaveBeenCalledWith("cs1");
  });

  it("removing an item shows undo, restoring on click", async () => {
    render(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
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

  it("collapsing and expanding an item toggles its detail fields", async () => {
    render(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection({
          items: [
            { id: "i1", heading: "AWS Certified", subheading: "", dateRange: "", description: "" },
          ],
        })}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    const toggle = screen.getByRole("button", { name: "AWS Certified" });
    expect(screen.getByLabelText("Heading")).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.queryByLabelText("Heading")).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.getByLabelText("Heading")).toBeInTheDocument();
  });

  it("removing an item that isn't undone in time records a tombstone", async () => {
    vi.useFakeTimers();
    render(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection({
          items: [
            { id: "i1", heading: "AWS Certified", subheading: "", dateRange: "", description: "" },
          ],
        })}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    await act(async () => {
      screen.getByRole("button", { name: "Remove item" }).click();
    });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(recordDeletedEntryAction).toHaveBeenCalledWith(
      "custom",
      expect.objectContaining({ heading: "AWS Certified" }),
      "cs1",
      undefined,
    );
    vi.useRealTimers();
  });

  it("on mobile, Move up/down reorders items instead of showing a drag handle", async () => {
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
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection({
          items: [
            { id: "i1", heading: "AWS Certified", subheading: "", dateRange: "", description: "" },
            { id: "i2", heading: "PMP Certified", subheading: "", dateRange: "", description: "" },
          ],
        })}
        onValuesChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Drag to reorder" })).not.toBeInTheDocument();
    const summaryOf = () => screen.getAllByRole("button", { name: /Certified/ });
    expect(summaryOf()[0]).toHaveTextContent("AWS Certified");

    await userEvent.click(screen.getAllByRole("button", { name: "Move down" })[0]);

    expect(summaryOf()[0]).toHaveTextContent("PMP Certified");
    // @ts-expect-error -- test-only cleanup of a stubbed global
    delete window.matchMedia;
  });

  it("calls onValuesChange as fields are edited", async () => {
    const onValuesChange = vi.fn();
    render(
      <CustomSectionEditor
        editorLoadFailedLabel="Load failed"
        value={makeSection()}
        onValuesChange={onValuesChange}
        onRemove={vi.fn()}
      />,
    );
    await userEvent.clear(screen.getByLabelText("Section title"));
    await userEvent.type(screen.getByLabelText("Section title"), "Awards");
    expect(onValuesChange).toHaveBeenCalledWith(
      "cs1",
      expect.objectContaining({ title: "Awards" }),
    );
  });
});
