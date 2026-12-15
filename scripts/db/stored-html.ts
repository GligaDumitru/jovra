// Finds stored HTML that the sanitizer would change, links the link rule
// would change or drop (spec 0005, AC-6), and fields over the 20,000
// character cap, in every resume (spec 0004, AC-5). With --apply it cleans
// the fields that would change, writing `links` back as one whole array. It reports resume ids and field
// paths only, never content.
//
//   pnpm db:stored-html            report only, changes nothing
//   pnpm db:stored-html --apply    report, then clean what it listed
//
// Reads MONGODB_URI through src/lib/env.ts. A value already in the shell
// wins over .env.local, so pointing it at another database is
//   MONGODB_URI="<that database>" pnpm db:stored-html
//
// Every resume is scanned: signed in, anon and archived alike. --apply
// rewrites a resume in one update matched on the `updatedAt` it read, so
// one edited in between is skipped and listed, and it never moves
// `updatedAt`. It never trims or deletes an over cap field: the owner
// decides those by hand (that includes a plain text summary over the cap,
// spec 0005, AC-8). Run --apply from the same commit as the dry run,
// so the sanitizer that wrote the report is the one that cleans.

import mongoose from "mongoose";

import {
  planStoredHtmlRow,
  STORED_HTML_PROJECTION,
  type StoredHtmlRow,
  storedHtmlUpdate,
} from "../../src/lib/resume/stored-html-plan";

const apply = process.argv.includes("--apply");

try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local; the shell has to provide the variables.
}

// Imported after the env file is loaded: env.ts validates on import.
const { env } = await import("../../src/lib/env");
const { ResumeModel } = await import("../../src/models/Resume");

mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);

await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });

try {
  console.log(`Database: ${mongoose.connection.db?.databaseName}`);
  console.log(apply ? "Mode: --apply (changes will be made)\n" : "Mode: report only\n");

  let scanned = 0;
  const changedLines: string[] = [];
  const overCapLines: string[] = [];
  const toClean: { row: StoredHtmlRow; plan: ReturnType<typeof planStoredHtmlRow> }[] = [];

  const cursor = ResumeModel.find({}, STORED_HTML_PROJECTION).lean<StoredHtmlRow[]>().cursor();
  for await (const row of cursor) {
    scanned += 1;
    const plan = planStoredHtmlRow(row as StoredHtmlRow);
    for (const path of plan.changedPaths) {
      changedLines.push(`  ${plan.resumeId} ${path}`);
    }
    for (const { path, length } of plan.overCap) {
      overCapLines.push(`  ${plan.resumeId} ${path} ${length}`);
    }
    if (plan.changes.length > 0) {
      toClean.push({ row: row as StoredHtmlRow, plan });
    }
  }

  console.log(`Resumes scanned:              ${scanned}`);
  console.log(`Resumes the sanitizer changes: ${toClean.length}`);
  console.log(`Fields the sanitizer changes:  ${changedLines.length}`);
  console.log(`Fields over the cap:           ${overCapLines.length}`);

  if (changedLines.length > 0) {
    console.log("\nFields the sanitizer would change (resume id, path):");
    console.log(changedLines.join("\n"));
  }
  if (overCapLines.length > 0) {
    console.log("\nFields over 20,000 characters (resume id, path, length), never changed here:");
    console.log(overCapLines.join("\n"));
  }

  if (apply && toClean.length > 0) {
    let written = 0;
    const skipped: string[] = [];
    for (const { row, plan } of toClean) {
      const { filter, update, options } = storedHtmlUpdate(row, plan.changes);
      const result = await ResumeModel.updateOne(filter, update, options);
      if (result.matchedCount === 0) {
        skipped.push(plan.resumeId);
      } else {
        written += 1;
      }
    }
    console.log(`\nCleaned: ${written} resumes`);
    if (skipped.length > 0) {
      console.log(`Skipped, edited since the scan (run again to pick them up): ${skipped.length}`);
      console.log(skipped.map((id) => `  ${id}`).join("\n"));
    }
  } else if (!apply && toClean.length > 0) {
    console.log("\n--apply would clean the fields above, and nothing else.");
  }
} finally {
  await mongoose.disconnect();
}
