import { expect } from "vitest";

// The checks spec 0004 makes on sanitized HTML once a browser parsed it
// (AC-6, AC-7). Structural, on the parsed DOM, never a regex over a string.

const FORBIDDEN_TAGS = [
  "script",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "base",
  "meta",
  "link",
  "style",
  "svg",
  "math",
  "template",
  "noscript",
];

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  a: ["href"],
  span: ["style"],
  mark: ["style", "data-color"],
};

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const SINGLE_HEX_STYLE = /^(?:color|background-color):#[0-9a-f]{3,8};?$/i;

// `strict` adds the attribute allowlist and the style check (AC-6). A
// rendered preview (AC-7) only gets the tag, handler and link checks.
export function expectSafeHtml(root: Element, { strict = true } = {}) {
  for (const tag of FORBIDDEN_TAGS) {
    expect(root.querySelector(tag), `<${tag}> survived`).toBeNull();
  }

  for (const element of root.querySelectorAll("*")) {
    const tag = element.tagName.toLowerCase();
    for (const { name, value } of element.attributes) {
      expect(name.toLowerCase().startsWith("on"), `${tag}[${name}] handler survived`).toBe(false);
      if (strict) {
        expect(ALLOWED_ATTRIBUTES[tag] ?? [], `${tag}[${name}] is not allowed`).toContain(name);
      }
      if (strict && name === "style") {
        expect(value.replace(/\s/g, ""), `${tag} style "${value}"`).toMatch(SINGLE_HEX_STYLE);
      }
    }
  }

  for (const link of root.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href") ?? "";
    const protocol = new URL(href, "https://jovra.test").protocol;
    expect(SAFE_PROTOCOLS.has(protocol), `href "${href}" resolves to ${protocol}`).toBe(true);
  }
}
