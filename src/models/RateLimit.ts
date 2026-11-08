import { Schema, model, models } from "mongoose";

// Counters for the fixed-window limiter in lib/rate-limit.ts. MongoDB
// rather than a new Redis dependency: it is already provisioned, already
// in the request path, and its findOneAndUpdate upsert gives the one
// property a limiter actually needs — an atomic increment shared across
// every function instance. An in-process counter would reset on each cold
// start and be independently refillable per instance, which on Fluid
// Compute is barely a limit at all.
//
// One document per bucket per key per window, self-purging via the TTL
// index below, so the collection stays proportional to live traffic
// rather than growing forever.
const rateLimitSchema = new Schema({
  // `<bucket>:<key>:<windowStart>` — composed by the caller so the
  // increment is a single upsert on the primary key with no extra index.
  _id: { type: String },
  count: { type: Number, required: true, default: 0 },
  // The TTL monitor runs about once a minute, so documents outlive their
  // window slightly. Harmless: the window is part of the _id, so a stale
  // document is never read by the next window.
  expiresAt: { type: Date, required: true },
});

rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitModel = models.RateLimit ?? model("RateLimit", rateLimitSchema);
