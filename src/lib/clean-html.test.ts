// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { cleanHtml } from "@/lib/clean-html";

// Parses both strings so serialization details (`<br>` against `<br />`)
// are not a difference, then compares the resulting markup.
function rendered(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.innerHTML;
}

describe("cleanHtml in the browser (spec 0007, AC-8)", () => {
  it("renders real Tiptap output the same, dropping only class, target and rel", () => {
    const tiptap =
      '<p>Line one<br>line two</p><pre><code class="language-js">const a = 1;</code></pre>' +
      '<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://ok.com">site</a></p>' +
      "<ul><li><p><strong>Led</strong> <em>team</em> <s>old</s> <u>new</u></p></li></ul>" +
      '<p><span style="color: #ff0000">red</span> <mark data-color="#ff0" style="background-color: #ff0; color: inherit">hl</mark></p>';
    expect(rendered(cleanHtml(tiptap))).toBe(
      rendered(
        "<p>Line one<br>line two</p><pre><code>const a = 1;</code></pre>" +
          '<p><a href="https://ok.com">site</a></p>' +
          "<ul><li><p><strong>Led</strong> <em>team</em> <s>old</s> <u>new</u></p></li></ul>" +
          '<p><span style="color:#ff0000">red</span> <mark data-color="#ff0" style="background-color:#ff0">hl</mark></p>',
      ),
    );
  });

  it("removes the AI injection string down to its safe text", () => {
    expect(cleanHtml("<p>Hi</p><img src=x onerror=alert(1)><script>x</script>")).toBe("<p>Hi</p>");
  });

  it("checks a rewritten link after the hook writes it", () => {
    expect(cleanHtml('<a href="//evil.com">x</a>')).toBe('<a href="https://evil.com">x</a>');
    // The rewrite makes it an https link to the host "javascript", which
    // runs no script; sanitize-html gives the same (see the parity test).
    expect(cleanHtml('<a href="//javascript:x">x</a>')).toBe(
      '<a href="https://javascript:x">x</a>',
    );
    // A link the hook leaves alone still meets DOMPurify's own check.
    expect(cleanHtml('<a href=" javascript:x">x</a>')).toBe("<a>x</a>");
  });

  it.each([
    ['<a href="javascript:alert(1)">x</a>', "<a>x</a>"],
    ['<a href="data:text/html,x">x</a>', "<a>x</a>"],
    ['<a href="/about">x</a>', '<a href="/about">x</a>'],
    ['<p style="color:#f00">x</p>', "<p>x</p>"],
    ['<span href="https://ok.com">x</span>', "<span>x</span>"],
    ['<span data-color="#f00">x</span>', "<span>x</span>"],
    ['<mark data-color="red">x</mark>', "<mark>x</mark>"],
    ['<mark data-color=" #FF0 ">x</mark>', '<mark data-color="#FF0">x</mark>'],
    ['<span style="position:fixed">x</span>', "<span>x</span>"],
    ['<p aria-label="x" data-x="y">x</p>', "<p>x</p>"],
  ])("cleans %j to %j", (input, expected) => {
    expect(cleanHtml(input)).toBe(expected);
  });

  it("is stable on its own output", () => {
    const once = cleanHtml('<span style="COLOR: #F00 ;">x</span><a href="//e.com">y</a>');
    expect(cleanHtml(once)).toBe(once);
  });
});
