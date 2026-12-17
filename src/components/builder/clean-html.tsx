"use client";

import { useMemo } from "react";

import { cleanHtml } from "@/lib/clean-html";

// Renders stored rich text through the browser cleaning wall (spec 0007,
// AC-8). A component, not a hook call, because the preview renders these
// inside `.map` loops. The memo is keyed on the raw string, so typing in
// one field does not clean the unchanged ones again.
export function CleanHtml({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => cleanHtml(html), [html]);
  return <div className={className} dir="auto" dangerouslySetInnerHTML={{ __html: clean }} />;
}
