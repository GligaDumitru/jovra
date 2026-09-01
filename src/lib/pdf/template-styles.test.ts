import { describe, expect, it } from "vitest";

import { getCoverLetterCss, getTemplateCss } from "@/lib/pdf/template-styles";
import { COVER_LETTER_TEMPLATE_IDS, TEMPLATE_IDS } from "@/lib/validations/resume";

describe("getTemplateCss", () => {
  it("produces non-empty CSS for every template", () => {
    for (const id of TEMPLATE_IDS) {
      expect(getTemplateCss(id).length).toBeGreaterThan(0);
    }
  });

  it("scopes the template's own rules to a [data-template] attribute selector, not a bare .resume-sheet", () => {
    const css = getTemplateCss("modern");
    expect(css).toContain('.resume-sheet[data-template="modern"]');
  });

  it("scopes each template to its own id, so one template's CSS doesn't leak into another's selector", () => {
    const minimalCss = getTemplateCss("minimal");
    const essentialCss = getTemplateCss("essential");
    expect(minimalCss).toContain('[data-template="minimal"]');
    expect(minimalCss).not.toContain('[data-template="essential"]');
    expect(essentialCss).toContain('[data-template="essential"]');
  });

  it("includes the shared cross-template CSS (pagination, page-break, avatar) for every template", () => {
    for (const id of TEMPLATE_IDS) {
      const css = getTemplateCss(id);
      expect(css).toContain("data-fit-level");
      expect(css).toContain("data-paginated");
    }
  });
});

describe("getCoverLetterCss", () => {
  it("produces non-empty CSS for every cover letter template", () => {
    for (const id of COVER_LETTER_TEMPLATE_IDS) {
      expect(getCoverLetterCss(id).length).toBeGreaterThan(0);
    }
  });

  it("modern uses a distinct accent color from formal", () => {
    expect(getCoverLetterCss("modern")).toContain("#2563eb");
    expect(getCoverLetterCss("formal")).not.toContain("#2563eb");
  });
});
