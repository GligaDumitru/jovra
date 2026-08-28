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
  section: {
    type: String,
    enum: ["employment", "education", "skills", "links", "custom"],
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
