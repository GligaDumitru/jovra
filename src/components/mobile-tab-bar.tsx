"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// Scoped to just dashboard/account rather than a global bar — the builder
// route group has its own mode-switcher, and marketing/auth pages have
// nothing to navigate between.
const TAB_BAR_ROUTES = ["/dashboard", "/account"];

// The route test is all this file ships to routes without a tab bar. The
// bar's own code (lucide icons, useRouter, the createResumeAction client
// reference) sits behind the dynamic import and is fetched only where it
// actually renders — it used to hydrate on every page just to return null.
// SSR stays on so the bar is still in the dashboard's prerendered HTML.
const MobileTabBarNav = dynamic(() =>
  import("@/components/mobile-tab-bar-nav").then((m) => m.MobileTabBarNav),
);

export function MobileTabBar() {
  const pathname = usePathname();

  const active = TAB_BAR_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  if (!active) {
    return null;
  }

  return <MobileTabBarNav />;
}
