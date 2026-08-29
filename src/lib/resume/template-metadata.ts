import type { TemplateId } from "@/lib/validations/resume";

// Capability flags per template (Epic 8a) — matches the shape the PRD's
// own Template aggregate specifies (§9.2: supports_photo,
// supports_docx_export, family), which Jovra's bare TemplateId string enum
// didn't model at all before this. Real flags, not placeholders: every
// value here reflects what each template's own CSS in template-styles.ts
// (and the rest of the app) actually does today, not an aspiration.
export type TemplateFilter = "all" | "photo" | "two-column" | "ats" | "docx";

export type TemplateCapabilities = {
  label: string;
  // No template renders a photo slot yet — that's Epic 10 (photo upload)
  // plus, for a sidebar layout specifically, Epic 14 (Essential).
  supportsPhoto: boolean;
  columns: 1 | 2;
  // "ATS-friendly" here means what it means everywhere else in the ATS
  // literature: single-column, no photo, no decorative sidebar/columns
  // that a parser could misread as reading order — true for all three of
  // today's templates, since none of them do any of that.
  atsFriendly: boolean;
  // No template exports to DOCX yet (Epic 11) — every flag here is false
  // until that ships and a specific template earns it for real.
  supportsDocxExport: boolean;
};

export const TEMPLATE_METADATA: Record<TemplateId, TemplateCapabilities> = {
  minimal: {
    label: "Minimal",
    supportsPhoto: false,
    columns: 1,
    atsFriendly: true,
    supportsDocxExport: false,
  },
  modern: {
    label: "Modern",
    supportsPhoto: false,
    columns: 1,
    atsFriendly: true,
    supportsDocxExport: false,
  },
  classic: {
    label: "Classic",
    supportsPhoto: false,
    columns: 1,
    atsFriendly: true,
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
// them.
export const TEMPLATE_FILTERS: { id: TemplateFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "photo", label: "With photo" },
  { id: "two-column", label: "Two column" },
  { id: "ats", label: "ATS" },
  { id: "docx", label: "DOCX" },
];

export function matchesFilter(id: TemplateId, filter: TemplateFilter): boolean {
  if (filter === "all") {
    return true;
  }
  const caps = TEMPLATE_METADATA[id];
  if (filter === "photo") {
    return caps.supportsPhoto;
  }
  if (filter === "two-column") {
    return caps.columns === 2;
  }
  if (filter === "ats") {
    return caps.atsFriendly;
  }
  return caps.supportsDocxExport;
}
