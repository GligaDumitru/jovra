import sanitize from "sanitize-html";
import "server-only";

import { logSecurityEvent } from "@/lib/auth/security-log";
import { safeLinkUrl } from "@/lib/validations/resume";

// Two walls (spec 0004): stored HTML is sanitized here before it is
// persisted, and again by `sanitizeStoredResume` on every server read that
// feeds a render, so a missed save path or an old row is caught, and
// reported, instead of trusted.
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

// A protocol relative link (`//evil.com`) inherits the page's scheme and
// sends a share page visitor to another host by surprise. Browsers read
// any mix of `/` and `\` as the start of one, skip leading whitespace and
// control characters, and drop tabs and newlines inside a URL, so the
// match allows all of those (spec 0004, AC-1).
const PROTOCOL_RELATIVE = /^[\s\u0000-\u001f]*[\\/][\t\n\r]*[\\/]/;
// The whole leading run that the browser would fold into `//`.
const PROTOCOL_RELATIVE_PREFIX = /^[\s\u0000-\u001f\\/]+/;

// Rewrites a protocol relative `href` to an explicit `https://` link.
// sanitize-html runs this before its scheme check, so the result is then
// checked as `https:`. The text of the link is never touched.
function rewriteProtocolRelative(tagName: string, attribs: sanitize.Attributes) {
  const href = attribs.href;
  if (typeof href !== "string" || !PROTOCOL_RELATIVE.test(href)) {
    return { tagName, attribs };
  }
  return {
    tagName,
    attribs: { ...attribs, href: href.replace(PROTOCOL_RELATIVE_PREFIX, "https://") },
  };
}

export function sanitizeHtml(html: string) {
  return sanitize(html, {
    allowedTags: [...ALLOWED_TAGS, "a", "span", "mark"],
    allowedAttributes: { a: ["href"], span: ["style"], mark: ["style", "data-color"] },
    allowedSchemes: ["http", "https", "mailto"],
    // Backstop: any protocol relative form the rewrite misses loses its
    // `href` and keeps its text.
    allowProtocolRelative: false,
    allowedStyles: {
      span: { color: [HEX_COLOR] },
      mark: { "background-color": [HEX_COLOR] },
    },
    transformTags: { a: rewriteProtocolRelative },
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

// The stored HTML fields of a resume, as a structural subset: the lean
// document a loader reads and the scan script's projection both fit.
type StoredEntry = { description?: unknown };
type StoredLink = { url?: unknown };
export type StoredHtmlFields = {
  links?: readonly StoredLink[] | null;
  employment?: readonly StoredEntry[] | null;
  education?: readonly StoredEntry[] | null;
  customSections?: readonly { items?: readonly StoredEntry[] | null }[] | null;
  coverLetter?: { body?: unknown } | null;
};

// Runs every stored link through the one link rule (spec 0005, AC-6): a
// changed URL is replaced, an unsafe one drops its link. Paths use the
// index in the stored array. Never drops a link for its length.
function cleanLinks<L extends StoredLink>(links: readonly L[], changed: string[]): L[] {
  const clean: L[] = [];
  links.forEach((link, index) => {
    if (typeof link?.url !== "string") {
      clean.push(link);
      return;
    }
    const url = safeLinkUrl(link.url);
    if (url !== link.url) {
      changed.push(`links.${index}.url`);
    }
    if (url === null) {
      return;
    }
    clean.push(url === link.url ? link : { ...link, url });
  });
  return clean;
}

function cleanEntries<E extends StoredEntry>(
  entries: readonly E[] | null | undefined,
  path: string,
  changed: string[],
) {
  return entries?.map((entry, index) => {
    if (typeof entry.description !== "string") {
      return entry;
    }
    const description = sanitizeHtml(entry.description);
    if (description !== entry.description) {
      changed.push(`${path}.${index}.description`);
    }
    return { ...entry, description };
  });
}

// The read side wall (spec 0004, AC-2): runs every stored HTML field of a
// resume through `sanitizeHtml` again, so a missed save path, an old row
// or a sanitizer gap never reaches a viewer uncleaned. Returns a new
// object and never mutates its input; every other field is passed through
// as is. `changed` lists the paths whose stored value was not already
// clean, `[]` when it was. Pure, no logging, so the scan script and
// `duplicateResume` reuse it.
export function sanitizeStoredResume<T extends StoredHtmlFields>(
  doc: T | null,
): { doc: T | null; changed: string[] } {
  if (!doc) {
    return { doc: null, changed: [] };
  }
  const changed: string[] = [];
  const clean: StoredHtmlFields = { ...doc };

  if (doc.links) {
    clean.links = cleanLinks(doc.links, changed);
  }
  if (doc.employment) {
    clean.employment = cleanEntries(doc.employment, "employment", changed);
  }
  if (doc.education) {
    clean.education = cleanEntries(doc.education, "education", changed);
  }
  if (doc.customSections) {
    clean.customSections = doc.customSections.map((section, index) =>
      section.items
        ? {
            ...section,
            items: cleanEntries(section.items, `customSections.${index}.items`, changed),
          }
        : section,
    );
  }
  const body = doc.coverLetter?.body;
  if (typeof body === "string") {
    const cleanBody = sanitizeHtml(body);
    if (cleanBody !== body) {
      changed.push("coverLetter.body");
    }
    clean.coverLetter = { ...doc.coverLetter, body: cleanBody };
  }

  return { doc: clean as T, changed };
}

export type StoredHtmlLoader =
  "getActiveResume" | "getSharedResume" | "listUserResumes" | "duplicateResume";

const MAX_LOGGED_PATHS = 20;

declare global {
  var storedHtmlLoggedResumeIds: Set<string> | undefined;
}

// One tripwire line per resume per server process, so a page that reads
// the same resume several times logs it once. Kept on `global`, like the
// cache in db.ts: the build loads this module twice (pages and route
// handlers), and a plain module level Set would exist once per copy.
const loggedResumeIds: Set<string> = (global.storedHtmlLoggedResumeIds ??= new Set<string>());

// Reports that a stored field was not clean when it was read (spec 0004,
// AC-3). The line holds the resume id and field paths, never any HTML or
// text from the field.
export function logStoredHtmlChange(
  resumeId: string,
  loader: StoredHtmlLoader,
  changed: readonly string[],
) {
  if (changed.length === 0 || loggedResumeIds.has(resumeId)) {
    return;
  }
  loggedResumeIds.add(resumeId);
  logSecurityEvent({
    event: "stored_html_changed",
    resumeId,
    loader,
    paths: changed.slice(0, MAX_LOGGED_PATHS),
    pathCount: changed.length,
  });
}
