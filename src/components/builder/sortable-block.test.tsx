// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

// useIsMobile defaults to false without a matchMedia stub (see its own
// guard) — stub it only for the mobile-specific tests below, matching
// use-is-mobile.test.ts's own stub pattern.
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

  afterEach(() => {
    // @ts-expect-error -- test-only cleanup of a stubbed global
    delete window.matchMedia;
  });

  it("keeps the drag handle on desktop even when onMoveUp/onMoveDown are provided", () => {
    stubMobile(false);
    render(
      <SortableBlock
        id="1"
        title="Experience"
        collapsed={false}
        onToggleCollapsed={vi.fn()}
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
        canMoveUp
        canMoveDown
      >
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(screen.getByRole("button", { name: "Drag to reorder" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move up" })).not.toBeInTheDocument();
  });

  it("swaps the drag handle for ↑/↓ buttons on mobile when onMoveUp/onMoveDown are provided", () => {
    stubMobile(true);
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    render(
      <SortableBlock
        id="1"
        title="Experience"
        collapsed={false}
        onToggleCollapsed={vi.fn()}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        canMoveUp={false}
        canMoveDown
      >
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(screen.queryByRole("button", { name: "Drag to reorder" })).not.toBeInTheDocument();
    const up = screen.getByRole("button", { name: "Move up" });
    const down = screen.getByRole("button", { name: "Move down" });
    expect(up).toBeDisabled();
    expect(down).not.toBeDisabled();
    down.click();
    expect(onMoveDown).toHaveBeenCalledOnce();
    expect(onMoveUp).not.toHaveBeenCalled();
  });

  it("still shows the drag handle on mobile when onMoveUp/onMoveDown aren't provided (e.g. builder-shell.tsx's own top-level sections)", () => {
    stubMobile(true);
    render(
      <SortableBlock id="1" title="Experience" collapsed={false} onToggleCollapsed={vi.fn()}>
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(screen.getByRole("button", { name: "Drag to reorder" })).toBeInTheDocument();
  });

  it("applies scrollAnchorId as the outer element's id, for MobileSectionNav to scroll to", () => {
    const { container } = render(
      <SortableBlock
        id="1"
        title="Experience"
        collapsed={false}
        onToggleCollapsed={vi.fn()}
        scrollAnchorId="section-employment"
      >
        <p>form fields</p>
      </SortableBlock>,
    );
    expect(container.querySelector("#section-employment")).toBe(container.firstElementChild);
  });
});
