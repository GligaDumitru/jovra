// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@dnd-kit/sortable", () => ({
  useSortable: vi.fn(() => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => {},
    transform: null,
    transition: undefined,
    isDragging: false,
  })),
}));
vi.mock("@dnd-kit/utilities", () => ({ CSS: { Transform: { toString: () => undefined } } }));

import { useSortable } from "@dnd-kit/sortable";

import { SortableBlock } from "@/components/builder/sortable-block";

describe("SortableBlock", () => {
  it("renders the title and children", () => {
    render(
      <SortableBlock id="1" title="Experience" collapsed={false} onToggleCollapsed={vi.fn()}>
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(screen.getByText("Experience")).toBeInTheDocument();
    expect(screen.getByText("form fields")).toBeInTheDocument();
  });

  it("renders a drag handle with an accessible label", () => {
    render(
      <SortableBlock id="1" title="Experience" collapsed={false} onToggleCollapsed={vi.fn()}>
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(screen.getByRole("button", { name: "Drag to reorder" })).toBeInTheDocument();
  });

  it("hides children while collapsed (delegated to CollapsibleSection)", () => {
    render(
      <SortableBlock id="1" title="Experience" collapsed={true} onToggleCollapsed={vi.fn()}>
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(screen.queryByText("form fields")).not.toBeInTheDocument();
  });

  it("dims itself while actively being dragged", () => {
    vi.mocked(useSortable).mockReturnValueOnce({
      attributes: {},
      listeners: {},
      setNodeRef: () => {},
      transform: null,
      transition: undefined,
      isDragging: true,
    } as never);
    const { container } = render(
      <SortableBlock id="1" title="Experience" collapsed={false} onToggleCollapsed={vi.fn()}>
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(container.firstElementChild).toHaveClass("opacity-50");
  });
});
