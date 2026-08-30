"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// Brand identity rollout — auth screens (login/register/forgot-password/
// reset-password) get a header-free, always-Ink layout per the spec
// (AuthShell). Nested layouts in Next's App Router always compose (a
// child layout can't remove content a parent layout already rendered),
// and moving every *other* route into its own route group just to give
// four routes a different chrome would be a much larger, riskier diff for
// the same outcome — so this stays the smallest change that actually
// works: SiteHeader still lives in the root layout for every route,
// gated by pathname here rather than conditionally rendered in the
// layout itself.
//
// Takes SiteHeader as `children` rather than importing and rendering it
// directly — importing a Server Component (SiteHeader -> HeaderAuthSection
// -> requireUser/getSession -> mongoose) from inside a "use client" module
// tries to bundle that whole server-only chain for the browser and fails
// the build. Passing it as children lets the *server* (layout.tsx) render
// SiteHeader and hand this client component only the resulting element
// tree, the sanctioned pattern for a client wrapper around server content.
const HEADER_FREE_ROUTES = ["/login", "/register", "/forgot-password", "/reset-password"];

export function SiteHeaderGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (HEADER_FREE_ROUTES.includes(pathname)) {
    return null;
  }
  return children;
}
