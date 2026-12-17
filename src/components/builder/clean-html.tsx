"use client";

import { useMemo } from "react";

import { cleanHtml } from "@/lib/clean-html";

// Renders stored rich text through the browser cleaning wall (spec 0007,
// AC-8). A component, not a hook call, because the preview renders these
// inside `.map` loops. The memo is keyed on the raw string, so typing in
// one field does not clean the unchanged ones again.
//
// On the server cleanHtml passes through (no DOM; that HTML already came
// through sanitizeStoredResume), in the browser DOMPurify may serialise it
// a little differently (entities, quotes). Hydration keeps the server
// markup and never rewrites innerHTML, so the only effect would be a dev
// warning, hence suppressHydrationWarning. Every later change is cleaned.
export function CleanHtml({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => cleanHtml(html), [html]);
  return (
    <div
      className={className}
      dir="auto"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
