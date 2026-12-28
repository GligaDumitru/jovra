import type { CheckedSection } from "@/lib/resume/section-versions";

type PageSaver = {
  section?: CheckedSection;
  settle: () => Promise<"conflict" | "failed" | null>;
};

export type BlockedSaves = { reason: "conflict"; section: CheckedSection } | { reason: "failed" };

// The autosaves of the page on screen. A hidden or unmounted page takes
// its own out (see useAutosave).
const savers = new Set<PageSaver>();

export function registerSaver(saver: PageSaver) {
  savers.add(saver);
  return () => {
    savers.delete(saver);
  };
}

// Spec 0014, AC-9: before an export or a restore reads the database, send
// what is waiting and wait for what is in flight. Returns what is still not
// stored, or null when all is: the first section in `order` with an open
// conflict, otherwise any save, checked or not, that keeps failing.
export async function settlePageSaves(
  order: readonly CheckedSection[],
): Promise<BlockedSaves | null> {
  const results = await Promise.all(
    [...savers].map(async (saver) => ({ section: saver.section, blocked: await saver.settle() })),
  );
  const open = new Set(
    results.filter(({ blocked }) => blocked === "conflict").map(({ section }) => section),
  );
  const section = order.find((candidate) => open.has(candidate));
  if (section) {
    return { reason: "conflict", section };
  }
  return results.some(({ blocked }) => blocked === "failed") ? { reason: "failed" } : null;
}
