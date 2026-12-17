// Strips markup down to what a reader perceives as "the text," for the
// character counter — raw HTML length would make the soft-limit
// meaningless. Regex-based rather than `DOMParser`, since these forms
// render once server-side during SSR where `DOMParser` doesn't exist.
//
// Only tag shaped runs are stripped (`<` then a letter, `/`, `!` or `?`),
// so plain text such as "cut latency to <50ms, usage >20%" in an AI bullet
// keeps its words. Text like "a <b and c>" still reads as a tag.
//
// Not a decoder to trust for HTML: entities are decoded one after another,
// so `&amp;lt;` comes out as `<` (decoded twice). Its output is only ever
// shown as text or escaped again (`plainTextToHtml`), spec 0007, AC-6.
const TAG_LIKE = /<(?:\/?[a-z]|[!?])[^>]*>/gi;

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(TAG_LIKE, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

// Turns one line of plain text (an AI bullet rewrite) into the HTML a
// description field stores: every special character escaped, wrapped in
// one paragraph. Spec 0007, AC-6.
export function plainTextToHtml(text: string): string {
  return `<p>${text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])}</p>`;
}

const RGB_COLOR = /rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/gi;

function toHexChannel(value: string): string {
  return Math.min(255, Number(value)).toString(16).padStart(2, "0");
}

// Tiptap's getHTML() writes a mark's style through `style.cssText`, and
// the browser hands colours back as `rgb(r, g, b)`, even for the hex the
// colour inputs give. The shared allowlist keeps hex colours only
// (`HEX_COLOR` in html-allowlist.ts), so this writes them back as
// `#rrggbb` before the HTML leaves the editor. The highlight's
// `data-color` gets the same rewrite: when Tiptap parses an older
// highlight that has only a `style`, it reads `data-color` from
// `style.backgroundColor`, which is `rgb(...)` too (spec 0007, AC-8). Only
// these two attributes change, read from the parsed DOM, so text that
// looks like a colour is never touched. `rgba(...)` is left as it is, and
// the server wall then drops it (accepted: no picker writes one). Browser
// only: it runs from the editor's onUpdate.
const COLOR_ATTRIBUTES = ["style", "data-color"] as const;

export function hexStyleColors(html: string): string {
  if (!/rgb\(/i.test(html)) {
    return html;
  }
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const attribute of COLOR_ATTRIBUTES) {
    for (const element of Array.from(template.content.querySelectorAll(`[${attribute}]`))) {
      const value = element.getAttribute(attribute) ?? "";
      element.setAttribute(
        attribute,
        value.replace(
          RGB_COLOR,
          (_, r, g, b) => `#${toHexChannel(r)}${toHexChannel(g)}${toHexChannel(b)}`,
        ),
      );
    }
  }
  return template.innerHTML;
}
