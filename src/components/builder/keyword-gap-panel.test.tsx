// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/ai", () => ({ analyzeJobDescriptionAction: vi.fn() }));

import { analyzeJobDescriptionAction } from "@/app/actions/ai";
import { KeywordGapPanel } from "@/components/builder/keyword-gap-panel";

describe("KeywordGapPanel", () => {
  it("shows no results before analyzing", () => {
    render(<KeywordGapPanel />);
    expect(screen.queryByText("Already on your resume")).not.toBeInTheDocument();
  });

  it("calls the action with the typed job description on Analyze", async () => {
    vi.mocked(analyzeJobDescriptionAction).mockResolvedValue({
      data: { matchedKeywords: [], missingKeywords: [] },
    });
    render(<KeywordGapPanel />);
    await userEvent.type(
      screen.getByLabelText("Job description keyword gap"),
      "React and Kubernetes experience",
    );
    await userEvent.click(screen.getByRole("button", { name: "Analyze" }));
    expect(analyzeJobDescriptionAction).toHaveBeenCalledWith(
      "React and Kubernetes experience",
      undefined,
    );
  });

  it("shows matched and missing keyword chips on success", async () => {
    vi.mocked(analyzeJobDescriptionAction).mockResolvedValue({
      data: { matchedKeywords: ["React"], missingKeywords: ["Kubernetes"] },
    });
    render(<KeywordGapPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Analyze" }));
    expect(await screen.findByText("React")).toBeInTheDocument();
    expect(screen.getByText("Kubernetes")).toBeInTheDocument();
  });

  it("shows an error message on failure", async () => {
    vi.mocked(analyzeJobDescriptionAction).mockResolvedValue({
      error: "Paste a job description first.",
    });
    render(<KeywordGapPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Analyze" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Paste a job description first.");
  });

  // Spec 0007, AC-1.
  it("shows a signed out visitor a sign in link", async () => {
    vi.mocked(analyzeJobDescriptionAction).mockResolvedValue({
      error: "Sign in first.",
      signIn: true,
    });
    render(<KeywordGapPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Analyze" }));
    expect(await screen.findByRole("link", { name: "Sign in first." })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("disables the Analyze button while loading", async () => {
    vi.mocked(analyzeJobDescriptionAction).mockReturnValue(new Promise(() => {}));
    render(<KeywordGapPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Analyze" }));
    expect(await screen.findByRole("button", { name: "Analyzing…" })).toBeDisabled();
  });
});
