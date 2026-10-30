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

  // The auto-fit compression levels must not flat-override the user's own
  // line-height/font-size choice — that made the Text settings panel's
  // slider and S/M/L buttons look dead on any resume long enough to need
  // compression (which is most of them), since every position rendered the
  // identical compressed value regardless of what was picked. min() lets an
  // already-compressed user value win over the auto-fit target.
  it("auto-fit compression takes the user's own line-height/font-scale into account instead of flatly overriding it", () => {
    for (const id of TEMPLATE_IDS) {
      const css = getTemplateCss(id);
      expect(css).toContain(
        '[data-fit-level="1"] { --fit-line-height: min(1.15, var(--user-line-height, 1.15)); }',
      );
      expect(css).toContain(
        '[data-fit-level="3"] { --fit-line-height: min(1.15, var(--user-line-height, 1.15)); --fit-spacing-scale: 0.75; --fit-font-scale: min(0.92, var(--user-font-scale, 0.92)); }',
      );
    }
  });

  // A skill/language row that lands on a real PDF page boundary must not
  // get its level-bar dots sliced in half by the page edge — `avoid-column`
  // alone is a no-op in that fragmentation context, only `avoid` covers
  // both the paginated preview's CSS columns and Puppeteer's native pages.
  it("protects entries and proficiency rows from being split across a real page boundary, not just a CSS column", () => {
    for (const id of TEMPLATE_IDS) {
      const css = getTemplateCss(id);
      expect(css).toContain(".entry { break-inside: avoid; }");
      expect(css).toContain(".proficiency-item { break-inside: avoid; }");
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
    // (fill='%23000000'), not a literal "#000000" string.
    expect(levelBarAfter).toContain("fill='%23000000'");
  });

  // The reference's headings and name are plain sans-serif, matching the
  // body font — not a serif contrast pair like Numeral's.
  it("Milan's section headings and link text use the gold accent color, in the body's own sans-serif", () => {
    const css = getTemplateCss("milan");
    expect(css).toContain("h1 { font-size:");
    expect(css).not.toMatch(/h1 \{[^}]*Georgia/);
    expect(css).toContain("h3 { font-size:");
    expect(css).not.toMatch(/h3 \{[^}]*Georgia/);
    expect(css).toContain("color: var(--accent-color, #b58e58);");
    expect(css).toContain(".links-list-item { display: block;");
    expect(css).not.toMatch(/\.links-list-item \{[^}]*text-decoration: underline/);
  });

  // resume-template-spec.md measures section titles, job titles, and the
  // whole sidebar's labels/skill-names as uniformly Regular (400) — the
  // only Bold text in the entire reference is an inline lead-in inside a
  // paragraph ("Technologies:"). Confirmed by zooming into
  // pdf-milan-view2.png: "Address" and its "Iasi" value share the exact
  // same stroke weight, differing only in color.
  it("Milan never bolds section headings, sidebar labels, or skill/language names — only inline description lead-ins are bold", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(/h3 \{[^}]*font-weight: 400;/);
    expect(css).toMatch(/\.detail-label \{[^}]*font-weight: 400;/);
    // No dedicated .proficiency-name rule at all — weight 400 is already
    // the shared default every other template leaves untouched.
    expect(css).not.toMatch(/\.proficiency-name \{/);
    expect(css).not.toMatch(/\.entry-title \{[^}]*font-weight: 700/);
    expect(css).not.toMatch(/\.detail-label \{[^}]*font-weight: 700/);
  });

  // Date range reads before location in the reference, but entry-location
  // precedes entry-meta in the shared markup — the order property has to
  // flip their visual sequence. The location marker is the reference's
  // own pin icon (an SVG path lifted straight from resume-template-spec.md),
  // not a plain dot or an emoji glyph — color emoji isn't guaranteed to
  // render in the Puppeteer PDF export path.
  it("Milan shows the date range before location, with the reference's own pin icon on the location", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(/\.entry-meta \{ order: 1;/);
    expect(css).toMatch(/\.entry-location \{ order: 2;/);
    const locationBefore = css.match(/\.entry-location::before \{[^}]*\}/)?.[0] ?? "";
    expect(locationBefore).toContain('background-image: url("data:image/svg+xml,');
    expect(locationBefore).toContain("viewBox='0 0 10 14'");
    expect(locationBefore).toContain("fill='%23D6D6D6'");
  });

  // Milan's own baked-in default font, self-hosted via next/font (see
  // src/lib/resume/fonts.ts) — not a user-selectable FontId, so it can
  // only show up as this CSS variable reference, never in FONT_FAMILY_CSS.
  it("Milan's base font is Lato, not the generic Helvetica/Arial stack every other template falls back to", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(/\[data-template="milan"\] \{ font-family: var\(--font-resume-lato\)/);
  });

  // Matches resume-template-spec.md's own measured defaults: 30pt/45pt
  // page margins (not a uniform 1in — the earlier "Margins & Paddings"
  // panel turned out to describe generic slider defaults, not what this
  // specific PDF actually used), 30pt between sections (36pt for the
  // header's own first gap), 15pt between a heading and its content,
  // 25pt between job/education entries, 12pt from an entry's header row
  // to its first paragraph.
  it("Milan's spacing defaults match resume-template-spec.md's measured values", () => {
    const css = getTemplateCss("milan");
    expect(css).toContain("padding: var(--margin-tb, 30pt) var(--margin-lr, 45pt);");
    expect(css).toMatch(/\.header-block \{[^}]*var\(--section-gap, 36pt\)/);
    expect(css).toMatch(/section \{ margin-top: calc\(var\(--section-gap, 30pt\)/);
    expect(css).toMatch(/h3 \{[^}]*var\(--title-gap, 15pt\)/);
    expect(css).toMatch(/\.entry \{ margin-bottom: calc\(var\(--entry-gap, 25pt\)/);
    expect(css).toMatch(/\.detail-field \{[^}]*margin-bottom: calc\(10pt/);
    expect(css).toMatch(/\.entry-desc \{[^}]*var\(--content-gap, 12pt\)/);
  });

  // The reference's rating dots (spec: 6pt diameter, 12pt pitch, 54pt
  // total width, #000000 filled / #e4e4e4 empty) are smaller and more
  // tightly packed than this template's earlier, eyeballed geometry. The
  // clip-path insets must stay percentage-based so they keep revealing
  // exactly one dot per level regardless of size.
  it("Milan's rating dots match the spec's measured geometry and colors", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(/\.level-bar \{[^}]*width: 54pt; height: 6pt/);
    expect(css).toContain("cx='3' cy='3' r='3'");
    expect(css).toContain("fill='%23e4e4e4'");
    expect(css).toMatch(
      /\.level-bar\[data-level="3"\]::after \{ clip-path: inset\(0 38.89% 0 0\); \}/,
    );
  });

  // The clip-path cut for each level must land at the midpoint between a
  // dot's center and the next one (dots sit at cx 3/15/27/39/51pt in the
  // 54pt box), not a generic 20%-per-level step — a generic step lands
  // unevenly close to a dot's edge depending on level (level 4's old 20%
  // cut left only 1.2pt of clearance past dot 4's edge, under half of
  // every other level's ~3pt), and since these are hard-edged SVG circles
  // with no gradient feather to absorb the error, that thin margin got
  // shaved by rasterization rounding — dot 4 rendered visibly flattened
  // while dots 1-3 stayed round.
  it("Milan's level-bar clip-path cuts sit at the midpoint between dots, giving every level equal clearance", () => {
    const css = getTemplateCss("milan");
    expect(css).toContain('.level-bar[data-level="1"]::after { clip-path: inset(0 83.33% 0 0); }');
    expect(css).toContain('.level-bar[data-level="2"]::after { clip-path: inset(0 61.11% 0 0); }');
    expect(css).toContain('.level-bar[data-level="3"]::after { clip-path: inset(0 38.89% 0 0); }');
    expect(css).toContain('.level-bar[data-level="4"]::after { clip-path: inset(0 16.67% 0 0); }');
    expect(css).toContain('.level-bar[data-level="5"]::after { clip-path: inset(0 0 0 0); }');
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

  // "Strong" text (name, titles, labels, dates) is pure black per the
  // spec; "body" text (headline, summary, paragraphs, sidebar values,
  // location) is a muted #5d5d5d — a single consistent gray, not the
  // several different grays this template used before.
  it("Milan uses the spec's single muted gray (#5d5d5d) for body/value text, pure black for strong text", () => {
    const css = getTemplateCss("milan");
    expect(css).toMatch(
      /\[data-template="milan"\] \{ font-family: var\(--font-resume-lato\)[^}]*color: #000000;/,
    );
    expect(css).toMatch(/\.headline \{ color: #5d5d5d;/);
    expect(css).toMatch(/\.summary \{ color: #5d5d5d;/);
    expect(css).toMatch(/\.entry-desc \{ color: #5d5d5d;/);
    expect(css).toMatch(/\.detail-value \{[^}]*color: #5d5d5d;/);
    expect(css).toMatch(/\.entry-meta \{ order: 1; font-size: [^;]+; color: #000000;/);
    expect(css).toMatch(/\.entry-location \{ order: 2;[^}]*color: #5d5d5d;/);
  });

  // .summary isn't wrapped in a <section>, so it misses the shared
  // `section { margin-top }` rule every other heading's wrapper gets —
  // without its own matching margin-top, "Profile" (main column) sits
  // flush at the top while "Details" (the sidebar's first <section>)
  // sits one section-gap lower, a visible top-Y mismatch between the two
  // columns' first headings. Confirmed by direct getBoundingClientRect()
  // measurement in a real browser: both now land at the exact same y.
  it("Milan's .summary gets its own margin-top matching the shared section rule, so Profile aligns with Details", () => {
    const css = getTemplateCss("milan");
    const sectionRule =
      css.match(/\.resume-sheet\[data-template="milan"\] section \{[^}]*\}/)?.[0] ?? "";
    const summaryRule = css.match(/\.summary \{[^}]*\}/)?.[0] ?? "";
    expect(sectionRule).toContain("margin-top: calc(var(--section-gap, 30pt)");
    expect(summaryRule).toContain("margin: calc(var(--section-gap, 30pt)");
  });

  // .summary and .entry-desc's line-height must NOT reference
  // --fit-line-height — that var always resolves to a literal value once
  // auto-fit compression is active (FIT_LEVEL_CSS's own 1.15 floor), which
  // silently overrode any line-height set here regardless of its value.
  // Routing through --user-line-height only keeps these two elements
  // readable/open-looking even on a resume that needs page-fit compression
  // elsewhere, while still letting an explicit Text-panel choice apply.
  it("Milan's Profile and description text line-height stays independent of auto-fit compression", () => {
    const css = getTemplateCss("milan");
    const summaryRule = css.match(/\.summary \{[^}]*\}/)?.[0] ?? "";
    const entryDescRule = css.match(/\.entry-desc \{ color: #5d5d5d[^}]*\}/)?.[0] ?? "";
    expect(summaryRule).toContain("line-height: var(--user-line-height, 1.6)");
    expect(summaryRule).not.toContain("--fit-line-height");
    expect(entryDescRule).toContain("line-height: var(--user-line-height, 1.6)");
    expect(entryDescRule).not.toContain("--fit-line-height");
  });

  // Every other template had the identical latent issue Milan's own fix
  // (above) addressed: .summary/.entry-desc had no line-height of their
  // own, so they inherited the template root's, which routes through
  // --fit-line-height — flattened to a literal 1.15 the moment any
  // auto-fit compression is active. Each template now keeps its own
  // already-established baseline (the same value its root rule already
  // used as a fallback) but reads it off --user-line-height instead, so
  // it's no longer silently overridden by compression.
  it("every other template's Profile/description line-height is also independent of auto-fit compression", () => {
    for (const id of TEMPLATE_IDS) {
      if (id === "milan") {
        continue; // its own dedicated test above uses a different baseline (1.6)
      }
      const css = getTemplateCss(id);
      const summaryRule = css.match(/\.summary \{ font-size: calc\(13px[^}]*\}/)?.[0];
      const entryDescRule = css.match(/\.entry-desc \{ font-size: calc\(12px[^}]*\}/)?.[0];
      expect(summaryRule, `${id}: .summary rule not found`).toBeDefined();
      expect(entryDescRule, `${id}: .entry-desc rule not found`).toBeDefined();
      expect(summaryRule).toContain("line-height: var(--user-line-height,");
      expect(summaryRule).not.toContain("--fit-line-height");
      expect(entryDescRule).toContain("line-height: var(--user-line-height,");
      expect(entryDescRule).not.toContain("--fit-line-height");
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
