// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { RewriteSuggestionCard } from "@/components/builder/rewrite-suggestion-card";

describe("RewriteSuggestionCard", () => {
  it("shows the suggested text and calls onAccept", async () => {
    const onAccept = vi.fn();
    const onReword = vi.fn();
    render(
      <RewriteSuggestionCard
        text="Rewritten copy"
        onAccept={onAccept}
        onReword={onReword}
        generating={false}
      />,
    );
    expect(screen.getByText("Rewritten copy")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAccept).toHaveBeenCalled();
  });

  it("calls onReword when the reword button is clicked", async () => {
    const onReword = vi.fn();
    render(
      <RewriteSuggestionCard text="x" onAccept={vi.fn()} onReword={onReword} generating={false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reword" }));
    expect(onReword).toHaveBeenCalled();
  });

  it("disables both buttons and shows a rewording label while generating", () => {
    render(
      <RewriteSuggestionCard text="x" onAccept={vi.fn()} onReword={vi.fn()} generating={true} />,
    );
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Rewording…" })).toBeDisabled();
  });
});
