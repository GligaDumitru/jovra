import { Schema, model, models } from "mongoose";

// One live PDF export per caller (spec 0006, AC-4). The caller key is the
// primary key, so "one lease per caller" is MongoDB's own unique _id
// rather than a check this app could race.
//
// Correctness never waits on the TTL monitor: taking a lease treats one
// past `expiresAt` as free (src/lib/pdf/export-lease.ts). The TTL index
// only keeps the collection small. Like every index here it is applied by
// `pnpm db:resume-indexes --apply`, never at startup (autoIndex is off).
const exportLeaseSchema = new Schema(
  {
    // `user:<id>` or `ip:<address>`, the same key as callerKey().
    _id: { type: String },
    // A fresh UUID per export; a release only removes its own lease.
    token: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, required: true },
  },
  { timestamps: false },
);

exportLeaseSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "expires_ttl" });

export const ExportLeaseModel = models.ExportLease ?? model("ExportLease", exportLeaseSchema);
