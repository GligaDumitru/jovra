import { Schema, model, models } from "mongoose";

// Durable half of the undo story — the client-side toast is just a misclick
// guard; this collection is what makes a deletion recoverable afterward,
// self-purging via the TTL index below.
export const RETENTION_SECONDS = 60 * 60 * 24; // 24h same-day regret window

// The most "recently deleted" entries one resume keeps. Past it, a deletion
// still happens but is not recorded, so it cannot be undone. Bounds what
// one account can store here; entries expire after 24h anyway.
export const MAX_DELETED_ENTRIES_PER_RESUME = 100;

const deletedResumeEntrySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  anonId: { type: String, default: null, index: true },
  // Scopes a tombstone to the resume it was deleted from, so a user with
  // multiple resumes doesn't see resume A's deletions while editing B.
  // `null` for anon-draft users and tombstones recorded before this existed.
  resumeId: { type: Schema.Types.ObjectId, ref: "Resume", default: null, index: true },
  section: {
    type: String,
    enum: ["employment", "education", "skills", "languages", "links", "custom"],
    required: true,
  },
  // Only set when section === "custom" — which custom section to restore
  // into. If that section was itself deleted meanwhile, restore is a no-op.
  customSectionId: { type: String, default: null },
  data: { type: Schema.Types.Mixed, required: true },
  deletedAt: { type: Date, default: Date.now },
});

// Named so scripts/db/resume-indexes.ts can match and apply it (spec 0011,
// AC-8); production never builds indexes at startup (autoIndex is off).
deletedResumeEntrySchema.index(
  { deletedAt: 1 },
  { expireAfterSeconds: RETENTION_SECONDS, name: "deleted_at_ttl" },
);

export const DeletedResumeEntryModel =
  models.DeletedResumeEntry ?? model("DeletedResumeEntry", deletedResumeEntrySchema);
