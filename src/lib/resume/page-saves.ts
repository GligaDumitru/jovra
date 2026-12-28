import type { CheckedSection } from "@/lib/resume/section-versions";

type PageSaver = {
  section?: CheckedSection;
  flush: () => Promise<void>;
  getState: () => { conflict: unknown };
};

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
// what is waiting and wait for what is in flight. Returns the first section
// in `order` that then has an open conflict, or null when all is settled.
export async function settlePageSaves(
  order: readonly CheckedSection[],
): Promise<CheckedSection | null> {
  await Promise.all([...savers].map((saver) => saver.flush()));
  const open = new Set(
    [...savers].filter((saver) => saver.getState().conflict).map(({ section }) => section),
  );
  return order.find((section) => open.has(section)) ?? null;
}
