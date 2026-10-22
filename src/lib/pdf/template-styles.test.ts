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

  // The header band bleeds to the true page edge via negative margins
  // matching .resume-sheet's own padding — without this, "full-width"
  // would actually stop at the padding box, leaving a plain-white margin
  // around it.
  it("Banner's header band bleeds full-width via negative margins, not just a background color", () => {
    const css = getTemplateCss("banner");
    expect(css).toMatch(/margin:\s*calc\(-1 \* var\(--margin-tb/);
  });

  it("Foundry never un-hides the avatar — the photo-less counterpart to Banner", () => {
    expect(getTemplateCss("foundry")).not.toContain(".avatar:has(img)");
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

  // Council's whole brief is restraint — the only decoration allowed is one
  // rule under Employment, standing in for a timeline without becoming a
  // literal date-axis chart. The generic h3 rule must stay bare.
  it("Council's only decorative accent is a rule under the Employment heading, not a literal timeline chart", () => {
    const css = getTemplateCss("council");
    expect(css).toMatch(/\[data-section="employment"\] h3 \{[^}]*border-bottom/);
    expect(css).toMatch(
      /\.resume-sheet\[data-template="council"\] h3 \{(?![^}]*border-bottom)[^}]*\}/,
    );
  });

  // Skills/Languages are two independent sibling <section> elements in the
  // shared JSX, not a nested pair — the two-up look comes from Grid
  // auto-placement, not a wrapper only these two share.
  it("Council routes Skills and Languages into a two-up grid row while other sections span full width", () => {
    const css = getTemplateCss("council");
    expect(css).toContain("display: grid");
    expect(css).toMatch(
      /\[data-section="skills"\][^{]*\[data-section="languages"\][^{]*\{\s*grid-column: span 1/,
    );
    expect(css).toMatch(/\[data-section="employment"\][^{]*\{\s*grid-column: 1 \/ -1/);
  });

  // Confetti's decorative circles are a hard-edged flat-color background,
  // not a blurred gradient — "color 0 Rpx, transparent (R+1)px" is the
  // technique that makes a radial-gradient render as a crisp disc. Must
  // live behind the header content, not on top of it.
  it("Confetti scatters flat-color circles behind the header via a ::before pseudo-element", () => {
    const css = getTemplateCss("confetti");
    expect(css).toContain(".header-block::before");
    expect(css).toMatch(
      /radial-gradient\(circle at [\d.]+% [\d.]+%, .+? 0 \d+px, transparent \d+px\)/,
    );
    expect(css).toContain("z-index: 0");
  });

  // The whole point is a word, not a bar/dots — the level-bar slot must
  // carry real text content, and every one of the 5 levels needs its own
  // word or a resume stuck at some level would render a blank pill.
  it("Confetti spells out skill/language proficiency as a word for every level, not a bar", () => {
    const css = getTemplateCss("confetti");
    for (const level of [1, 2, 3, 4, 5]) {
      expect(css).toMatch(new RegExp(`level-bar\\[data-level="${level}"\\]::after \\{ content: "`));
    }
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

  // Milan's whole trick is reproducing a split photo/name header inside the
  // single shared header-block element: it must span both outer columns
  // and then re-declare the exact same column widths/gap internally, or
  // the avatar and name-block won't land flush with the sidebar/main
  // columns beneath them.
  it("Milan's spanning header-block re-declares the outer grid's own column widths and gap", () => {
    const css = getTemplateCss("milan");
    expect(css).toContain(
      ".header-block { grid-column: 1 / -1; display: grid; grid-template-columns: 220px 1fr; column-gap: 32px;",
    );
    expect(css).toContain(
      "grid-template-columns: 220px 1fr; grid-auto-flow: dense; column-gap: 32px;",
    );
  });

  // The reference keeps contact info in the sidebar's Details fields, not
  // a separate contact line under the name — same as Professional.
  it("Milan hides the shared .contact line", () => {
    expect(getTemplateCss("milan")).toContain(".contact { display: none; }");
  });

  // Design brief: gold accent on headings/links only, never on the
  // skill/language rating dots — those stay fixed neutral ink so they
  // read the same regardless of the user's chosen accent color.
  it("Milan's rating dots are fixed ink, not tied to --accent-color", () => {
    const css = getTemplateCss("milan");
    const levelBarAfter = css.match(/\.level-bar::after \{[^}]*\}/)?.[0] ?? "";
    expect(levelBarAfter).not.toContain("var(--accent-color");
    // The fill color is URL-encoded inside the inline SVG data-URI
    // (fill='%2318181b'), not a literal "#18181b" string.
    expect(levelBarAfter).toContain("fill='%2318181b'");
  });

  // The reference's headings and name are plain sans-serif, matching the
  // body font — not a serif contrast pair like Numeral's.
  it("Milan's section headings and link text use the gold accent color, in the body's own sans-serif", () => {
    const css = getTemplateCss("milan");
    expect(css).toContain("h1 { font-size:");
    expect(css).not.toMatch(/h1 \{[^}]*Georgia/);
    expect(css).toContain("h3 { font-size:");
    expect(css).not.toMatch(/h3 \{[^}]*Georgia/);
    expect(css).toContain("color: var(--accent-color, #bb8f4a);");
    expect(css).toContain(".links-list-item { display: block;");
    expect(css).not.toMatch(/\.links-list-item \{[^}]*text-decoration: underline/);
  });

  // Date range reads before location in the reference, but entry-location
  // precedes entry-meta in the shared markup — the order property has to
  // flip their visual sequence. The location marker is a plain CSS dot,
  // not an emoji glyph — color emoji isn't guaranteed to render in the
  // Puppeteer PDF export path.
  it("Milan shows the date range before location, with a CSS-drawn dot marker on the location", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(/\.entry-meta \{ order: 1;/);
    expect(css).toMatch(/\.entry-location \{ order: 2;/);
    expect(css).toMatch(/\.entry-location::before \{ content: ""[^}]*border-radius: 999px/);
  });

  // Milan's own baked-in default font, self-hosted via next/font (see
  // src/lib/resume/fonts.ts) — not a user-selectable FontId, so it can
  // only show up as this CSS variable reference, never in FONT_FAMILY_CSS.
  it("Milan's base font is Lato, not the generic Helvetica/Arial stack every other template falls back to", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(/\[data-template="milan"\] \{ font-family: var\(--font-resume-lato\)/);
  });

  // Matches the reference's own "Margins & Paddings" panel: 1in page
  // margins, 24pt between sections and between a heading and its content,
  // 12pt between content blocks (entries/detail-fields/skill rows), 2pt
  // inside one content block (an entry's header row to its description).
  it("Milan's spacing defaults match the reference's margins-and-paddings panel", () => {
    const css = getTemplateCss("milan");
    expect(css).toContain("padding: var(--margin-tb, 1in) var(--margin-lr, 1in);");
    expect(css).toMatch(/section \{ margin-top: calc\(var\(--section-gap, 24pt\)/);
    expect(css).toMatch(/h3 \{[^}]*var\(--title-gap, 24pt\)/);
    expect(css).toMatch(/\.entry \{ margin-bottom: calc\(var\(--entry-gap, 12pt\)/);
    expect(css).toMatch(/\.detail-field \{[^}]*var\(--entry-gap, 12pt\)/);
    expect(css).toMatch(/\.entry-desc \{[^}]*var\(--content-gap, 2pt\)/);
  });

  // The reference's rating dots are noticeably larger and denser than
  // Professional/Numeral's own — bigger radius, tighter pitch. The
  // clip-path insets must stay percentage-based (unaffected by this) so
  // they keep revealing exactly one dot per level regardless of size.
  it("Milan's rating dots are bigger and more tightly spaced than the shared Professional/Numeral pattern", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(/\.level-bar \{[^}]*width: 57px; height: 9px/);
    expect(css).toContain("cx='4.5' cy='4.5' r='4.5'");
    expect(css).toMatch(
      /\.level-bar\[data-level="3"\]::after \{ clip-path: inset\(0 40% 0 0\); \}/,
    );
  });

  // Confirmed by rendering both through the real Puppeteer PDF pipeline:
  // radial-gradient dots rasterize into a visibly blurred blob in the
  // exported PDF; an inline SVG background-image stays crisp. Must be an
  // actual background-image, not a gradient function, on both the
  // unfilled base and the filled overlay.
  it("Milan's rating dots are drawn as an inline SVG, not a radial-gradient (crisp in PDF export)", () => {
    const css = getTemplateCss("milan");
    const levelBar = css.match(/\.level-bar \{[^}]*\}/)?.[0] ?? "";
    const levelBarAfter = css.match(/\.level-bar::after \{[^}]*\}/)?.[0] ?? "";
    expect(levelBar).toContain('background-image: url("data:image/svg+xml,');
    expect(levelBarAfter).toContain('background-image: url("data:image/svg+xml,');
    expect(levelBar).not.toContain("radial-gradient");
    expect(levelBarAfter).not.toContain("radial-gradient");
  });

  // The reference's job/education titles are regular weight, not bold —
  // distinctly lighter than the bold inline labels ("Technologies:")
  // inside their own descriptions.
  it("Milan's main-column entry titles are regular weight, not bold", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(
      /(?<!\.sidebar-stack )\.entry-title \{ flex-basis: 100%; font-weight: 400;/,
    );
  });

  // The sidebar's only possible .entry is a "Hobbies" custom section — it
  // must read like a fourth proficiency row (Skills/Languages), not like
  // a main-column job title: same bold weight, same 11px size as
  // .proficiency-name.
  it("Milan's sidebar entry title (Hobbies) matches the Skills/Languages proficiency-name formatting", () => {
    const css = getTemplateCss("milan");
    const sidebarEntryTitle = css.match(/\.sidebar-stack \.entry-title \{[^}]*\}/)?.[0] ?? "";
    const proficiencyName = css.match(/\.proficiency-name \{[^}]*\}/)?.[0] ?? "";
    expect(sidebarEntryTitle).toContain("font-weight: 700;");
    expect(sidebarEntryTitle).toContain("font-size: calc(11px");
    expect(proficiencyName).toContain("font-weight: 700;");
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
