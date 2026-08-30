import { SiteHeader } from "@/components/site-header";
import { SiteHeaderGate } from "@/components/site-header-gate";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toast";
import { env } from "@/lib/env";
import { interFont, loraFont } from "@/lib/resume/fonts";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Instrument_Serif, Manrope } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";

// Brand identity rollout — app-chrome typography (wordmark, headings, UI,
// body all Manrope; IBM Plex Mono for data/metadata labels; Instrument
// Serif reserved for a single editorial statement per page, at most once).
// Self-hosted via next/font, same mechanism Geist used before it and that
// interFont/loraFont below still use — those are a completely separate
// concern (the résumé *document* templates' own fonts, Epic 8b) and are
// deliberately untouched by this swap.
const manropeFont = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const ibmPlexMonoFont = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const instrumentSerifFont = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(env.APP_URL),
  title: { default: "Jovra", template: "%s | Jovra" },
  description: "Build a resume, cover letter, and career story worth sharing.",
};

// Matches --background in globals.css (Paper light / Ink dark) so the
// browser chrome (mobile status bar, PWA task switcher) doesn't clash
// with the page itself.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
    { media: "(prefers-color-scheme: dark)", color: "#171614" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${manropeFont.variable} ${ibmPlexMonoFont.variable} ${instrumentSerifFont.variable} ${interFont.variable} ${loraFont.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg focus:ring-3 focus:ring-ring/50"
        >
          Skip to content
        </a>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {/* SiteHeader still renders here (server-side, including its
          own session read) on every route, including auth pages where it
          ends up hidden — SiteHeaderGate only decides client-side whether
          to display the already-rendered tree. A route-group restructure
          that skips the render entirely for auth pages would be a much
          larger diff for four low-traffic pages; accepted trade-off, not
          an oversight. Suspense-wrapped because usePathname() inside
          SiteHeaderGate is a dynamic client hook — Cache Components
          requires it behind a boundary or every route loses its static
          shell. Falling back to the header itself (not a skeleton): for
          every non-auth route that's already the final correct state, and
          for the four auth routes it only means a brief flash before
          hydration hides it, not a wrong-looking loading state. */}
          <Suspense fallback={<SiteHeader />}>
            <SiteHeaderGate>
              <SiteHeader />
            </SiteHeaderGate>
          </Suspense>
          <div id="main-content" className="flex flex-1 flex-col">
            {children}
          </div>
        </ThemeProvider>
        <Analytics />
        <SpeedInsights />
        <Toaster />
      </body>
    </html>
  );
}
