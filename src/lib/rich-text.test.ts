import { describe, expect, it } from "vitest";

import { htmlToPlainText } from "@/lib/rich-text";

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

  it("returns an empty string for empty input", () => {
    expect(htmlToPlainText("")).toBe("");
  });

  it("returns an empty string for markup with no visible text", () => {
    expect(htmlToPlainText("<p></p><br/>")).toBe("");
  });
});
