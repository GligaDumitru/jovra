// Finds resume photo blobs that no resume uses any more, and with --apply
// deletes them (spec 0005, AC-11). Prints counts only, never a pathname
// unless --list is given, never a URL or any resume content.
//
//   pnpm blob:orphans            counts only, changes nothing
//   pnpm blob:orphans --list     also prints the orphan pathnames
//   pnpm blob:orphans --apply    deletes the orphans, in batches of 100
//   --allow-many                 with --apply, overrides the reference and
//                                share guards below, after a manual check
//
// Reads MONGODB_URI and BLOB_READ_WRITE_TOKEN from the shell or .env.local
// through its own small check below, and not through src/lib/env.ts: the
// daily GitHub workflow (.github/workflows/blob-orphans.yml) has these two
// secrets and none of the app's others, which env.ts would require. This is
// the one narrow exception to the AGENTS.md rule, on purpose.
//
// Safety:
// - It refuses to run unless the connected database is SWEEP_EXPECTED_DB
//   (default jovra_preprod). --apply also refuses when `resumes` is empty,
//   when there are orphans but not one listed photo is referenced, or when
//   orphans are over half of the photos and more than 50 (applyRefusal in
//   orphan-plan.ts), so a wrong or broken reference read cannot make every
//   photo look unused. --allow-many overrides the last two.
// - The whole store is listed first and the references read second, so a
//   photo uploaded in between is either too new or already referenced.
// - A blob is only an orphan after 24 hours, and only when its pathname is
//   one uploadPhotoAction makes.
// - Any failure while listing or reading references deletes nothing and
//   exits 1. A failed delete batch is reported, the rest still run, and
//   the run exits 1.

import { del, list } from "@vercel/blob";
import mongoose from "mongoose";
import { z } from "zod";

import {
  applyRefusal,
  type ApplyRefusal,
  inBatches,
  type ListedBlob,
  planOrphans,
} from "../../src/lib/photo/orphan-plan";

const PHOTO_PREFIX = "resume-photos/";
const apply = process.argv.includes("--apply");
const listOrphans = process.argv.includes("--list");
const allowMany = process.argv.includes("--allow-many");

const REFUSAL_MESSAGES: Record<ApplyRefusal, string> = {
  empty_resumes: "The resumes collection is empty; refusing to delete anything.",
  no_references:
    "There are orphans but no listed photo is referenced by any resume. That looks like a wrong database or a renamed field; refusing to delete anything. Check the counts, then rerun with --allow-many if they are right.",
  too_many:
    "More than half of the photos would be deleted. Refusing; check the counts, then rerun with --allow-many if they are right.",
};

try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local; the shell has to provide the variables.
}

const parsedEnv = z
  .object({
    MONGODB_URI: z.string().min(1),
    BLOB_READ_WRITE_TOKEN: z.string().min(1),
    SWEEP_EXPECTED_DB: z.string().min(1).default("jovra_preprod"),
  })
  .safeParse(process.env);
if (!parsedEnv.success) {
  // Names only, never values.
  const missing = parsedEnv.error.issues.map((issue) => issue.path.join("."));
  console.error(`Missing or empty: ${missing.join(", ")}. Nothing was done.`);
  process.exit(1);
}
const { MONGODB_URI, BLOB_READ_WRITE_TOKEN: token, SWEEP_EXPECTED_DB } = parsedEnv.data;

async function listAllPhotoBlobs(): Promise<ListedBlob[]> {
  const blobs: ListedBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: PHOTO_PREFIX, cursor, limit: 1000, token });
    for (const blob of page.blobs) {
      blobs.push({ pathname: blob.pathname, uploadedAt: new Date(blob.uploadedAt) });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

async function main(): Promise<number> {
  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 10_000, autoIndex: false });
  } catch {
    console.error("Could not connect to MongoDB. Nothing was done.");
    return 1;
  }

  try {
    const db = mongoose.connection.db;
    const databaseName = db?.databaseName;
    if (!db || databaseName !== SWEEP_EXPECTED_DB) {
      console.error(
        `Connected to "${databaseName ?? "(none)"}", expected "${SWEEP_EXPECTED_DB}". Nothing was done.`,
      );
      return 1;
    }
    console.log(`Database: ${databaseName}`);
    console.log(apply ? "Mode: --apply (orphans will be deleted)\n" : "Mode: report only\n");

    let blobs: ListedBlob[];
    let referenced: Set<string>;
    let resumeCount: number;
    try {
      // Listing first, references second (see the header).
      blobs = await listAllPhotoBlobs();
      const resumes = db.collection("resumes");
      resumeCount = await resumes.estimatedDocumentCount();
      const pathnames = await resumes.distinct("personalDetails.photo.pathname");
      referenced = new Set(pathnames.filter((value): value is string => typeof value === "string"));
    } catch (error) {
      console.error(
        `Listing blobs or reading references failed (${(error as Error).name}). Nothing was deleted.`,
      );
      return 1;
    }

    const plan = planOrphans(blobs, referenced, new Date());
    console.log(`Blobs listed:          ${plan.listed}`);
    console.log(`Referenced by a row:   ${plan.referenced}`);
    console.log(`Too new (under 24 h):  ${plan.tooNew}`);
    console.log(`Not a photo pathname:  ${plan.unmatched}`);
    console.log(`Orphans:               ${plan.orphans.length}`);
    console.log(`Rows holding a photo:  ${referenced.size}`);

    if (listOrphans && plan.orphans.length > 0) {
      console.log(`\nOrphans:\n${plan.orphans.map((pathname) => `  ${pathname}`).join("\n")}`);
    }

    const refusal = applyRefusal(plan, resumeCount, allowMany);
    if (!apply) {
      if (refusal) {
        console.log(`\n--apply would refuse: ${REFUSAL_MESSAGES[refusal]}`);
      } else if (plan.orphans.length > 0) {
        console.log("\n--apply would delete the orphans above, and nothing else.");
      }
      return 0;
    }
    if (refusal) {
      console.error(`\n${REFUSAL_MESSAGES[refusal]}`);
      return 1;
    }

    let deleted = 0;
    let failedBatches = 0;
    for (const batch of inBatches(plan.orphans)) {
      try {
        await del(batch, { token });
        deleted += batch.length;
      } catch (error) {
        failedBatches += 1;
        console.error(`A delete batch of ${batch.length} failed (${(error as Error).name}).`);
      }
    }
    console.log(`\nDeleted: ${deleted}`);
    if (failedBatches > 0) {
      console.error(`Failed batches: ${failedBatches}`);
      return 1;
    }
    return 0;
  } finally {
    await mongoose.disconnect();
  }
}

process.exitCode = await main();
