import mongoose from "mongoose";

import { sanitizeStoredResume, type StoredHtmlFields } from "@/lib/sanitize-html";
import { HTML_FIELD_MAX } from "@/lib/validations/resume";

// The pure half of scripts/db/stored-html.ts (spec 0004, AC-5): which
// stored HTML fields of one resume the sanitizer would change, which are
// over HTML_FIELD_MAX, and the one update that cleans a resume. No
// database here, so the unit tests can pin it.

export type StoredHtmlRow = StoredHtmlFields & {
  _id: unknown;
  updatedAt?: Date | null;
  personalDetails?: { summary?: unknown } | null;
};

// Only what the scan needs. Projecting a field inside an array keeps every
// element in place (as `{}` when it lacks the field), so the indexes in a
// path still point at the right entry.
export const STORED_HTML_PROJECTION = {
  updatedAt: 1,
  "employment.description": 1,
  "education.description": 1,
  "customSections.items.description": 1,
  "coverLetter.body": 1,
  // Whole entries: --apply writes the cleaned array back as one value.
  links: 1,
  // Plain text, reported when over the cap, never changed (spec 0005, AC-8).
  "personalDetails.summary": 1,
} as const;

// A string field set in place, or the whole `links` array (a dropped link
// shifts every index after it, so `$set` on `links.N.url` would be wrong).
type FieldChange = { path: string; value: string } | { path: "links"; value: unknown[] };
type OverCapField = { path: string; length: number };

export type StoredHtmlRowPlan = {
  resumeId: string;
  // Every changed or dropped path, `links.N.url` included, for the report.
  changedPaths: string[];
  // What --apply writes.
  changes: FieldChange[];
  overCap: OverCapField[];
};

function valueAtPath(doc: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        node !== null && typeof node === "object"
          ? (node as Record<string, unknown>)[key]
          : undefined,
      doc,
    );
}

// Every capped field of a row (the HTML fields and the plain text summary),
// as [path, value], strings only.
function htmlFields(row: StoredHtmlRow): [string, string][] {
  const fields: [string, unknown][] = [
    ...(row.employment ?? []).map(
      (entry, i) => [`employment.${i}.description`, entry.description] as [string, unknown],
    ),
    ...(row.education ?? []).map(
      (entry, i) => [`education.${i}.description`, entry.description] as [string, unknown],
    ),
    ...(row.customSections ?? []).flatMap((section, s) =>
      (section.items ?? []).map(
        (item, i) =>
          [`customSections.${s}.items.${i}.description`, item.description] as [string, unknown],
      ),
    ),
    ["coverLetter.body", row.coverLetter?.body],
    ["personalDetails.summary", row.personalDetails?.summary],
  ];
  return fields.filter((field): field is [string, string] => typeof field[1] === "string");
}

export function planStoredHtmlRow(row: StoredHtmlRow): StoredHtmlRowPlan {
  const { doc: clean, changed } = sanitizeStoredResume(row);
  const linkChanged = changed.some((path) => path.startsWith("links."));
  const changes: FieldChange[] = changed
    .filter((path) => !path.startsWith("links."))
    .map((path) => ({ path, value: valueAtPath(clean, path) as string }));
  if (linkChanged) {
    changes.push({ path: "links", value: [...(clean?.links ?? [])] });
  }
  return {
    resumeId: String(row._id),
    changedPaths: changed,
    changes,
    overCap: htmlFields(row)
      .filter(([, value]) => value.length > HTML_FIELD_MAX)
      .map(([path, value]) => ({ path, length: value.length })),
  };
}

// One update per resume, so a resume is cleaned whole or not at all. It
// matches the `updatedAt` the scan read, so a resume edited in between is
// left alone (matchedCount 0), and `timestamps: false` keeps `updatedAt`,
// and with it the anon draft 90 day clock, where it was.
export function storedHtmlUpdate(row: StoredHtmlRow, changes: readonly FieldChange[]) {
  return {
    filter: {
      _id: row._id,
      updatedAt: row.updatedAt === undefined ? mongoose.trusted({ $exists: false }) : row.updatedAt,
    },
    update: { $set: Object.fromEntries(changes.map(({ path, value }) => [path, value])) },
    options: { timestamps: false },
  };
}
