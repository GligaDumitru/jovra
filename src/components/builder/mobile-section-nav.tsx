"use client";

import { useIsMobile } from "@/lib/hooks/use-is-mobile";

// Sticky "jump to section" strip for the mobile Edit tab. `sections`
// mirrors builder-shell.tsx's own section list; picking one scrolls to
// that section's DOM node and asks the caller to expand it.
//
// Skips rendering entirely at `lg`+ via useIsMobile(), instead of the
// usual `lg:hidden`-but-in-the-DOM pattern: each pill's label duplicates a
// real section title elsewhere on the page, and a CSS-only hide left that
// duplicate text matchable by broad `getByText` locators (a real desktop
// E2E test hit this). useIsMobile() is useSyncExternalStore-based, so
// there's no hydration-flash risk from skipping the DOM entirely.
export function MobileSectionNav({
  sections,
  onSelect,
}: {
  sections: { key: string; label: string }[];
  onSelect: (key: string) => void;
}) {
  const isMobile = useIsMobile();
  if (!isMobile) {
    return null;
  }

  return (
    <nav
      aria-label="Jump to section"
      className="sticky top-0 z-10 -mx-6 flex gap-2 overflow-x-auto border-b bg-background px-6 py-2"
    >
      {sections.map((section) => (
        <button
          key={section.key}
          type="button"
          onClick={() => onSelect(section.key)}
          // py-3 (not py-1.5): a real mobile tap target — 12px top/bottom +
          // t-body's 20px line-height hits the 44px WCAG 2.5.5 / iOS HIG
          // minimum exactly, same reasoning as builder-header-bar.tsx's tabs.
          className="t-body shrink-0 rounded-full border border-border bg-card px-3 py-3 font-medium whitespace-nowrap text-foreground hover:bg-muted"
        >
          {section.label}
        </button>
      ))}
    </nav>
  );
}
