import { MobileTabBar } from "@/components/mobile-tab-bar";
import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toast";
import { env } from "@/lib/env";
import { appChromeFontPreloads } from "@/lib/font-preloads";
import { cn } from "@/lib/utils";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Instrument_Serif, Manrope } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";

// App-chrome typography only — Manrope for wordmark/headings/UI/body, IBM
// Plex Mono for data labels, Instrument Serif for at most one editorial
// statement per page. The résumé document templates' own fonts live in
// lib/resume/fonts.ts and load on the routes that render a document.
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
      className={cn(
        "h-full",
        "antialiased",
        manropeFont.variable,
        ibmPlexMonoFont.variable,
        instrumentSerifFont.variable,
        "font-sans",
      )}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        {/* React 19 hoists these into <head>. crossOrigin is required even
            same-origin: an @font-face fetch is always CORS-anonymous, and a
            preload whose mode differs is downloaded twice instead of once. */}
        {appChromeFontPreloads.map((href) => (
          <link
            key={href}
            rel="preload"
            as="font"
            type="font/woff2"
            href={href}
            crossOrigin="anonymous"
          />
        ))}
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
          <div id="main-content">{children}</div>
        </ThemeProvider>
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
