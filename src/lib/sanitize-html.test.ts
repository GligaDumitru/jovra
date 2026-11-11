import { describe, expect, it } from "vitest";

import { sanitizeHtml, sanitizeHtmlFields } from "@/lib/sanitize-html";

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
