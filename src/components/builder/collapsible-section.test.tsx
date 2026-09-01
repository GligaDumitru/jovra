// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CollapsibleSection } from "@/components/builder/collapsible-section";

describe("CollapsibleSection", () => {
  it("shows children and description when expanded", () => {
    render(
      <CollapsibleSection
        title="Links"
        description="Add your links"
        collapsed={false}
        onToggleCollapsed={vi.fn()}
      >
        <p>child content</p>
      </CollapsibleSection>,
    );
    expect(screen.getByText("child content")).toBeInTheDocument();
    expect(screen.getByText("Add your links")).toBeInTheDocument();
  });

  it("hides children and description when collapsed", () => {
    render(
      <CollapsibleSection
        title="Links"
        description="Add your links"
        collapsed={true}
        onToggleCollapsed={vi.fn()}
      >
        <p>child content</p>
      </CollapsibleSection>,
    );
    expect(screen.queryByText("child content")).not.toBeInTheDocument();
    expect(screen.queryByText("Add your links")).not.toBeInTheDocument();
  });

  it("still shows the title while collapsed", () => {
    render(
      <CollapsibleSection title="Links" collapsed={true} onToggleCollapsed={vi.fn()}>
        <p>child content</p>
      </CollapsibleSection>,
    );
    expect(screen.getByText("Links")).toBeInTheDocument();
  });

  it("calls onToggleCollapsed when the header button is clicked", async () => {
    const onToggle = vi.fn();
    render(
      <CollapsibleSection title="Links" collapsed={false} onToggleCollapsed={onToggle}>
        <p>child</p>
      </CollapsibleSection>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Links" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("sets aria-expanded to reflect the collapsed state", () => {
    const { rerender } = render(
      <CollapsibleSection title="Links" collapsed={false} onToggleCollapsed={vi.fn()}>
        <p>child</p>
      </CollapsibleSection>,
    );
    expect(screen.getByRole("button", { name: "Links" })).toHaveAttribute("aria-expanded", "true");

    rerender(
      <CollapsibleSection title="Links" collapsed={true} onToggleCollapsed={vi.fn()}>
        <p>child</p>
      </CollapsibleSection>,
    );
    expect(screen.getByRole("button", { name: "Links" })).toHaveAttribute("aria-expanded", "false");
  });

  it("renders trailing actions as a sibling of the toggle, not nested inside it", () => {
    render(
      <CollapsibleSection
        title="Links"
        collapsed={false}
        onToggleCollapsed={vi.fn()}
        actions={<button type="button">Remove</button>}
      >
        <p>child</p>
      </CollapsibleSection>,
    );
    const removeButton = screen.getByRole("button", { name: "Remove" });
    const toggleButton = screen.getByRole("button", { name: "Links" });
    expect(removeButton).not.toBe(toggleButton);
    expect(toggleButton.contains(removeButton)).toBe(false);
  });

  it("renders a drag handle when given one", () => {
    render(
      <CollapsibleSection
        title="Links"
        collapsed={false}
        onToggleCollapsed={vi.fn()}
        dragHandle={<span data-testid="drag-handle">handle</span>}
      >
        <p>child</p>
      </CollapsibleSection>,
    );
    expect(screen.getByTestId("drag-handle")).toBeInTheDocument();
  });
});
