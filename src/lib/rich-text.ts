// Strips markup down to what a reader perceives as "the text," for the
// character counter — raw HTML length would make the soft-limit
// meaningless. Regex-based rather than `DOMParser`, since these forms
// render once server-side during SSR where `DOMParser` doesn't exist.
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
