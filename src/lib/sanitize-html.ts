import sanitize from "sanitize-html";
import "server-only";

// Sanitized once here, before persisting — every future reader trusts
// what's in the DB instead of each render site sanitizing itself.
//
// Uses `sanitize-html` (htmlparser2-based, no DOM) rather than
// isomorphic-dompurify: the latter pulls in jsdom, whose transitive
// dependencies crash under Turbopack's production bundling on Vercel
// with `ERR_REQUIRE_ESM` — and since this is imported at module scope
// by a shared "use server" actions file, that crash took down every
// action in the file.
//
// The allowlist matches every node the cover-letter editor's StarterKit
// can produce — no attributes allowed on any of these tags, since none
// of that editor's extensions ever need one.
const ALLOWED_TAGS = [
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
];

// `a`/`span`/`mark` are what DescriptionEditor's extra extensions add
// beyond the cover-letter editor's set above — they need specific
// attributes to render (href/style), so they can't share the blanket
// "no attributes" rule. `allowedSchemes` blocks `javascript:`/`data:`
// hrefs; `allowedStyles` restricts inline `style` to exactly the
// hex-color properties Tiptap's Color/Highlight extensions emit.
const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;

export function sanitizeHtml(html: string) {
  return sanitize(html, {
    allowedTags: [...ALLOWED_TAGS, "a", "span", "mark"],
    allowedAttributes: { a: ["href"], span: ["style"], mark: ["style", "data-color"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowedStyles: {
      span: { color: [HEX_COLOR] },
      mark: { "background-color": [HEX_COLOR] },
    },
  });
}

// The HTML-bearing fields on a resume entry. Kept in step with
// `HTML_FIELDS` in sanitize-html.guard.test.ts — that guard proves every
// write to one of these goes through this module.
const HTML_FIELDS = ["description", "body"] as const;

// Sanitizes the HTML fields of a whole entry object, for the write paths
// that persist an entry wholesale instead of field by field — the undo
// tombstones, where the section is a computed key and the payload is a
// `Mixed` blob rather than a typed subdocument.
//
// Deliberately one level deep (plus arrays of entries): every shape that
// reaches here is a single entry validated against one of
// `deletedEntryDataSchemas`, so recursing arbitrarily would only add a
// traversal of attacker-supplied structure for no extra coverage.
export function sanitizeHtmlFields<T>(data: T): T {
  if (Array.isArray(data)) {
    return data.map((item) => sanitizeHtmlFields(item)) as T;
  }
  if (data === null || typeof data !== "object") {
    return data;
  }

  const entry = data as Record<string, unknown>;
  const sanitized = HTML_FIELDS.filter((field) => typeof entry[field] === "string").map(
    (field) => [field, sanitizeHtml(entry[field] as string)] as const,
  );
  if (sanitized.length === 0) {
    return data;
  }
  return { ...entry, ...Object.fromEntries(sanitized) } as T;
}
