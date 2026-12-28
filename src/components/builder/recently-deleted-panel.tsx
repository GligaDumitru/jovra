"use client";

import { useState } from "react";

import { getRecentlyDeletedEntriesAction, restoreDeletedEntryAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";
import { LoadingSkeleton } from "@/components/ui/loading";
import { type UiText, useUiText } from "@/lib/i18n/ui-text-context";
import { useResumeId } from "@/lib/resume/resume-id-context";
import type { DeletedEntrySection } from "@/lib/validations/resume";

type Entry = {
  id: string;
  section: DeletedEntrySection;
  customSectionId: string | null;
  data: Record<string, unknown>;
  deletedAt: Date;
};

// Deliberately low-key — an "insurance policy," not a marketed feature (see
// the comment on DeletedResumeEntry). Restoring reloads the page rather than
// threading the restored value back through five separate forms' local
// state; a full reload of a resume builder page is cheap and this action is
// rare by design.
export function RecentlyDeletedPanel({
  beforeRestore,
}: {
  // Settles the page's saves first, since the reload would drop them; false
  // stops the restore (spec 0014, AC-9).
  beforeRestore: () => Promise<boolean>;
}) {
  const t = useUiText("Builder.recentlyDeleted");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const resumeId = useResumeId();

  async function handleOpen() {
    setOpen(true);
    if (entries !== null) {
      return;
    }
    setLoading(true);
    const result = await getRecentlyDeletedEntriesAction(resumeId);
    setEntries(result);
    setLoading(false);
  }

  async function handleRestore(id: string) {
    setRestoringId(id);
    if (!(await beforeRestore())) {
      setRestoringId(null);
      return;
    }
    await restoreDeletedEntryAction(id, resumeId);
    window.location.reload();
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={handleOpen} className="self-start">
        {t("title")}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3">
      <span className="t-body font-medium text-muted-foreground">{t("title")}</span>
      {loading && (
        <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <LoadingSkeleton className="h-4 w-32" />
              <LoadingSkeleton className="h-7 w-16 rounded-md" />
            </div>
          ))}
        </div>
      )}
      {!loading && entries?.length === 0 && (
        <p className="t-caption text-muted-foreground">{t("empty")}</p>
      )}
      {entries?.map((entry) => (
        <div key={entry.id} className="t-body flex items-center justify-between gap-2">
          <span className="text-muted-foreground">{describeEntry(entry, t)}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={restoringId === entry.id}
            onClick={() => handleRestore(entry.id)}
          >
            {restoringId === entry.id ? t("restoring") : t("restore")}
          </Button>
        </div>
      ))}
    </div>
  );
}

function describeEntry(entry: Entry, t: UiText): string {
  const data = entry.data;
  switch (entry.section) {
    case "employment":
      return ([data.title, data.company].filter(Boolean).join(" · ") ||
        t("kinds.employment")) as string;
    case "education":
      return ([data.degree, data.school].filter(Boolean).join(" · ") ||
        t("kinds.education")) as string;
    case "skills":
      return (data.name as string) || t("kinds.skills");
    case "languages":
      return (data.name as string) || t("kinds.languages");
    case "links":
      return (data.label as string) || (data.url as string) || t("kinds.links");
    case "custom":
      return (data.heading as string) || t("kinds.custom");
  }
}
