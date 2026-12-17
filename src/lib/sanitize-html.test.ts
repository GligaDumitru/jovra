// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { sanitizeHtml, sanitizeHtmlFields } from "@/lib/sanitize-html";
import { BYPASS_CORPUS } from "@/lib/sanitize-html.corpus";
import { expectSafeHtml } from "@/lib/test/safe-html";

describe("sanitizeHtml", () => {
  it("keeps allowed structural tags", () => {
    expect(sanitizeHtml("<p>Hello <strong>world</strong></p>")).toBe(
      "<p>Hello <strong>world</strong></p>",
    );
  });

  it("strips disallowed tags but keeps their text content", () => {
    expect(sanitizeHtml('<div class="x">text</div>')).toBe("text");
  });

  it("strips script tags and their content entirely", () => {
    expect(sanitizeHtml("<p>safe</p><script>alert(1)</script>")).toBe("<p>safe</p>");
  });

  it("strips arbitrary attributes from otherwise-allowed tags", () => {
    expect(sanitizeHtml('<p onclick="alert(1)" style="color:red">hi</p>')).toBe("<p>hi</p>");
  });

  it("keeps an http(s) href on a link", () => {
    expect(sanitizeHtml('<a href="https://example.com">link</a>')).toBe(
      '<a href="https://example.com">link</a>',
    );
  });

  it("strips a javascript: href (XSS)", () => {
    const result = sanitizeHtml('<a href="javascript:alert(1)">link</a>');
    expect(result).not.toContain("javascript:");
  });

  it("strips a data: href", () => {
    const result = sanitizeHtml('<a href="data:text/html,<script>alert(1)</script>">link</a>');
    expect(result).not.toContain("data:");
  });

  it("keeps a mailto: href", () => {
    expect(sanitizeHtml('<a href="mailto:a@b.com">mail</a>')).toBe(
      '<a href="mailto:a@b.com">mail</a>',
    );
  });

  it("keeps a valid hex color style on span", () => {
    expect(sanitizeHtml('<span style="color:#ff0000">red</span>')).toBe(
      '<span style="color:#ff0000">red</span>',
    );
  });

  it("strips a non-color style property from span", () => {
    const result = sanitizeHtml('<span style="position:fixed;top:0">x</span>');
    expect(result).not.toContain("position");
  });

  it("keeps a valid hex background-color on mark", () => {
    expect(sanitizeHtml('<mark style="background-color:#00ff00">hl</mark>')).toBe(
      '<mark style="background-color:#00ff00">hl</mark>',
    );
  });

  it("preserves headings, lists, and blockquotes", () => {
    expect(sanitizeHtml("<h1>Title</h1><ul><li>item</li></ul><blockquote>quote</blockquote>")).toBe(
      "<h1>Title</h1><ul><li>item</li></ul><blockquote>quote</blockquote>",
    );
  });

  it("returns an empty string for empty input", () => {
    expect(sanitizeHtml("")).toBe("");
  });
});

// The five inputs no editor writes whose output changed when styles moved
// to the shared `filterStyle` (spec 0007, AC-8).
const STYLE_FIXTURES = [
  "color:#f00",
  "color: #ff0000;",
  "COLOR: #F00 ;",
  "color:#f00 !important",
  "color:#f00;color:#0f0",
  "color:red;color:#0f0",
  "color:#f00/*x*/",
  "/*;*/color:#f00",
  "color:#f00;position:fixed",
  "color:url(x)",
  "background-color:#ff0",
  "",
];

describe("sanitizeHtml styles through filterStyle (spec 0007, AC-8)", () => {
  it.each([
    ["COLOR: #F00 ;", '<span style="color:#F00">x</span>'],
    ["color:#f00 !important", "<span>x</span>"],
    ["color:#f00;color:#0f0", '<span style="color:#f00">x</span>'],
    ["color:#f00/*x*/", "<span>x</span>"],
    ["/*;*/color:#f00", "<span>x</span>"],
  ])("span style %j comes out as %j", (style, expected) => {
    expect(sanitizeHtml(`<span style="${style}">x</span>`)).toBe(expected);
  });

  it("keeps only background-color and data-color on Tiptap's highlight", () => {
    expect(
      sanitizeHtml('<mark data-color="#ff0" style="background-color:#ff0;color:inherit">x</mark>'),
    ).toBe('<mark data-color="#ff0" style="background-color:#ff0">x</mark>');
  });

  it.each([
    ['<mark data-color="red">x</mark>', "<mark>x</mark>"],
    ['<mark data-color="rgb(1,2,3)">x</mark>', "<mark>x</mark>"],
    ['<mark data-color="&quot;&gt;&lt;script&gt;x">x</mark>', "<mark>x</mark>"],
    ['<mark data-color=" #FF0 ">x</mark>', '<mark data-color="#FF0">x</mark>'],
    ['<mark data-color="#ff0">x</mark>', '<mark data-color="#ff0">x</mark>'],
  ])("keeps data-color only as hex: %j", (html, expected) => {
    expect(sanitizeHtml(html)).toBe(expected);
    expect(sanitizeHtml(expected)).toBe(expected);
  });

  // A clean stored row must come back byte for byte the same, or every
  // read logs `stored_html_changed` (spec 0004). The data-color filter
  // writes its value back in place, so attribute order never moves (AC-8).
  it.each([
    '<mark data-color="#ff0" style="background-color:#ff0">x</mark>',
    '<p><mark data-color="#ffff00" style="background-color:#ffff00">hl</mark></p>',
  ])("keeps a clean highlight unchanged, attribute order included: %j (AC-8)", (html) => {
    expect(sanitizeHtml(html)).toBe(html);
  });

  // Any other order may be rewritten once, on the save that first cleans
  // it; after that the stored form never changes on read.
  it("is stable after one pass when style comes before data-color (AC-8)", () => {
    const once = sanitizeHtml('<mark style="background-color:#ff0" data-color="#ff0">x</mark>');
    expect(sanitizeHtml(once)).toBe(once);
  });

  it("drops a bad data-color but keeps the valid style on the same mark (AC-8)", () => {
    expect(sanitizeHtml('<mark data-color="red" style="background-color:#ff0">x</mark>')).toBe(
      '<mark style="background-color:#ff0">x</mark>',
    );
  });

  it("keeps a valid data-color when the style is dropped (AC-8)", () => {
    expect(sanitizeHtml('<mark data-color="#ff0" style="position:fixed">x</mark>')).toBe(
      '<mark data-color="#ff0">x</mark>',
    );
  });

  it("drops background-color on a span", () => {
    expect(sanitizeHtml('<span style="background-color:#ff0">x</span>')).toBe("<span>x</span>");
  });

  it("leaves a span with no style attribute alone", () => {
    expect(sanitizeHtml("<span>x</span>")).toBe("<span>x</span>");
  });

  it.each(
    STYLE_FIXTURES.flatMap((style) => [
      [`span ${style}`, "span", style],
      [`mark ${style}`, "mark", style],
    ]),
  )("is idempotent on %j", (_name, tag, style) => {
    const once = sanitizeHtml(`<${tag} style="${style}">x</${tag}>`);
    expect(sanitizeHtml(once)).toBe(once);
  });
});

