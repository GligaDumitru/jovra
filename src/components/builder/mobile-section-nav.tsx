// Sticky "jump to section" strip for the mobile Edit tab. `sections`
// mirrors builder-shell.tsx's own section list; picking one scrolls to
// that section's DOM node and asks the caller to expand it.
//
// Rendered in the server HTML and hidden at `lg`+ with CSS (spec 0012,
// AC-8). It used to skip rendering via useIsMobile(), which kept the
// duplicate pill labels out of the desktop DOM but mounted the strip only
// after startup on a phone, pushing the forms down (a layout shift).
// Desktop e2e locators that could match a pill's label are scoped to the
// form instead.
export function MobileSectionNav({
  label,
  sections,
  onSelect,
}: {
  label: string;
  sections: { key: string; label: string }[];
  onSelect: (key: string) => void;
}) {
  return (
    <nav
      aria-label={label}
      className="sticky top-0 z-10 -mx-6 flex gap-2 overflow-x-auto border-b bg-background px-6 py-2 lg:hidden"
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
