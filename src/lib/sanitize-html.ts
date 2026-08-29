import sanitize from "sanitize-html";
import "server-only";

// Sanitized once here, at the point rich-text HTML enters the system (a
// Server Action, before it's ever persisted) — every future reader (the
// builder preview, PDF export, and any future feature) trusts what's in the
// DB instead of each render site needing to remember to sanitize itself.
//
// Uses `sanitize-html` (htmlparser2-based, no DOM) rather than
// isomorphic-dompurify: the latter pulls in jsdom, whose transitive
// dependency chain (html-encoding-sniffer -> @exodus/bytes, an ESM-only
// package) crashes under Turbopack's production bundling on Vercel with
// `ERR_REQUIRE_ESM` — reproducible only in the deployed Lambda, not in
// local dev/build. Since sanitizeHtml is imported at module scope by a
// shared "use server" actions file, that crash took down every action in
// the file, not just the one that calls this function.
//
// The allowlist matches every node the cover-letter editor's StarterKit can
// produce (via its toolbar buttons or its markdown-style input shortcuts,
// e.g. "# " for a heading) — no attributes are allowed on any of these
// tags, since none of that editor's configured extensions (no Link, no
// Image) ever need one.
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

// `u`/`a`/`span`/`mark` are what DescriptionEditor's extra extensions
// (Epic 17c: Underline, Link, Color, Highlight) add beyond the cover-letter
// editor's StarterKit-only set above — `a`/`span`/`mark` need specific
// attributes to actually render (href/style), so they can't share the
// blanket "no attributes anywhere" rule the rest of ALLOWED_TAGS relies on.
// `allowedSchemes` blocks `javascript:`/`data:` hrefs; `allowedStyles`
// restricts inline `style` to exactly the hex-color properties Tiptap's
// Color/Highlight extensions themselves emit (never arbitrary CSS) — both
// call sites (cover letter, entry descriptions) go through this same
// function, so this widened allowlist applies everywhere, which is fine:
// it only ever *permits* more of what a legitimate editor already emits,
// never anything an attacker-controlled payload from outside this app's
// own editors could exploit.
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
