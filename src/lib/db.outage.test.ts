import mongoose from "mongoose";
import { afterAll, describe, expect, it, vi } from "vitest";

// Spec 0009 AC-10, against the real driver: with buffering off and the
// database unreachable, nothing waits longer than the 5 second server
// selection timeout, and the error is one getSession treats as an outage
// (session_check_unavailable, spec 0002) rather than as a bug. Port 1 on
// the loopback address refuses every connection, so no network is needed.
vi.mock("@/lib/env", () => ({
  env: { MONGODB_URI: "mongodb://127.0.0.1:1/outage", NODE_ENV: "test" },
}));

import { connectToDatabase, isDatabaseUnreachable } from "@/lib/db";

const Probe = mongoose.model("OutageProbe", new mongoose.Schema({ name: String }));

afterAll(async () => {
  await mongoose.disconnect();
});

describe("with MongoDB unreachable", () => {
  it("refuses a query sent before the connection opens at once, then fails the connect as an outage", async () => {
    const connecting = connectToDatabase().then(
      () => null,
      (error: unknown) => error,
    );

    // Not queued: buffering would hold it for as long as the outage lasts.
    const started = Date.now();
    await expect(Probe.findOne({ name: "x" })).rejects.toThrow(/bufferCommands = false/);
    expect(Date.now() - started).toBeLessThan(1000);

    const error = await connecting;
    expect(Date.now() - started).toBeLessThan(7000);
    expect(isDatabaseUnreachable(error)).toBe(true);
  }, 15_000);

  it("tries again on the next call instead of keeping the failed attempt", async () => {
    const error = await connectToDatabase().then(
      () => null,
      (e: unknown) => e,
    );
    expect(isDatabaseUnreachable(error)).toBe(true);
  }, 15_000);
});
