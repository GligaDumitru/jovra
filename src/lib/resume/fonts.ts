import { Inter, Lora } from "next/font/google";

import type { FontId } from "@/lib/validations/resume";

// Real, self-hosted-at-build-time fonts (next/font/google, same loading
// pattern as layout.tsx's Geist Sans/Mono) — their .variable classNames are
// applied once on <html> in layout.tsx, so every route (including the PDF
// export's print pages, which share that same root layout) has these CSS
// custom properties available without needing its own font-loading setup.
export const interFont = Inter({ variable: "--font-resume-inter", subsets: ["latin"] });
export const loraFont = Lora({ variable: "--font-resume-lora", subsets: ["latin"] });

// The actual CSS `font-family` value each option resolves to — "system-*"
// options intentionally reuse a template's own existing stack (no next/font
// load at all) rather than picking an arbitrary third system font, so
// choosing them never looks like a random unrelated change from what that
// template already shipped with.
export const FONT_FAMILY_CSS: Record<FontId, string> = {
  "system-sans": "Helvetica, Arial, sans-serif",
  "system-serif": 'Georgia, "Times New Roman", serif',
  inter: "var(--font-resume-inter), Helvetica, Arial, sans-serif",
  lora: 'var(--font-resume-lora), Georgia, "Times New Roman", serif',
};

export const FONT_LABELS: Record<FontId, string> = {
  "system-sans": "Sans-serif",
  "system-serif": "Serif",
  inter: "Inter",
  lora: "Lora",
};
