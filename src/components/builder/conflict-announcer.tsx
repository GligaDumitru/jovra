"use client";

import { useUiText } from "@/lib/i18n/ui-text-context";
import type { CheckedSection } from "@/lib/resume/section-versions";

// The one place a screen reader hears about a refused save (spec 0014,
// AC-3). Always on the page, empty until needed, and outside every tab, so
// it also speaks while Customize or the mobile Preview hides the banner.
export function ConflictAnnouncer({
  conflicts,
}: {
  conflicts: { section: CheckedSection; changedAgain: boolean }[];
}) {
  const t = useUiText("Builder.conflict");
  return (
    <div role="status" className="sr-only" data-conflict-announcer>
      {conflicts.map(({ section, changedAgain }) => (
        <p key={section}>
          {t(changedAgain ? "announcementAgain" : "announcement", {
            section: t(`sections.${section}`),
          })}
        </p>
      ))}
    </div>
  );
}
