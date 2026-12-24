import { DocumentLang } from "@/components/document-lang";
import { MobileTabBar } from "@/components/mobile-tab-bar";
import { SiteHeader } from "@/components/site-header";
import { SkipLink } from "@/components/skip-link";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toast";
import { VercelInsights } from "@/components/vercel-insights";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import { appUrl } from "@/lib/app-url";
import { AppTextProvider } from "@/lib/i18n/app-text";
import { getAppText } from "@/lib/i18n/ui-text";
import { interFont, latoFont, loraFont } from "@/lib/resume/fonts";
import type { Metadata, Viewport } from "next";
import { getTranslations } from "next-intl/server";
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

// The description in the UI locale (spec 0013, AC-9); the brand title stays.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return {
    metadataBase: new URL(appUrl()),
    title: { default: "Jovra", template: "%s | Jovra" },
    description: t("siteDescription"),
  };
}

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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // English in the static shell; <DocumentLang> swaps in the reader's locale.
  const appText = await getAppText(DEFAULT_LOCALE);
  return (
    <html
      lang="en"
      className={`${manropeFont.variable} ${ibmPlexMonoFont.variable} ${instrumentSerifFont.variable} ${interFont.variable} ${loraFont.variable} ${latoFont.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <AppTextProvider initial={appText}>
          <SkipLink />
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
        </AppTextProvider>
      </body>
    </html>
  );
}
