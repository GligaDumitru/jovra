// Strips markup down to what a reader actually perceives as "the text",
// for the character counter (Epic 17c) — a bold-wrapped paragraph's HTML
// (from DescriptionEditor's Tiptap instance) is much longer than its
// visible text, and counting raw HTML length would make the advisory
// soft-limit meaningless once descriptions became real rich text instead
// of plain strings. Deliberately regex-based rather than `DOMParser`:
// these forms are client components, but client components still render
// once on the server for the initial SSR pass — `DOMParser` doesn't exist
// in that environment and would crash the page. This is advisory-only
// (never blocking, see CharacterCounter's own comment), so an approximate
// but environment-safe strip is the right trade-off, not full DOM parsing.
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}
