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
// The allowlist matches every node Tiptap's StarterKit can produce (via its
// toolbar buttons or its markdown-style input shortcuts, e.g. "# " for a
// heading) — no attributes are allowed on any tag, since nothing in the
// editor's configured extensions (no Link, no Image) ever needs one.
const ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "s",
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

export function sanitizeHtml(html: string) {
  return sanitize(html, { allowedTags: ALLOWED_TAGS, allowedAttributes: {} });
}
