import { describe, expect, it } from "vitest";

import { htmlToPlainText, plainTextToHtml } from "@/lib/rich-text";

describe("htmlToPlainText", () => {
  it("strips simple tags", () => {
    expect(htmlToPlainText("<p>Hello <strong>world</strong></p>")).toBe("Hello world");
  });

  it("strips script and style blocks entirely, including their content", () => {
    expect(
      htmlToPlainText("<p>keep</p><script>alert(1)</script><style>.x{color:red}</style>"),
    ).toBe("keep");
  });

  it("decodes common HTML entities", () => {
    expect(
      htmlToPlainText("Ben&nbsp;&amp;&nbsp;Jerry&#39;s &lt;3 &quot;ice cream&quot; &gt;"),
    ).toBe('Ben & Jerry\'s <3 "ice cream" >');
  });

  it("collapses runs of whitespace produced by removed tags", () => {
    expect(htmlToPlainText("<ul><li>a</li><li>b</li></ul>")).toBe("a b");
  });

  it("trims leading and trailing whitespace", () => {
    expect(htmlToPlainText("  <p>padded</p>  ")).toBe("padded");
  });

  it("keeps a < or > that does not start a tag", () => {
    expect(htmlToPlainText("<p>under <50ms, over >20%, 1 < 2</p>")).toBe(
      "under <50ms, over >20%, 1 < 2",
    );
  });

  it("strips comments, doctype and closing tags", () => {
    expect(htmlToPlainText("<!DOCTYPE html><!-- note --><p>Hi</p><?xml x?>")).toBe("Hi");
  });

  it("returns an empty string for empty input", () => {
    expect(htmlToPlainText("")).toBe("");
  });

  it("returns an empty string for markup with no visible text", () => {
    expect(htmlToPlainText("<p></p><br/>")).toBe("");
  });
});

// Spec 0007, AC-6: an accepted AI rewrite is escaped, never parsed.
describe("plainTextToHtml", () => {
  it("escapes every special character and wraps one paragraph", () => {
    expect(plainTextToHtml("Led R&D <5%")).toBe("<p>Led R&amp;D &lt;5%</p>");
    expect(plainTextToHtml(`a > b "q" 'x'`)).toBe("<p>a &gt; b &quot;q&quot; &#39;x&#39;</p>");
  });

  it("turns markup into text", () => {
    expect(plainTextToHtml("<img src=x onerror=alert(1)>")).toBe(
      "<p>&lt;img src=x onerror=alert(1)&gt;</p>",
    );
  });

  it("round trips through htmlToPlainText", () => {
    const text = `Cut costs <5% & grew "fast"`;
    expect(htmlToPlainText(plainTextToHtml(text))).toBe(text);
  });
});

// Spec 0007, AC-6: an accepted edge. Entities are decoded one after
// another, so `&amp;lt;` is decoded twice. Safe, because the result is
// shown as text and escaped again on accept.
describe("htmlToPlainText double decode", () => {
  it("decodes &amp;lt;b&amp;gt; to <b>, and plainTextToHtml escapes it again", () => {
    const text = htmlToPlainText("&amp;lt;b&amp;gt;");
    expect(text).toBe("<b>");
    expect(plainTextToHtml(text)).toBe("<p>&lt;b&gt;</p>");
  });
});
