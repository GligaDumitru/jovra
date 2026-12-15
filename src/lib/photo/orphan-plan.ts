import { isTrustedPhotoPathname } from "@/lib/photo/photo-url";

// The pure half of scripts/blob/orphans.ts (spec 0005, AC-11): which photo
// blobs no resume uses any more. No network and no database here, so the
// unit tests can pin it.

export const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;
const ORPHAN_DELETE_BATCH = 100;

export type ListedBlob = { pathname: string; uploadedAt: Date };

export type OrphanPlan = {
  listed: number;
  referenced: number;
  tooNew: number;
  unmatched: number;
  orphans: string[];
};

// A blob is an orphan when its pathname is one uploadPhotoAction makes, no
// row holds it, and it is more than 24 hours old (an upload in flight has
// stored its blob but not yet written the row). Anything outside the
// pattern is counted and never touched.
export function planOrphans(
  blobs: readonly ListedBlob[],
  referencedPathnames: ReadonlySet<string>,
  now: Date,
): OrphanPlan {
  const plan: OrphanPlan = {
    listed: blobs.length,
    referenced: 0,
    tooNew: 0,
    unmatched: 0,
    orphans: [],
  };
  for (const blob of blobs) {
    if (!isTrustedPhotoPathname(blob.pathname)) {
      plan.unmatched += 1;
    } else if (referencedPathnames.has(blob.pathname)) {
      plan.referenced += 1;
    } else if (now.getTime() - blob.uploadedAt.getTime() <= ORPHAN_GRACE_MS) {
      plan.tooNew += 1;
    } else {
      plan.orphans.push(blob.pathname);
    }
  }
  return plan;
}

export function inBatches<T>(items: readonly T[], size = ORPHAN_DELETE_BATCH): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    batches.push(items.slice(start, start + size));
  }
  return batches;
}
