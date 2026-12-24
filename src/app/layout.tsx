import { DocumentLang } from "@/components/document-lang";
import { MobileTabBar } from "@/components/mobile-tab-bar";
import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toast";
import { VercelInsights } from "@/components/vercel-insights";
import { appUrl } from "@/lib/app-url";
import { interFont, latoFont, loraFont } from "@/lib/resume/fonts";
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Instrument_Serif, Manrope } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";

// App-chrome typography only — Manrope for wordmark/headings/UI/body, IBM
// Plex Mono for data labels, Instrument Serif for at most one editorial
// statement per page. interFont/loraFont/latoFont below are the résumé
// document templates' own separate fonts, untouched by this.
const manropeFont = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
});

const ibmPlexMonoFont = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
});

const instrumentSerifFont = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: { default: "Jovra", template: "%s | Jovra" },
  description: "Build a resume, cover letter, and career story worth sharing.",
};

// Matches --background so browser chrome doesn't clash with the page.
// viewportFit: "cover" lets content draw under the iOS notch — required
// for env(safe-area-inset-*) to resolve to anything but 0, which the
// bottom sheet/tab bar/pager all depend on.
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
      className={`${manropeFont.variable} ${ibmPlexMonoFont.variable} ${instrumentSerifFont.variable} ${interFont.variable} ${loraFont.variable} ${latoFont.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        {/* Still English until spec 0013 slice 4 (the French e2e walk skips
        it until then); remove data-no-english-skip when it is translated. */}
        <a
          data-no-english-skip=""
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
        <Suspense>
          <DocumentLang />
        </Suspense>
        {/* usePathname() blocks static-shell prerendering unless wrapped in
        Suspense. No fallback: MobileTabBar already renders null on most
        routes, so an empty gap during the dynamic phase is correct. */}
        <Suspense>
          <MobileTabBar />
        </Suspense>
        <VercelInsights />
        <Toaster />
      </body>
    </html>
  );
}
