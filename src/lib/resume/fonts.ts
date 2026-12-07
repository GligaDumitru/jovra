import { Inter, Lato, Lora } from "next/font/google";

import type { FontId } from "@/lib/validations/resume";

// Self-hosted-at-build-time fonts for the résumé document itself. Applied
// on each preview sheet via resumeFontVariables below, not on <html>:
// next/font attributes a family to the routes whose module graph calls the
// loader, so keeping the call here — reached only through ResumePreview /
// CoverLetterPreview — keeps three families off every marketing and auth
// route that never renders a document.
export const interFont = Inter({ variable: "--font-resume-inter", subsets: ["latin"] });
export const loraFont = Lora({ variable: "--font-resume-lora", subsets: ["latin"] });
// Both Milan's own baked-in default (template-styles.ts's milan block)
// and a selectable FontId any template can opt into below — Lato has no
// variable axis on Google Fonts, so the static cuts it actually needs
// are listed explicitly.
export const latoFont = Lato({
  variable: "--font-resume-lato",
  subsets: ["latin"],
  weight: ["400", "700"],
});

// Set on the sheet element itself rather than an ancestor, so every
// consumer of a preview gets them automatically and there is no call-site
// list to keep in sync. A custom property set on an element resolves for
// that element's own declarations, which is what FONT_FAMILY_CSS needs.
export const resumeFontVariables = `${interFont.variable} ${loraFont.variable} ${latoFont.variable}`;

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
