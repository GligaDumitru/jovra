import type { TemplateId } from "@/lib/validations/resume";

// Capability flags per template (Epic 8a) — matches the shape the PRD's
// own Template aggregate specifies (§9.2: supports_photo,
// supports_docx_export, family), which Jovra's bare TemplateId string enum
// didn't model at all before this. Real flags, not placeholders: every
// value here reflects what each template's own CSS in template-styles.ts
// (and the rest of the app) actually does today, not an aspiration.
export type TemplateFilter = "all" | "two-column" | "ats" | "docx";

export type TemplateCapabilities = {
  label: string;
  // Epic 10 shipped a real photo slot (upload + crop + render) to every
  // template, not just Essential's sidebar — kept as a real field (still
  // matches the PRD's own Template aggregate shape) even though it's now
  // true across the board; see the removed "With photo" filter chip's own
  // comment below for why a capability every template shares doesn't get
  // a filter chip, the same reasoning this file already applied to
  // "Free"/"Experts"/"Customizable".
  supportsPhoto: boolean;
  columns: 1 | 2;
  // "ATS-friendly" here means what it means everywhere else in the ATS
  // literature: single-column, no photo, no decorative sidebar/columns
  // that a parser could misread as reading order — true for all three of
  // today's templates, since none of them do any of that.
  atsFriendly: boolean;
  // Epic 11 — true only for templates DOCX export has actually been
  // built and verified against (minimal, so far); every other template
  // stays false until it earns this for real, not by default.
  supportsDocxExport: boolean;
};

export const TEMPLATE_METADATA: Record<TemplateId, TemplateCapabilities> = {
  minimal: {
    label: "Minimal",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: true,
    // Epic 11 — the only template DOCX export supports so far, per the
    // backlog's own scoping: simplest layout, least drift risk against the
    // second, independent docx-package renderer (render-docx.ts).
    supportsDocxExport: true,
  },
  modern: {
    label: "Modern",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: true,
    supportsDocxExport: false,
  },
  classic: {
    label: "Classic",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: true,
    supportsDocxExport: false,
  },
  // Epic 14 — the first template with a genuinely different arrangement
  // (a sidebar), not just different colors/fonts.
  essential: {
    label: "Essential",
    supportsPhoto: true,
    columns: 2,
    // A sidebar changes reading order in a way a real ATS parser could
    // misread — the same reasoning atsFriendly already uses for the other
    // three templates, just landing on the opposite answer here.
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // Pixel-matched to the user's own reference résumé (design-reference/
  // Gliga_Dumitru_-_Senior_Software_Engineer-3.pdf, kept locally, never
  // committed) — a left sidebar (bordered name box in the main column,
  // labeled detail fields, individual link list, dot-style proficiency)
  // rather than Essential's right one. Same reading-order concern as
  // Essential, same answer.
  professional: {
    label: "Professional",
    supportsPhoto: true,
    columns: 2,
    atsFriendly: false,
    supportsDocxExport: false,
  },
};

// "Experts"/"Customizable"/"Free" from the reference's filter-chip row
// have no real equivalent here — deliberately not built. Jovra is
// unconditionally free (no paywall, see the backlog's own "out of scope"
// section), so a "Free" filter would trivially match every template with
// no filtering behavior at all; "Experts"/"Customizable" don't correspond
// to any capability this app actually models. Building fake filters for
// concepts with no real data behind them would be worse than not having
// them. "With photo" was a real, working filter chip before Epic 10 (it
// matched only Essential) — removed once Epic 10 gave every template a
// real photo slot, for the exact same reason: a capability every template
// now shares isn't something a filter chip can usefully discriminate on.
export const TEMPLATE_FILTERS: { id: TemplateFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "two-column", label: "Two column" },
  { id: "ats", label: "ATS" },
  { id: "docx", label: "DOCX" },
];

export function matchesFilter(id: TemplateId, filter: TemplateFilter): boolean {
  if (filter === "all") {
    return true;
  }
  const caps = TEMPLATE_METADATA[id];
  if (filter === "two-column") {
    return caps.columns === 2;
  }
  if (filter === "ats") {
    return caps.atsFriendly;
  }
  return caps.supportsDocxExport;
}
