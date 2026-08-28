import DOMPurify from "isomorphic-dompurify";
import "server-only";

// Sanitized once here, at the point rich-text HTML enters the system (a
// Server Action, before it's ever persisted) — every future reader (the
// builder preview, PDF export, and any future feature) trusts what's in the
// DB instead of each render site needing to remember to sanitize itself.
export function sanitizeHtml(html: string) {
  return DOMPurify.sanitize(html);
}
