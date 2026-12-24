import { ImageResponse } from "next/og";

import { DEFAULT_LOCALE } from "@/i18n/locales";
import { getDocumentText } from "@/lib/resume/document-messages";

import { loadSharedResume } from "./load-shared-resume";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The fallback name is document text, so it follows the resume's own
// language, not the visitor's (spec 0013, AC-7). The alt text is set by the
// page's generateMetadata, which can read the row: a static `alt` export
// cannot, and generateImageMetadata would make this route static, skipping
// the live share gate (spec 0009, AC-7).
export default async function Image({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const resume = await loadSharedResume(shareId);
  const { messages } = await getDocumentText(resume?.documentLanguage ?? DEFAULT_LOCALE);
  const name = resume?.personalDetails.fullName || messages.defaultName;
  const headline = resume?.personalDetails.headline || "";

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
      <div style={{ fontSize: 24, opacity: 0.6, marginBottom: 32 }}>Jovra</div>
      <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>{name}</div>
      {headline && <div style={{ fontSize: 34, opacity: 0.8, marginTop: 20 }}>{headline}</div>}
    </div>,
    { ...size },
  );
}
