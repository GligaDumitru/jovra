// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));

import { cleanHtml } from "@/lib/clean-html";
import { ALLOWED_TAGS } from "@/lib/html-allowlist";
import { sanitizeHtml } from "@/lib/sanitize-html";

// Keeps the server cleaner (sanitize-html) and the browser cleaner
// (DOMPurify) in step over one allowlist (spec 0007, AC-8). Any change to
// `html-allowlist.ts`, `sanitize-html.ts` or `clean-html.ts` must pass it.

function rendered(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.innerHTML;
}

const span = (style: string) => `<span style="${style}">x</span>`;
const link = (href: string) => `<a href="${href}">x</a>`;

const SAME: [string, string][] = [
  [
    "tiptap output",
    '<p>a<br>b</p><pre><code class="language-js">c</code></pre>' +
      '<p><a target="_blank" rel="noopener" href="https://ok.com">d</a></p>',
  ],
  ["injection", "<p>Hi</p><img src=x onerror=alert(1)><script>x</script>"],
  ["javascript: link", link("javascript:alert(1)")],
  ["javascript: with a tab", link("java\tscript:alert(1)")],
  ["javascript: with a leading space", link(" javascript:alert(1)")],
  ["javascript: with an encoded newline", link("JaVa&#x0A;script:alert(1)")],
  ["data: link", link("data:text/html,x")],
  ["unknown scheme", link("foo:bar")],
  ["relative path", link("/x")],
  ["fragment", link("#x")],
  ["query", link("?q")],
  ["protocol relative", link("//evil.com")],
  ["protocol relative javascript", link("//javascript:x")],
  ["escaped protocol relative", link("\\/evil.com")],
  ["backslash protocol relative", link("/\\evil.com")],
  ["color and position", span("color:#f00;position:fixed")],
  ["uppercase and spaced", span("COLOR: #F00 ;")],
  ["important", span("color:#f00 !important")],
  ["url()", span("color:url(x)")],
  ["two valid colors", span("color:#f00;color:#0f0")],
  ["invalid then valid", span("color:red;color:#0f0")],
  ["trailing comment", span("color:#f00/*x*/")],
  ["leading comment", span("/*;*/color:#f00")],
  ["background on span", span("background-color:#ff0")],
  ["empty style", span("")],
  ["duplicate style attribute", '<span style="color:#f00" style="color:#0f0">x</span>'],
  ["uppercase tag", '<SPAN STYLE="color:#f00">x</SPAN>'],
  [
    "tiptap highlight",
    '<mark data-color="#ff0" style="background-color:#ff0;color:inherit">x</mark>',
  ],
  ["style on p", '<p style="color:#f00">x</p>'],
  ["href on span", '<span href="https://ok.com">x</span>'],
  ["data-color on span", '<span data-color="#f00">x</span>'],
  // `data-color` on `mark` is kept only as hex (`filterDataColor`); the
  // `mark` and its text stay.
  ["hostile data-color", '<mark data-color="&quot;&gt;<script>x</script>">x</mark>'],
  ["named data-color", '<mark data-color="red">x</mark>'],
  ["rgb data-color", '<mark data-color="rgb(1,2,3)">x</mark>'],
  ["spaced hex data-color", '<mark data-color=" #FF0 ">x</mark>'],
  ["onclick", '<p onclick="alert(1)">x</p>'],
  ["data-x", '<p data-x="y">x</p>'],
  ["aria-label", '<p aria-label="y">x</p>'],
];

// Accepted differences: the browser removes more, so here the test only
// checks that DOMPurify's output holds no tag outside the allowlist.
const BROWSER_STRICTER: [string, string][] = [
  ["svg", "<p>a</p><svg><text>b</text></svg>"],
  ["math", "<p>a</p><math><mi>b</mi></math>"],
  ["template", "<p>a</p><template><p>b</p></template>"],
  ["noscript", "<p>a</p><noscript><p>b</p></noscript>"],
  ["iframe", "<p>a</p><iframe>b</iframe>"],
  ["title", "<p>a</p><title>b</title>"],
];

describe("sanitizeHtml and cleanHtml parity (spec 0007, AC-8)", () => {
  it.each(SAME)("%s gives the same DOM", (_name, html) => {
    expect(rendered(cleanHtml(html))).toBe(rendered(sanitizeHtml(html)));
  });

  it.each(BROWSER_STRICTER)("%s: the browser output keeps only allowed tags", (_name, html) => {
    const template = document.createElement("template");
    template.innerHTML = cleanHtml(html);
    for (const element of template.content.querySelectorAll("*")) {
      expect(ALLOWED_TAGS).toContain(element.localName);
    }
  });
});
