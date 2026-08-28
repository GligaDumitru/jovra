import { ImageResponse } from "next/og";

export const alt = "Jovra";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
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
        <div style={{ fontSize: 88, fontWeight: 700 }}>Jovra</div>
        <div style={{ fontSize: 34, opacity: 0.8, marginTop: 24 }}>
          Build a resume, cover letter, and career story worth sharing.
        </div>
      </div>
    ),
    { ...size },
  );
}
