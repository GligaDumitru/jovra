import { SECTION_CAPS } from "@/lib/validations/resume";

// The pure half of scripts/db/resume-indexes.ts: what the `resumes`,
// `exportleases`, `deletedresumeentries` and `ratelimits` collections should have, what to change to get there, and the queries
// behind its report. No database and no "server-only" here, so the script
// can run it under plain Node and the unit tests can pin it.

export type IndexDefinition = {
  name: string;
  key: Record<string, number>;
  unique?: boolean;
  sparse?: boolean;
  expireAfterSeconds?: number;
  partialFilterExpression?: Record<string, unknown>;
};

// The indexes --apply is allowed to create, or put in place of a plain
// index on the same key. The two TTL indexes delete every document already
// past its age within about a minute of being built: that is why
// production never builds indexes on its own (autoIndex is off there).
// photo_pathname_1 deletes nothing; it backs the photo reference check
// (spec 0005, AC-10). expires_ttl is on `exportleases`, not `resumes`: it
// deletes export leases past their expiry (spec 0006, AC-4).
// user_active_updated deletes nothing; it serves the dashboard list
// (spec 0009, AC-6). deleted_at_ttl is on `deletedresumeentries`: it
// deletes a recently deleted entry after its 24 hour window (spec 0011,
// AC-8).
const MANAGED_INDEXES: ReadonlySet<string> = new Set([
  "archived_ttl",
  "anon_draft_ttl",
  "photo_pathname_1",
  "user_active_updated",
  "expires_ttl",
  "deleted_at_ttl",
]);

type IndexChange =
  | { kind: "drop"; name: string; reason: string }
  | { kind: "create"; index: IndexDefinition; reason: string };

export type IndexPlan = { changes: IndexChange[]; notes: string[] };

// The name MongoDB gives an index declared without one: `<field>_<order>`
// per key field, joined by `_` (`deletedAt_1`).
function defaultIndexName(key: Record<string, unknown>): string {
  return Object.entries(key)
    .map(([field, order]) => `${field}_${String(order)}`)
    .join("_");
}

// Mongoose's schema.indexes() gives [fields, options] pairs; this keeps
// only what MongoDB stores on an index, in the shape listIndexes returns.
// An index declared with no name (a field's `index: true`) gets the
// default one MongoDB would build it under; it is never in MANAGED_INDEXES,
// so it is reported, never applied.
export function toIndexDefinitions(
  schemaIndexes: [Record<string, unknown>, Record<string, unknown>][],
): IndexDefinition[] {
  return schemaIndexes.map(([key, options]) => ({
    name: typeof options.name === "string" ? options.name : defaultIndexName(key),
    key: key as Record<string, number>,
    ...(options.unique === true && { unique: true }),
    ...(options.sparse === true && { sparse: true }),
    ...(typeof options.expireAfterSeconds === "number" && {
      expireAfterSeconds: options.expireAfterSeconds,
    }),
    ...(options.partialFilterExpression !== undefined && {
      partialFilterExpression: options.partialFilterExpression as Record<string, unknown>,
    }),
  }));
}

// Key order matters to MongoDB ({ a: 1, b: 1 } is not { b: 1, a: 1 }), so
// JSON text is the right comparison for both objects here.
function sameKey(a: IndexDefinition, b: IndexDefinition): boolean {
  return JSON.stringify(a.key) === JSON.stringify(b.key);
}

function sameOptions(a: IndexDefinition, b: IndexDefinition): boolean {
  return (
    Boolean(a.unique) === Boolean(b.unique) &&
    Boolean(a.sparse) === Boolean(b.sparse) &&
    a.expireAfterSeconds === b.expireAfterSeconds &&
    JSON.stringify(a.partialFilterExpression) === JSON.stringify(b.partialFilterExpression)
  );
}

// No TTL, no filter, no uniqueness: an index that only speeds up lookups,
// safe to replace with a TTL index on the same key.
function isPlain(index: IndexDefinition): boolean {
  return (
    !index.unique &&
    !index.sparse &&
    index.expireAfterSeconds === undefined &&
    index.partialFilterExpression === undefined
  );
}

export function describeIndex(index: IndexDefinition): string {
  const options = [
    index.unique && "unique",
    index.sparse && "sparse",
    index.expireAfterSeconds !== undefined && `TTL ${index.expireAfterSeconds}s`,
    index.partialFilterExpression && `partial ${JSON.stringify(index.partialFilterExpression)}`,
  ].filter(Boolean);
  return `${index.name} ${JSON.stringify(index.key)}${options.length ? ` (${options.join(", ")})` : ""}`;
}

