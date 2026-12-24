import { getTranslations } from "next-intl/server";
import { ImageResponse } from "next/og";

import { DEFAULT_LOCALE } from "@/i18n/locales";

export const alt = "Jovra";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built once at build time and read by crawlers, which send no locale
// cookie, so its line is the English site description (spec 0013).
export default async function Image() {
  const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: "Metadata" });
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        background: "linear-gradient(to bottom right, #18181b, #27272a)",
        color: "white",
      }}
    >
      <div style={{ fontSize: 88, fontWeight: 700 }}>Jovra</div>
      <div style={{ fontSize: 34, opacity: 0.8, marginTop: 24 }}>{t("siteDescription")}</div>
    </div>,
    { ...size },
  );
}
