import { ImageResponse } from "next/og";

import { getSharedResume } from "@/lib/resume/service";

export const alt = "Resume";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const resume = await getSharedResume(shareId);

  const name = resume?.personalDetails.fullName || "Resume";
  const headline = resume?.personalDetails.headline || "";

  return new ImageResponse(
    (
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
        {headline && (
          <div style={{ fontSize: 34, opacity: 0.8, marginTop: 20 }}>{headline}</div>
        )}
      </div>
    ),
    { ...size },
  );
}
