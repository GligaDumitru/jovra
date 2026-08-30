"use client";

// Only catches errors thrown by the root layout itself (SiteHeader, theme
// provider, etc.) — the regular error.tsx above handles everything else and
// renders inside the layout normally. This one must render its own <html>/
// <body> since the layout that would normally provide them is what failed.
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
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
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Something went wrong</h1>
        <p style={{ color: "#6b6a66", maxWidth: "28rem" }}>
          An unexpected error occurred loading Jovra.
        </p>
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
          Try again
        </button>
      </body>
    </html>
  );
}
