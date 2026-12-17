// The one HTML allowlist (spec 0007, AC-8), read by both cleaners: the
// server's `sanitize-html` in `sanitize-html.ts` and the browser's
// DOMPurify in `clean-html.ts`. Plain data and pure functions only: no
// imports and no "server-only", so the browser bundle can load it.
// `clean-html.parity.test.ts` keeps the two cleaners in step; any change
// here must pass it.

// Every node the cover letter editor's StarterKit can produce. None of
// these tags keeps an attribute.
const BLOCK_AND_INLINE_TAGS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "s",
  "u",
  "code",
  "pre",
  "blockquote",
  "hr",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
] as const;

// `a`, `span` and `mark` are what DescriptionEditor's extra extensions
// add; they are the only tags that keep attributes.
export const ALLOWED_TAGS: readonly string[] = [...BLOCK_AND_INLINE_TAGS, "a", "span", "mark"];

export const ALLOWED_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  a: ["href"],
  span: ["style"],
  mark: ["style", "data-color"],
};

export const ALLOWED_SCHEMES: readonly string[] = ["http", "https", "mailto"];

// Hex colors only. In the browser Tiptap writes `rgb(...)`; the editor turns
// that back into hex before saving (`hexStyleColors` in rich-text.ts).
// No `g` or `y` flag, so `.test` keeps no state between calls.
export const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;

// The one style property each tag may carry, and its value rule.
export const ALLOWED_STYLES: Readonly<Record<string, Readonly<Record<string, RegExp>>>> = {
  span: { color: HEX_COLOR },
  mark: { "background-color": HEX_COLOR },
};

// A protocol relative link (`//evil.com`) inherits the page's scheme and
// sends a visitor to another host by surprise. Browsers read any mix of
// `/` and `\` as the start of one, skip leading whitespace and control
// characters, and drop tabs and newlines inside a URL, so the match allows
// all of those (spec 0004, AC-1).
const PROTOCOL_RELATIVE = /^[\s\u0000-\u001f]*[\\/][\t\n\r]*[\\/]/;
// The whole leading run that the browser would fold into `//`.
const PROTOCOL_RELATIVE_PREFIX = /^[\s\u0000-\u001f\\/]+/;

// Rewrites a protocol relative `href` to an explicit `https://` link and
// returns any other `href` unchanged. Both cleaners run their own scheme
// check on the result.
export function rewriteProtocolRelativeHref(href: string): string {
  if (!PROTOCOL_RELATIVE.test(href)) {
    return href;
  }
  return href.replace(PROTOCOL_RELATIVE_PREFIX, "https://");
}

// The value rule for `data-color` on `mark` (spec 0007, AC-8): the
// trimmed value when it is a hex colour, else `null`, and the attribute is
// removed (the `mark` and its text stay). Both cleaners write the result
// back.
export function filterDataColor(value: string): string | null {
  const trimmed = value.trim();
  return HEX_COLOR.test(trimmed) ? trimmed : null;
}

// The one style rule for both cleaners (spec 0007, AC-8). Returns the
// allowed `style` value for `tag`, written as `property:value` pairs
// joined by `;`, or `null` when nothing is left. A `;` inside a comment or
// quotes also splits; those pieces then fail the hex check, which also
// refuses `!important`, `url(`, `expression(` and comments. Of repeated
// properties the first valid one is kept, so the result is fixed (a
// browser would let the last one win).
export function filterStyle(tag: string, value: string): string | null {
  const allowed = ALLOWED_STYLES[tag.toLowerCase()];
  if (!allowed) {
    return null;
  }
  const kept = new Map<string, string>();
  for (const piece of value.split(";")) {
    const colon = piece.indexOf(":");
    if (colon === -1) {
      continue;
    }
    const property = piece.slice(0, colon).trim().toLowerCase();
    const propertyValue = piece.slice(colon + 1).trim();
    if (!property || kept.has(property)) {
      continue;
    }
    const rule = Object.hasOwn(allowed, property) ? allowed[property] : undefined;
    if (!rule?.test(propertyValue)) {
      continue;
    }
    kept.set(property, propertyValue);
  }
  if (kept.size === 0) {
    return null;
  }
  return [...kept].map(([property, propertyValue]) => `${property}:${propertyValue}`).join(";");
}
