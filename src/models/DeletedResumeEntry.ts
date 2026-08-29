import { Schema, model, models } from "mongoose";

// The durable half of the undo story (see use-undoable-remove.ts's own
// comment): the 5s client-side toast is purely a misclick guard, gone the
// moment it expires. This collection is what makes a deletion actually
// recoverable for a while after that — PRD §17.6's "operational safety net,
// not a marketed feature." One document per deleted entry, self-purging via
// the TTL index below, so there is no scheduled cleanup job to maintain.
const RETENTION_SECONDS = 60 * 60 * 24; // 24h — long enough for "wait, I didn't mean that" same-day regret, short enough this collection never meaningfully grows.

const deletedResumeEntrySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  anonId: { type: String, default: null, index: true },
  // Epic 7 — scopes a tombstone to the specific resume document it was
  // deleted from, so a signed-in user with multiple resumes never sees an
  // entry from resume A's "Recently deleted" panel while editing resume B.
  // `null` for anon-draft users (still single-document, no id to scope by)
  // and for any tombstone recorded before this field existed.
  resumeId: { type: Schema.Types.ObjectId, ref: "Resume", default: null, index: true },
  section: {
    type: String,
    // "languages" added for Epic 14 — was missing here even though it was
    // added everywhere else that epic touched (validations/resume.ts,
    // actions/resume.ts), so a deleted language's tombstone silently
    // failed this enum check and was never recorded. Real bug, fixed here.
    enum: ["employment", "education", "skills", "languages", "links", "custom"],
    required: true,
  },
  // Only set when section === "custom" — which custom section's items array
  // to restore into. If that section was itself deleted in the meantime,
  // restore is a documented no-op rather than reviving an orphaned section.
  customSectionId: { type: String, default: null },
  data: { type: Schema.Types.Mixed, required: true },
  deletedAt: { type: Date, default: Date.now },
});

deletedResumeEntrySchema.index({ deletedAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });

export const DeletedResumeEntryModel =
  models.DeletedResumeEntry ?? model("DeletedResumeEntry", deletedResumeEntrySchema);
