// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-resume-inter" }),
  Lora: () => ({ variable: "--font-resume-lora" }),
  Lato: () => ({ variable: "--font-resume-lato" }),
}));

import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { ResumePreview } from "@/components/builder/resume-preview";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { BYPASS_CORPUS } from "@/lib/sanitize-html.corpus";
import { expectSafeHtml } from "@/lib/test/safe-html";
import { allDocumentMessages } from "@/lib/test/translations";
import { defaultPersonalDetails } from "@/lib/validations/resume";

// The two raw HTML sinks, rendered with every bypass payload after the
// sanitizer (spec 0004, AC-7): what React actually puts in the page
// carries no forbidden tag, no handler and no unsafe link. Each payload
// follows a line of real text: many come out of the sanitizer empty, and
// an empty description is not rendered at all.

const CASES = BYPASS_CORPUS.map(
  (payload) => [payload.name, sanitizeHtml(`<p>Shipped it.</p>${payload.html}`)] as const,
);

describe("ResumePreview with the sanitized bypass corpus", () => {
  it.each(CASES)("%s renders safely in every description", (_name, html) => {
    const { container } = render(
      <ResumePreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={{ ...defaultPersonalDetails, fullName: "Ada Lovelace" }}
        links={[]}
        employment={[
          {
            id: "e1",
            company: "Acme",
            title: "Engineer",
            location: "",
            startDate: "2020-01",
            endDate: "",
            current: true,
            description: html,
          },
        ]}
        education={[
          {
            id: "d1",
            school: "Uni",
            degree: "BSc",
            field: "",
            startDate: "2016-01",
            endDate: "2019-01",
            current: false,
            description: html,
          },
        ]}
        skills={[]}
        languages={[]}
        customSections={[
          {
            id: "c1",
            title: "Talks",
            items: [
              { id: "i1", heading: "Conf", subheading: "", dateRange: "", description: html },
            ],
          },
        ]}
        sectionOrder={["employment", "education", "custom:c1"]}
        templateId="minimal"
      />,
    );

    const descriptions = container.querySelectorAll(".entry-desc");
    expect(descriptions).toHaveLength(3);
    for (const description of descriptions) {
      expectSafeHtml(description, { strict: false });
    }
  });
});

describe("CoverLetterPreview with the sanitized bypass corpus", () => {
  it.each(CASES)("%s renders safely in the body", (_name, html) => {
    const { container } = render(
      <CoverLetterPreview
        documentLanguage="en"
        documentMessages={allDocumentMessages.en}
        personalDetails={defaultPersonalDetails}
        links={[]}
        body={html}
        templateId="formal"
      />,
    );

    const body = container.querySelector(".body");
    expect(body).not.toBeNull();
    expectSafeHtml(body!, { strict: false });
  });
});
