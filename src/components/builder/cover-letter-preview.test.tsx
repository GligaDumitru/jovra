// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { allDocumentMessages } from "@/lib/test/translations";
import { defaultPersonalDetails } from "@/lib/validations/resume";

describe("CoverLetterPreview", () => {
  it("shows a fallback name and no contact line when nothing is filled in", () => {
    render(
      <CoverLetterPreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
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
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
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
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={defaultPersonalDetails}
        links={[]}
        body="<p>Hello <strong>there</strong></p>"
        templateId="formal"
      />,
    );
    expect(container.querySelector(".body strong")).toHaveTextContent("there");
  });

  it("cleans a raw AI draft in the browser before rendering it (spec 0007, AC-8)", () => {
    const { container } = render(
      <CoverLetterPreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={defaultPersonalDetails}
        links={[]}
        body="<p>Hi</p><img src=x onerror=alert(1)><script>x</script>"
        templateId="formal"
      />,
    );
    const body = container.querySelector(".body");
    expect(body?.innerHTML).toBe("<p>Hi</p>");
    expect(body?.querySelector("img, script")).toBeNull();
  });
});
