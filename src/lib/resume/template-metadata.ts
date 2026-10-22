import type { TemplateId } from "@/lib/validations/resume";

// Real capability flags, not placeholders — each value reflects what
// the template's CSS actually does today, not an aspiration.
export type TemplateFilter = "all" | "two-column" | "ats" | "docx";

export type TemplateCapabilities = {
  label: string;
  // Every template has a real photo slot now, kept as its own field even
  // though it's true across the board (see the removed "With photo"
  // filter below for why a shared capability doesn't get a filter chip).
  supportsPhoto: boolean;
  columns: 1 | 2;
  // Single-column, no photo, no decorative sidebar a parser could
  // misread as reading order.
  atsFriendly: boolean;
  // True only for templates DOCX export has actually been built and
  // verified against — every other template stays false until it earns
  // this for real, not by default.
  supportsDocxExport: boolean;
};

export const TEMPLATE_METADATA: Record<TemplateId, TemplateCapabilities> = {
  minimal: {
    label: "Minimal",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: true,
    // The only template DOCX export supports so far — simplest layout,
    // least drift risk against the independent docx-package renderer.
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
  // The first template with a genuinely different arrangement (a
  // sidebar), not just different colors/fonts.
  essential: {
    label: "Essential",
    supportsPhoto: true,
    columns: 2,
    // A sidebar changes reading order in a way an ATS parser could misread.
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // A left sidebar rather than Essential's right one — same reading-order
  // concern, same answer.
  professional: {
    label: "Professional",
    supportsPhoto: true,
    columns: 2,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  signal: {
    label: "Signal ATS",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: true,
    supportsDocxExport: false,
  },
  // supportsPhoto stays true — the underlying data model always supports
  // one, same as every template — this one's own CSS just never un-hides
  // the avatar box, matching its "no photo, no decoration" design brief.
  fieldnote: {
    label: "Fieldnote",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: true,
    supportsDocxExport: false,
  },
  // The numbered-circle section markers are CSS ::before content on top of
  // real <h3> elements — decorative only, doesn't touch DOM order or
  // reading order, so this still qualifies as ATS-safe.
  numeral: {
    label: "Numeral",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: true,
    supportsDocxExport: false,
  },
  // A colored header band is a decorative background image behind the
  // name, and a sidebar changes reading order — same reasoning as
  // Essential/Professional's own atsFriendly:false.
  banner: {
    label: "Banner",
    supportsPhoto: true,
    columns: 2,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  foundry: {
    label: "Foundry",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // A full-page color background is the boldest departure from a
  // parser-safe plain page in the whole set.
  fullstop: {
    label: "Full Stop",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // Single column, but Skills/Languages sit in a two-up CSS Grid row — a
  // sub-layout, not a sidebar — so reading order is still affected enough
  // to keep this off the ATS-friendly list.
  council: {
    label: "Council",
    supportsPhoto: true,
    columns: 1,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // Two-column with decorative overlapping shapes behind the header — the
  // most overtly decorative template in the set.
  confetti: {
    label: "Confetti",
    supportsPhoto: true,
    columns: 2,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // Dark icon-labeled sidebar — a two-column reading-order change same as
  // Essential/Professional, just repainted dark.
  ledger: {
    label: "Ledger",
    supportsPhoto: true,
    columns: 2,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // Large photo hero + a decorative CSS blob shape — the most visually led
  // template in the set, and two-column on top of that.
  atelier: {
    label: "Atelier",
    supportsPhoto: true,
    columns: 2,
    atsFriendly: false,
    supportsDocxExport: false,
  },
  // Plain white left sidebar (Details/Skills), accent-colored section
  // headings only — a sidebar still changes reading order the same as
  // every other two-column template here, same atsFriendly:false answer.
  milan: {
    label: "Milan",
    supportsPhoto: true,
    columns: 2,
    atsFriendly: false,
    supportsDocxExport: false,
  },
};

// "Free"/"Experts"/"Customizable" have no real equivalent here —
// deliberately not built, since Jovra is unconditionally free and the
// other two don't correspond to any capability this app models. "With
// photo" was a real filter chip before every template got a photo slot;
// a capability every template now shares isn't something a filter chip
// can usefully discriminate on.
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
