import { MobileTabBar } from "@/components/mobile-tab-bar";
import { SiteHeader } from "@/components/site-header";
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
// with the page itself. `viewportFit: "cover"` lets the page draw under
// the iOS notch/home-indicator instead of leaving a hard letterboxed bar
// there — required for `env(safe-area-inset-*)` to resolve to anything
// other than 0 at all (the mobile-native redesign's bottom sheet, tab
// bar, and pager all depend on this).
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
    { media: "(prefers-color-scheme: dark)", color: "#171614" },
  ],
  viewportFit: "cover",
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
          className="focus:t-body sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:font-medium focus:text-foreground focus:shadow-lg focus:ring-3 focus:ring-ring/50"
        >
          Skip to content
        </a>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <SiteHeader />
          <div id="main-content" className="flex flex-1 flex-col">
            {children}
          </div>
        </ThemeProvider>
        {/* usePathname() (MobileTabBar) is a client hook that blocks
        static-shell prerendering for Cache Components/PPR pages (e.g.
        /builder/[resumeId]) unless wrapped in Suspense — same requirement
        Next.js already documents for useSearchParams in this exact
        situation. No fallback content: the bar's own route check already
        renders null on most routes, so an empty gap during the dynamic
        phase is correct, not a placeholder standing in for something. */}
        <Suspense>
          <MobileTabBar />
        </Suspense>
        <Analytics />
        <SpeedInsights />
        <Toaster />
      </body>
    </html>
  );
}