// Changes only the managed indexes: creates a missing one, and puts it
// in place of a plain index on the same key (the old `archivedAt_1`) or of
// an older definition under its own name. Anything else that differs is
// reported and left alone; changing a unique index, or dropping one the
// model does not know about, is not something to do from a report.
export function planIndexChanges(live: IndexDefinition[], declared: IndexDefinition[]): IndexPlan {
  const changes: IndexChange[] = [];
  const notes: string[] = [];
  const accounted = new Set<string>(["_id_"]);

  for (const want of declared) {
    const byName = live.find((index) => index.name === want.name);
    const byKey = live.find((index) => index.name !== want.name && sameKey(index, want));
    const managed = MANAGED_INDEXES.has(want.name);

    if (byName) {
      accounted.add(byName.name);
      if (sameKey(byName, want) && sameOptions(byName, want)) {
        continue;
      }
      if (managed) {
        changes.push({
          kind: "drop",
          name: byName.name,
          reason: `live definition differs: ${describeIndex(byName)}`,
        });
        changes.push({ kind: "create", index: want, reason: "replaces the old definition" });
      } else {
        notes.push(
          `${want.name} differs from the model (live: ${describeIndex(byName)}); left alone`,
        );
      }
      continue;
    }

    if (byKey) {
      accounted.add(byKey.name);
      if (managed && isPlain(byKey)) {
        changes.push({
          kind: "drop",
          name: byKey.name,
          reason: `plain index on the key of ${want.name}`,
        });
        changes.push({ kind: "create", index: want, reason: `replaces ${byKey.name}` });
      } else if (managed && sameOptions(byKey, want)) {
        // The same index under the name MongoDB gave it: dropping it would
        // briefly lose what it does, so that stays a deliberate step.
        notes.push(
          `${want.name} is live as ${describeIndex(byKey)}; drop ${byKey.name} by hand, then run --apply`,
        );
      } else {
        notes.push(
          `${want.name} is missing; ${describeIndex(byKey)} holds its key, so it was left alone`,
        );
      }
      continue;
    }

    if (managed) {
      changes.push({ kind: "create", index: want, reason: "missing" });
    } else {
      notes.push(`${want.name} is missing; this script does not build it`);
    }
  }

  for (const index of live) {
    if (!accounted.has(index.name)) {
      notes.push(`${describeIndex(index)} is not declared by the model; left alone`);
    }
  }

  return { changes, notes };
}

function arraySize(path: string) {
  return { $cond: [{ $isArray: path }, { $size: path }, 0] };
}

// The largest entry count per capped list across every resume, archived
// ones included: a cap below a live count would refuse that resume's next
// save. A field that is missing or not an array counts as 0.
export function sectionCountPipeline() {
  return [
    {
      $group: {
        _id: null,
        links: { $max: arraySize("$links") },
        employment: { $max: arraySize("$employment") },
        education: { $max: arraySize("$education") },
        skills: { $max: arraySize("$skills") },
        languages: { $max: arraySize("$languages") },
        customSections: { $max: arraySize("$customSections") },
        customSectionItems: {
          $max: {
            $max: {
              $map: {
                input: { $cond: [{ $isArray: "$customSections" }, "$customSections", []] },
                as: "section",
                in: arraySize("$$section.items"),
              },
            },
          },
        },
        sectionOrder: { $max: arraySize("$sectionOrder") },
      },
    },
  ];
}

export type CapCheck = { section: keyof typeof SECTION_CAPS; largest: number; cap: number };

// An empty collection has no group at all, and an all empty list of
// custom sections has no max; both read as 0.
export function checkCaps(counts: Partial<Record<string, unknown>> | undefined): CapCheck[] {
  return (Object.keys(SECTION_CAPS) as (keyof typeof SECTION_CAPS)[]).map((section) => {
    const value = counts?.[section];
    return {
      section,
      largest: typeof value === "number" ? value : 0,
      cap: SECTION_CAPS[section],
    };
  });
}

// What building each TTL index would delete right away, so the report can
// say it before --apply does it. Same conditions as the indexes: an anon
// draft is one with a string anonId; a resume with archivedAt null is live.
export function expiryFilters(
  now: Date,
  anonRetentionSeconds: number,
  archivedRetentionSeconds: number,
) {
  return {
    anonDrafts: {
      anonId: { $type: "string" },
      updatedAt: { $lt: new Date(now.getTime() - anonRetentionSeconds * 1000) },
    },
    archived: {
      archivedAt: { $lt: new Date(now.getTime() - archivedRetentionSeconds * 1000) },
    },
  };
}

// The recently deleted entries the first pass of deleted_at_ttl removes
// once it exists, counted before --apply builds it (spec 0011, AC-8).
export function expiredDeletedEntriesFilter(now: Date, retentionSeconds: number) {
  return { deletedAt: { $lt: new Date(now.getTime() - retentionSeconds * 1000) } };
}
