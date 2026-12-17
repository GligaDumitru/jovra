// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/ai", () => ({ critiqueResumeAction: vi.fn() }));

import { critiqueResumeAction } from "@/app/actions/ai";
import { AiFeedbackPanel } from "@/components/builder/ai-feedback-panel";

describe("AiFeedbackPanel", () => {
  it("shows a loading state while fetching", () => {
    vi.mocked(critiqueResumeAction).mockReturnValue(new Promise(() => {}));
    render(<AiFeedbackPanel />);
    expect(screen.getByText("Reviewing your resume…")).toBeInTheDocument();
  });

  it("shows the critique scores and feedback on success", async () => {
    vi.mocked(critiqueResumeAction).mockResolvedValue({
      data: {
        clarity: { score: 8, feedback: "Clear and direct." },
        impact: { score: 6, feedback: "Could quantify more." },
        length: { score: 9, feedback: "Good length." },
        suggestions: ["Quantify your impact.", "Add more keywords."],
      },
    });
    render(<AiFeedbackPanel />);
    expect(await screen.findByText("Clarity")).toBeInTheDocument();
    expect(screen.getByText("8/10")).toBeInTheDocument();
    expect(screen.getByText("Clear and direct.")).toBeInTheDocument();
    expect(screen.getByText("Quantify your impact.")).toBeInTheDocument();
  });

  it("shows an error message on failure", async () => {
    vi.mocked(critiqueResumeAction).mockResolvedValue({
      error: "Nothing to critique yet — fill in your resume first.",
    });
    render(<AiFeedbackPanel />);
    expect(
      await screen.findByText("Nothing to critique yet — fill in your resume first."),
    ).toBeInTheDocument();
  });

  // Spec 0007, AC-1.
  it("shows a signed out visitor a sign in link", async () => {
    vi.mocked(critiqueResumeAction).mockResolvedValue({ error: "Sign in first.", signIn: true });
    render(<AiFeedbackPanel />);
    expect(await screen.findByRole("link", { name: "Sign in first." })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("hides the loading state once resolved", async () => {
    vi.mocked(critiqueResumeAction).mockResolvedValue({
      data: {
        clarity: { score: 8, feedback: "x" },
        impact: { score: 6, feedback: "x" },
        length: { score: 9, feedback: "x" },
        suggestions: [],
      },
    });
    render(<AiFeedbackPanel />);
    await screen.findByText("Clarity");
    expect(screen.queryByText("Reviewing your resume…")).not.toBeInTheDocument();
  });

  it("does not render a suggestions list when there are none", async () => {
    vi.mocked(critiqueResumeAction).mockResolvedValue({
      data: {
        clarity: { score: 8, feedback: "x" },
        impact: { score: 6, feedback: "x" },
        length: { score: 9, feedback: "x" },
        suggestions: [],
      },
    });
    render(<AiFeedbackPanel />);
    await screen.findByText("Clarity");
    expect(screen.queryByText("Suggestions")).not.toBeInTheDocument();
  });
});
