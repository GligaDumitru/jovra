"use client";

import { useIsMobile } from "@/lib/hooks/use-is-mobile";

// Sticky "jump to section" strip for the mobile Edit tab — the mobile-
// native redesign's answer to "reaching Skills means scrolling past
// everything above it," which is the same at every viewport today. Owns
// no new data of its own: `sections` mirrors builder-shell.tsx's own list
// of top-level Edit-tab sections, and picking one just scrolls to that
// section's own DOM node (always present regardless of collapsed state —
// CollapsibleSection never unmounts its header row, only its body) and
// asks the caller to make sure it's expanded, via the same
// collapsedSections state builder-shell.tsx already owns — zero new data
// model.
//
// Uses useIsMobile() to skip rendering entirely at `lg`+, rather than the
// usual `lg:hidden`-and-still-in-the-DOM pattern this redesign otherwise
// prefers: every pill's label is a verbatim duplicate of a real section
// title elsewhere on the page (Personal details, Experience, a custom
// section's own user-given title, ...) — a plain CSS hide would still
// leave that duplicate text in the DOM for any `page.getByText(...)`-style
// query to match, and one already did (a desktop E2E test's broad regex
// locator started resolving to this hidden pill instead of the real,
// visible content it meant to find). No hydration-flash risk either:
// useIsMobile() is useSyncExternalStore-based, so the client's real value
// is available from the first client render, not a frame later.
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
          className="t-body shrink-0 rounded-full border border-border bg-card px-3 py-1.5 font-medium whitespace-nowrap text-foreground hover:bg-muted"
        >
          {section.label}
        </button>
      ))}
    </nav>
  );
}
