import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

// Spec 0003 AC-4, on the real Mongoose rather than a mock: with
// sanitizeFilter on, an operator object a caller sent becomes a literal
// equality match, while an operator the code wraps in mongoose.trusted()
// keeps working. A separate Mongoose instance, so the global one other tests
// use is left alone.

function sanitizedFilter(filter: Record<string, unknown>) {
  const instance = new mongoose.Mongoose();
  instance.set("sanitizeFilter", true);
  const Resume = instance.model(
    "Resume",
    new instance.Schema({ shareId: String, shareExpiresAt: Date, archivedAt: Date }),
  );
  const query = Resume.find(filter);
  // The step Mongoose runs before sending any query: sanitize, then cast.
  // Private, but it is the one place the option is read.
  (query as unknown as { _castConditions(): void })._castConditions();
  return query.getFilter();
}

// trusted() marks an object with a hidden symbol key; compare only what
// MongoDB would see, the string keys and their values.
function operators(value: unknown) {
  return Object.fromEntries(Object.entries(value as object));
}

describe("sanitizeFilter", () => {
  it("turns an untrusted operator into a literal match", () => {
    expect(mongoose.sanitizeFilter({ shareId: { $ne: null } })).toEqual({
      shareId: { $eq: { $ne: null } },
    });
  });

  it("leaves a trusted operator alone", () => {
    const filter = { archivedAt: mongoose.trusted({ $ne: null }) };
    expect(operators(mongoose.sanitizeFilter(filter).archivedAt)).toEqual({ $ne: null });
  });

  it("sanitizes inside $or but keeps a trusted operator there", () => {
    const filter = {
      $or: [
        { shareExpiresAt: null },
        { shareExpiresAt: mongoose.trusted({ $gt: new Date(0) }) },
        { shareId: { $ne: null } },
      ],
    };
    const [, trusted, injected] = mongoose.sanitizeFilter(filter).$or as Record<string, unknown>[];
    expect(Object.keys(operators(trusted.shareExpiresAt))).toEqual(["$gt"]);
    expect((trusted.shareExpiresAt as { $gt: Date }).$gt.getTime()).toBe(0);
    expect(injected.shareId).toEqual({ $eq: { $ne: null } });
  });

  it("refuses a top level operator that is not a logical one", () => {
    expect(() => mongoose.sanitizeFilter({ $where: "true" })).toThrow(/not allowed/);
  });

  it("applies to a real query once the option is set", () => {
    const filter = sanitizedFilter({
      shareId: { $ne: null },
      archivedAt: mongoose.trusted({ $ne: null }),
    });
    expect(filter.shareId).toEqual({ $eq: { $ne: null } });
    expect(operators(filter.archivedAt)).toEqual({ $ne: null });
  });
});
