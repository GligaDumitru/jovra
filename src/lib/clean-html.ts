import createDOMPurify, { type Config, type DOMPurify } from "dompurify";

import {
  ALLOWED_ATTRIBUTES,
  ALLOWED_SCHEMES,
  ALLOWED_TAGS,
  filterDataColor,
  filterStyle,
  rewriteProtocolRelativeHref,
} from "@/lib/html-allowlist";

// The browser wall (spec 0007, AC-8): previews clean HTML again on render,
// behind the server's `sanitizeHtml` on save, on read and on AI output.
// Uses DOMPurify on the browser's own DOM, never `sanitize-html`, which
// costs about 64 KB gzipped in the builder. Reads the same allowlist as
// the server cleaner; `clean-html.parity.test.ts` keeps them in step. No
// "server-only" and no logging: this module runs in the browser.

// DOMPurify's default link shape cut to the allowed schemes, so relative
// links (`/x`, `#x`, `?q`) stay as in sanitize-html, plus a lookahead that
// refuses any link still starting with two slashes (the browser's copy of
// `allowProtocolRelative: false`). With today's schemes the built pattern
// reads, case insensitive:
//   ^(?![\\/]{2})(?:(?:http|https|mailto):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))
// that is: no leading `//` or `\\`, then an allowed scheme, or a first
// character that is not a letter (`/x`, `#x`, `?q`), or a word with no
// colon after it (a relative path like `page.html`).
const ALLOWED_URI_REGEXP = new RegExp(
  `^(?![\\\\/]{2})(?:(?:${ALLOWED_SCHEMES.join("|")}):|[^a-z]|[a-z+.\\-]+(?:[^a-z+.\\-:]|$))`,
  "i",
);

const CONFIG: Config = {
  ALLOWED_TAGS: [...ALLOWED_TAGS],
  ALLOWED_ATTR: [...new Set(Object.values(ALLOWED_ATTRIBUTES).flat())],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  KEEP_CONTENT: true,
  FORCE_BODY: true,
  ALLOWED_URI_REGEXP,
};

// A private instance, made on the first browser call, with the hook added
// once. The shared default instance is never used, so hot reload cannot
// stack hooks and nothing else in the page is touched.
let purify: DOMPurify | undefined;

function getPurify(): DOMPurify {
  if (purify) {
    return purify;
  }
  const instance = createDOMPurify(window);
  // DOMPurify allows an attribute on every allowed tag, so this hook
  // applies the per tag rules. It runs before DOMPurify's own attribute
  // and link check, which then checks the value written here.
  instance.addHook("uponSanitizeAttribute", (node, data) => {
    const tag = node.nodeName.toLowerCase();
    const allowed = Object.hasOwn(ALLOWED_ATTRIBUTES, tag) ? ALLOWED_ATTRIBUTES[tag] : [];
    if (!allowed.includes(data.attrName)) {
      data.keepAttr = false;
      return;
    }
    if (data.attrName === "href") {
      data.attrValue = rewriteProtocolRelativeHref(data.attrValue);
    } else if (data.attrName === "style") {
      const style = filterStyle(tag, data.attrValue);
      if (style === null) {
        data.keepAttr = false;
      } else {
        data.attrValue = style;
      }
    } else if (data.attrName === "data-color") {
      const color = filterDataColor(data.attrValue);
      if (color === null) {
        data.keepAttr = false;
      } else {
        data.attrValue = color;
      }
    }
  });
  purify = instance;
  return instance;
}

// Returns `html` cleaned for the browser. On the server it returns the
// input unchanged: every server render of a preview reads its data
// through `sanitizeStoredResume` (spec 0004), so it is already clean.
export function cleanHtml(html: string): string {
  if (typeof window === "undefined") {
    return html;
  }
  return getPurify().sanitize(html, CONFIG);
}