describe("sanitizeHtmlFields", () => {
  it("sanitizes a description without touching the other fields", () => {
    expect(
      sanitizeHtmlFields({
        id: "1",
        company: "Acme",
        description: '<img src=x onerror="alert(1)"><p>Did stuff.</p>',
      }),
    ).toEqual({ id: "1", company: "Acme", description: "<p>Did stuff.</p>" });
  });

  it("sanitizes a body field too", () => {
    expect(sanitizeHtmlFields({ body: "<script>alert(1)</script><p>hi</p>" })).toEqual({
      body: "<p>hi</p>",
    });
  });

  it("returns an entry with no HTML field unchanged", () => {
    const entry = { id: "1", name: "Go", level: null };
    expect(sanitizeHtmlFields(entry)).toBe(entry);
  });

  it("leaves a non-string description alone rather than coercing it", () => {
    const entry = { id: "1", description: { $ne: null } };
    expect(sanitizeHtmlFields(entry)).toBe(entry);
  });

  it("sanitizes every element of an array of entries", () => {
    expect(
      sanitizeHtmlFields([{ description: "<b>a</b><script>x</script>" }, { id: "2" }]),
    ).toEqual([{ description: "<b>a</b>" }, { id: "2" }]);
  });

  it("passes primitives and null through", () => {
    expect(sanitizeHtmlFields(null)).toBeNull();
    expect(sanitizeHtmlFields(undefined)).toBeUndefined();
    expect(sanitizeHtmlFields("plain")).toBe("plain");
    expect(sanitizeHtmlFields(7)).toBe(7);
  });

  it("is idempotent, so sanitizing on both write and restore is safe", () => {
    const once = sanitizeHtmlFields({ description: '<a href="https://x.test">x</a><i>y</i>' });
    expect(sanitizeHtmlFields(once)).toEqual(once);
  });
});

describe("sanitizeHtml protocol relative links (spec 0004, AC-1)", () => {
  it.each([
    ["//evil.com"],
    ["\\\\evil.com"],
    ["/\\evil.com"],
    ["  //evil.com"],
    ["\u0001//evil.com"],
    ["/\t/evil.com"],
    ["/\n\r/evil.com"],
    ["///evil.com"],
    ["&#47;&#47;evil.com"],
  ])("rewrites %j to https:// and keeps the text", (href) => {
    expect(sanitizeHtml(`<a href="${href}">Portfolio</a>`)).toBe(
      '<a href="https://evil.com">Portfolio</a>',
    );
  });

  it.each([["https://ok.com"], ["http://ok.com"], ["mailto:a@b.co"], ["/about"], ["page"]])(
    "leaves %j unchanged",
    (href) => {
      expect(sanitizeHtml(`<a href="${href}">x</a>`)).toBe(`<a href="${href}">x</a>`);
    },
  );

  it("passes an a tag with no href through untouched", () => {
    expect(sanitizeHtml("<a>x</a>")).toBe("<a>x</a>");
  });

  it("is idempotent on a rewritten link", () => {
    const once = sanitizeHtml('<a href="//evil.com">x</a>');
    expect(sanitizeHtml(once)).toBe(once);
  });
});

describe("sanitizeHtml bypass corpus (spec 0004, AC-6)", () => {
  it.each(BYPASS_CORPUS.map((payload) => [payload.name, payload.html]))(
    "%s comes out safe and stable",
    (_name, html) => {
      const once = sanitizeHtml(html);
      expectSafeHtml(new DOMParser().parseFromString(once, "text/html").body);
      expect(sanitizeHtml(once)).toBe(once);
    },
  );
});
