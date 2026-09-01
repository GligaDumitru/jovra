// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/builder/ai-feedback-panel", () => ({
  AiFeedbackPanel: () => <div>ai-feedback-content</div>,
}));
vi.mock("@/components/builder/keyword-gap-panel", () => ({
  KeywordGapPanel: () => <div>keyword-gap-content</div>,
}));

import { AiToolsFab } from "@/components/builder/ai-tools-fab";

describe("AiToolsFab", () => {
  it("is closed by default", () => {
    render(<AiToolsFab />);
    expect(
      screen.queryByText("AI tools", { selector: "h2, [role=heading]" }),
    ).not.toBeInTheDocument();
  });

  it("opens the dialog on click, defaulting to the feedback tab", async () => {
    render(<AiToolsFab />);
    await userEvent.click(screen.getByRole("button", { name: "AI tools" }));
    expect(screen.getByText("ai-feedback-content")).toBeInTheDocument();
  });

  it("switches to the keyword-gap tab", async () => {
    render(<AiToolsFab />);
    await userEvent.click(screen.getByRole("button", { name: "AI tools" }));
    await userEvent.click(screen.getByRole("tab", { name: "Keyword gap" }));
    expect(screen.getByRole("tab", { name: "Keyword gap" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("keeps both tool panels mounted (hidden, not unmounted) so switching tabs doesn't lose input", async () => {
    render(<AiToolsFab />);
    await userEvent.click(screen.getByRole("button", { name: "AI tools" }));
    // Both should already be in the DOM even before switching tabs.
    expect(screen.getByText("ai-feedback-content")).toBeInTheDocument();
    expect(screen.getByText("keyword-gap-content")).toBeInTheDocument();
  });

  it("hides the inactive tool panel via the hidden attribute", async () => {
    render(<AiToolsFab />);
    await userEvent.click(screen.getByRole("button", { name: "AI tools" }));
    const panels = screen.getAllByRole("tabpanel", { hidden: true });
    const keywordPanel = panels.find((p) => p.textContent === "keyword-gap-content");
    expect(keywordPanel).toHaveAttribute("hidden");
  });
});
