// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { RemovedEntryRow } from "@/components/builder/removed-entry-row";

describe("RemovedEntryRow", () => {
  it("shows the label and calls onUndo from its Undo button", async () => {
    const onUndo = vi.fn();
    render(<RemovedEntryRow label="Link removed." onUndo={onUndo} />);
    expect(screen.getByText("Link removed.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("uses the default card for `card` and the small card for `card-sm`", () => {
    const { container, rerender } = render(<RemovedEntryRow label="x" onUndo={vi.fn()} />);
    expect(container.querySelector("[data-size]")).toHaveAttribute("data-size", "default");
    expect(screen.getByText("x")).toHaveClass("t-body");

    rerender(<RemovedEntryRow label="x" onUndo={vi.fn()} variant="card-sm" />);
    expect(container.querySelector("[data-size]")).toHaveAttribute("data-size", "sm");
    expect(screen.getByText("x")).toHaveClass("t-caption");
  });

  it("renders the dashed chip row with no card for `chip`", async () => {
    const onUndo = vi.fn();
    const { container } = render(
      <RemovedEntryRow label="Removed" onUndo={onUndo} variant="chip" />,
    );
    expect(container.querySelector("[data-size]")).toBeNull();
    expect(container.firstChild).toHaveClass("border-dashed");
    expect(container.firstChild).toHaveTextContent("RemovedUndo");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
