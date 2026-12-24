"use client";

import { useEffect, useState } from "react";

import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/i18n/locales";
import { lastAppText } from "@/lib/i18n/app-text";

type ErrorsText = { title: string; globalDescription: string; tryAgain: string };

function readLocaleCookie(): Locale {
  const value = document.cookie.match(/(?:^|; )locale=([^;]*)/)?.[1];
  return isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

// Only catches errors thrown by the root layout itself (SiteHeader, theme
// provider, etc.) — the regular error.tsx above handles everything else and
// renders inside the layout normally. This one must render its own <html>/
// <body> since the layout that would normally provide them is what failed.
//
// Its text (spec 0013) is the app text the layout last held, else the
// reader's catalog, loaded only now: the page renders outside every
// provider, and no catalog ships to the browser until an error needs one.
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [text, setText] = useState<{ locale: string; errors: ErrorsText } | null>(() => {
    const last = lastAppText();
    return last ? { locale: last.locale, errors: last.messages.Errors as ErrorsText } : null;
  });

  useEffect(() => {
    if (text) return;
    const locale = readLocaleCookie();
    let active = true;
    import(`../../messages/${locale}.json`).then(({ default: messages }) => {
      if (active) setText({ locale, errors: messages.Errors as ErrorsText });
    });
    return () => {
      active = false;
    };
  }, [text]);

  return (
    <html lang={text?.locale ?? DEFAULT_LOCALE}>
      <body
        style={{
          display: "flex",
          minHeight: "100vh",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1rem",
          fontFamily: "system-ui, sans-serif",
          textAlign: "center",
          padding: "1.5rem",
          // Brand identity rollout — Paper/Ink literals, not var(--background)/
          // var(--foreground): this page can't assume globals.css's token
          // layer loaded correctly, since it's the fallback for when the
          // root layout itself (which imports that file) failed.
          background: "#faf9f7",
          color: "#171614",
        }}
      >
        {text && (
          <>
            <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>{text.errors.title}</h1>
            <p style={{ color: "#6b6a66", maxWidth: "28rem" }}>{text.errors.globalDescription}</p>
            <button
              onClick={() => reset()}
              style={{
                padding: "0.5rem 1rem",
                borderRadius: "0.625rem",
                border: "1px solid #dcd9d3",
                background: "#ffffff",
                color: "#171614",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {text.errors.tryAgain}
            </button>
          </>
        )}
      </body>
    </html>
  );
}
