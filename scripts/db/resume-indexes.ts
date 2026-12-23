// Reports the indexes of the `resumes`, `exportleases`,
// `deletedresumeentries` and `ratelimits` collections and the largest entry
// count per capped resume section, and with --apply puts the managed
// indexes in place (the TTL indexes archived_ttl and anon_draft_ttl, and
// photo_pathname_1, see src/models/Resume.ts; the TTL index expires_ttl,
// see src/models/ExportLease.ts; the TTL index deleted_at_ttl, see
// src/models/DeletedResumeEntry.ts). The `ratelimits` indexes are report
// only: none of them is managed.
//
//   pnpm db:resume-indexes            report only, changes nothing
//   pnpm db:resume-indexes --apply    report, then make the changes listed
//
// Reads MONGODB_URI through src/lib/env.ts. A value already in the shell
// wins over .env.local, so pointing it at another database is
//   MONGODB_URI="<that database>" pnpm db:resume-indexes
//
// Production does not build indexes at startup (autoIndex is off there), so
// this is how index changes reach it. Building a TTL index deletes every
// document already past its age within about a minute; the report counts
// them first.

import mongoose from "mongoose";

import {
  checkCaps,
  describeIndex,
  expiredDeletedEntriesFilter,
  expiryFilters,
  type IndexDefinition,
  planIndexChanges,
  sectionCountPipeline,
  toIndexDefinitions,
} from "../../src/lib/resume/index-plan";

const apply = process.argv.includes("--apply");

try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local; the shell has to provide the variables.
}

// Imported after the env file is loaded: env.ts validates on import.
const { env } = await import("../../src/lib/env");
const { ANON_DRAFT_RETENTION_SECONDS, ARCHIVED_RESUME_RETENTION_SECONDS, ResumeModel } =
  await import("../../src/models/Resume");
const { ExportLeaseModel } = await import("../../src/models/ExportLease");
const { DeletedResumeEntryModel, RETENTION_SECONDS: DELETED_ENTRY_RETENTION_SECONDS } =
  await import("../../src/models/DeletedResumeEntry");
const { RateLimitModel } = await import("../../src/models/RateLimit");

// Every collection whose managed indexes this script owns.
const COLLECTIONS = [
  { collection: "resumes", model: ResumeModel },
  { collection: "exportleases", model: ExportLeaseModel },
  { collection: "deletedresumeentries", model: DeletedResumeEntryModel },
  { collection: "ratelimits", model: RateLimitModel },
] as const;

// This script decides what gets built, not Mongoose: with autoIndex on,
// just connecting would build the TTL indexes without --apply.
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);

await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });

try {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Connected without a database handle");
  }
  const resumes = db.collection("resumes");
  console.log(`Database: ${db.databaseName}`);
  console.log(apply ? "Mode: --apply (changes will be made)\n" : "Mode: report only\n");

  const [counts] = await resumes.aggregate(sectionCountPipeline()).toArray();
  console.log(
    `Largest entry count per section (${await resumes.estimatedDocumentCount()} resumes):`,
  );
  let overCap = false;
  for (const { section, largest, cap } of checkCaps(counts)) {
    const flag = largest > cap ? "  OVER CAP: raise the cap above this before shipping" : "";
    overCap ||= largest > cap;
    console.log(`  ${section.padEnd(20)} ${String(largest).padStart(5)}  cap ${cap}${flag}`);
  }

  const filters = expiryFilters(
    new Date(),
    ANON_DRAFT_RETENTION_SECONDS,
    ARCHIVED_RESUME_RETENTION_SECONDS,
  );
  console.log("\nAlready past their age (deleted soon after the TTL index exists):");
  console.log(
    `  anon drafts not updated for 90 days  ${await resumes.countDocuments(filters.anonDrafts)}`,
  );
  console.log(
    `  resumes archived over 30 days ago     ${await resumes.countDocuments(filters.archived)}`,
  );
  const expiredDeletedEntries = await db
    .collection("deletedresumeentries")
    .countDocuments(expiredDeletedEntriesFilter(new Date(), DELETED_ENTRY_RETENTION_SECONDS));
  console.log(
    `  deleted entries older than ${DELETED_ENTRY_RETENTION_SECONDS / 3600} hours    ${expiredDeletedEntries}`,
  );

  for (const { collection: name, model } of COLLECTIONS) {
    const collection = db.collection(name);
    // A collection nothing has written to yet does not exist (autoCreate
    // is off), and has no indexes; creating the first index creates it.
    const exists = (await db.listCollections({ name }, { nameOnly: true }).toArray()).length > 0;
    const live = exists ? ((await collection.indexes()) as unknown as IndexDefinition[]) : [];
    const declared = toIndexDefinitions(
      model.schema.indexes() as [Record<string, unknown>, Record<string, unknown>][],
    );

    console.log(`\nLive indexes on ${name}${exists ? "" : " (collection does not exist yet)"}:`);
    for (const index of live) {
      console.log(`  ${describeIndex(index)}`);
    }

    const plan = planIndexChanges(live, declared);
    for (const note of plan.notes) {
      console.log(`Note: ${note}`);
    }

    if (plan.changes.length === 0) {
      console.log(`Indexes on ${name}: nothing to change.`);
      continue;
    }
    console.log(apply ? `Applying on ${name}:` : `--apply would, on ${name}:`);
    for (const change of plan.changes) {
      const what =
        change.kind === "drop" ? `drop ${change.name}` : `create ${describeIndex(change.index)}`;
      console.log(`  ${what}  (${change.reason})`);
      if (!apply) {
        continue;
      }
      if (change.kind === "drop") {
        await collection.dropIndex(change.name);
      } else {
        const { key, ...options } = change.index;
        await collection.createIndex(key as Record<string, 1>, options);
      }
      console.log("    done");
    }
  }

  if (overCap) {
    process.exitCode = 1;
  }
} finally {
  await mongoose.disconnect();
}
