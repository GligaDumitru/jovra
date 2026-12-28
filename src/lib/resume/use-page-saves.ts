"use client";

import { toast } from "@/components/ui/toast";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { settlePageSaves } from "@/lib/resume/page-saves";
import type { CheckedSection } from "@/lib/resume/section-versions";

type SectionState = { conflict: unknown; changedAgain: boolean };

// What a builder page needs across its checked sections (spec 0014): the
// open conflicts in page order, and the step an export or a restore takes
// first. `settleSaves` resolves to false, with a toast saying why, when a
// conflict has to be answered or an edit could not be saved.
export function usePageSaves(
  saves: Partial<Record<CheckedSection, SectionState>>,
  order: readonly CheckedSection[],
) {
  const t = useUiText("Builder.conflict");

  const conflicts = order.flatMap((section) => {
    const save = saves[section];
    return save?.conflict ? [{ section, changedAgain: save.changedAgain }] : [];
  });

  async function settleSaves(): Promise<boolean> {
    const blocked = await settlePageSaves(order);
    if (!blocked) {
      return true;
    }
    toast.add({
      id: "saves-blocked",
      type: "error",
      ...(blocked.reason === "conflict"
        ? {
            title: t("blockedTitle"),
            description: t("blockedDescription", { section: t(`sections.${blocked.section}`) }),
          }
        : { title: t("unsavedTitle"), description: t("unsavedDescription") }),
      timeout: 4000,
    });
    return false;
  }

  return { conflicts, settleSaves };
}
