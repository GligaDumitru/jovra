// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// CoverLetterPreview now carries the résumé font variables on its own sheet
// (so the three families load only on routes that render a document), which
// pulls next/font into this file's import graph.
vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-resume-inter" }),
  Lora: () => ({ variable: "--font-resume-lora" }),
  Lato: () => ({ variable: "--font-resume-lato" }),
}));

import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { defaultPersonalDetails } from "@/lib/validations/resume";

describe("CoverLetterPreview", () => {
  it("shows a fallback name and no contact line when nothing is filled in", () => {
    render(
      <CoverLetterPreview
        personalDetails={defaultPersonalDetails}
        links={[]}
        body=""
        templateId="formal"
      />,
    );
    expect(screen.getByText("Your name")).toBeInTheDocument();
    expect(screen.getByText("Your cover letter will appear here.")).toBeInTheDocument();
  });

  it("joins contact details and link URLs into one contact line", () => {
    render(
      <CoverLetterPreview
        personalDetails={{
          ...defaultPersonalDetails,
          fullName: "Ana Pop",
          email: "ana@example.com",
          phone: "+40 700 000 000",
          location: "Bucharest",
        }}
        links={[{ id: "1", label: "Site", url: "https://ana.dev", type: "portfolio" }]}
        body="<p>Dear hiring manager</p>"
        templateId="modern"
      />,
    );
    expect(screen.getByText("Ana Pop")).toBeInTheDocument();
    expect(
      screen.getByText("ana@example.com · +40 700 000 000 · Bucharest · https://ana.dev"),
    ).toBeInTheDocument();
  });

  it("renders the sanitized body HTML", () => {
    const { container } = render(
      <CoverLetterPreview
        personalDetails={defaultPersonalDetails}
        links={[]}
        body="<p>Hello <strong>there</strong></p>"
        templateId="formal"
      />,
    );
    expect(container.querySelector(".body strong")).toHaveTextContent("there");
  });
});
