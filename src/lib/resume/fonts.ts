import { Inter, Lato, Lora } from "next/font/google";

import type { FontId } from "@/lib/validations/resume";

// Self-hosted-at-build-time fonts, applied once on <html> in layout.tsx —
// every route, including the PDF export's print pages, gets these CSS
// custom properties without its own font-loading setup.
export const interFont = Inter({
  variable: "--font-resume-inter",
  subsets: ["latin", "latin-ext"],
});
export const loraFont = Lora({ variable: "--font-resume-lora", subsets: ["latin", "latin-ext"] });
// Both Milan's own baked-in default (template-styles.ts's milan block)
// and a selectable FontId any template can opt into below — Lato has no
// variable axis on Google Fonts, so the static cuts it actually needs
// are listed explicitly.
export const latoFont = Lato({
  variable: "--font-resume-lato",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
});

// "system-*" options reuse a template's own existing stack (no next/font
// load) rather than an arbitrary third system font, so choosing them
// never looks like a random change from what the template shipped with.
export const FONT_FAMILY_CSS: Record<FontId, string> = {
  "system-sans": "Helvetica, Arial, sans-serif",
  "system-serif": 'Georgia, "Times New Roman", serif',
  inter: "var(--font-resume-inter), Helvetica, Arial, sans-serif",
  lora: 'var(--font-resume-lora), Georgia, "Times New Roman", serif',
  lato: "var(--font-resume-lato), Helvetica, Arial, sans-serif",
};

export const FONT_LABELS: Record<FontId, string> = {
  "system-sans": "Sans-serif",
  "system-serif": "Serif",
  inter: "Inter",
  lora: "Lora",
  lato: "Lato",
};
