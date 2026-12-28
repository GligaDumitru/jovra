import { z } from "zod";

// Server action arguments arrive as whatever JSON the caller sent, whatever
// the TypeScript signature says. An object in place of an id string would
// reach a Mongoose filter as a query operator ({ $ne: null } matches
// anything), and a malformed string throws a cast error (a 500). Every
// resume and tombstone id is parsed with this before it reaches a query.
export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i);

// The trailing `resumeId` most resume actions take. Absent means the anon
// draft (or, for a signed in caller, a refusal: writes must name a resume).
export const optionalResumeIdSchema = objectIdSchema.optional();

// The section counter a checked save started from (spec 0014). Required: a
// missing or malformed one (a tab opened before the counters shipped sends
// a date here) is refused, never read as 0.
export const expectedVersionSchema = z.number().int().min(0);

// Client generated ids for entries inside a resume (employment, skills,
// custom sections). Bounded so one entry cannot carry a huge key.
export const entryIdSchema = z.string().min(1).max(64);
