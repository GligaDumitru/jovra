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

  // Fieldnote's whole design brief is "no photo" — the shared avatar slot
  // only ever renders visible if a template's own CSS adds an
  // `.avatar:has(img)` override rule un-hiding it; Fieldnote must never add
  // one, or a resume with a real photo would silently show it anyway.
  it("Fieldnote never un-hides the avatar, even when a photo exists", () => {
    expect(getTemplateCss("fieldnote")).not.toContain(".avatar:has(img)");
  });

  it("Signal ATS underlines each section label instead of using a fill background", () => {
    const css = getTemplateCss("signal");
    expect(css).toContain("border-bottom");
    expect(css).not.toMatch(/h3[^}]*background/);
  });

  // The numbered-circle prefix is a CSS counter on real <h3> elements, not
  // manual numbering baked into markup — it can never drift out of sync
  // with section reordering, and never touches DOM/reading order.
  it("Numeral numbers section headings via a CSS counter, not markup", () => {
    const css = getTemplateCss("numeral");
    expect(css).toContain("counter-reset: section-num");
    expect(css).toContain("counter-increment: section-num");
    expect(css).toContain("content: counter(section-num)");
  });

  it("Numeral rates skills with dots, reusing Professional's own dot technique", () => {
    const css = getTemplateCss("numeral");
    expect(css).toContain("radial-gradient");
    expect(css).toContain('[data-level="5"]');
  });

  // Full Stop's whole identity is the accent color AS the page background,
  // not a detail on top of white — this has to actually override the
  // shared DOCUMENT_BACKGROUND_CSS white default, not just sit alongside it.
  it("Full Stop's accent color is the page background, overriding the shared white default", () => {
    const css = getTemplateCss("fullstop");
    const scopedRuleIndex = css.indexOf('.resume-sheet[data-template="fullstop"] {');
    const sharedWhiteRuleIndex = css.indexOf(".resume-sheet { background: #ffffff; }");
    expect(scopedRuleIndex).toBeGreaterThan(-1);
    expect(sharedWhiteRuleIndex).toBeGreaterThan(-1);
    // Later in source + a [data-template] attribute selector both give the
    // scoped rule priority over the shared unscoped default.
    expect(scopedRuleIndex).toBeGreaterThan(sharedWhiteRuleIndex);
    expect(css).toContain("background: var(--accent-color, #8a4a2e)");
  });

  // Ledger repaints Professional's own light sidebar dark — the gradient
  // stop has to carry the dark fill, not a lighter one, or the sidebar
  // would silently render as Professional's look with different text.
  it("Ledger's sidebar background is dark, not Professional's light fill", () => {
    const css = getTemplateCss("ledger");
    expect(css).toContain("#1a1d24");
    expect(css).not.toContain("#f1f0ee");
  });

  // The square marker before each sidebar heading is Ledger's stand-in for
  // an icon — content:"" plus explicit width/height, not real icon markup.
  it("Ledger labels each heading with a CSS-drawn square marker, not text content", () => {
    const css = getTemplateCss("ledger");
    expect(css).toMatch(/h3::before \{ content: ""[^}]*width: 7px[^}]*height: 7px/);
  });

  // Atelier's whole point is a large photo hero that's always there, not a
  // slot that only appears once a real photo exists — this has to actually
  // override the shared HIDDEN_BY_DEFAULT_CSS default, not just sit
  // alongside it, the same way Essential's own always-visible avatar does.
  it("Atelier's avatar is always visible, not gated behind a real photo existing", () => {
    const css = getTemplateCss("atelier");
    expect(css).toContain(".avatar { display: flex;");
    expect(css).not.toContain(".avatar:has(img)");
  });

  // The blob is a decorative background pseudo-element, not new markup —
  // it must never appear on a real content element the DOM/reading order
  // depends on.
  it("Atelier's decorative blob is a ::before pseudo-element on the sidebar, not new markup", () => {
    const css = getTemplateCss("atelier");
    expect(css).toContain(".sidebar-stack::before");
    expect(css).toContain("60% 40% 30% 70% / 60% 30% 70% 40%");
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
