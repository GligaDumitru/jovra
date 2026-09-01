import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("mongoose", () => ({ default: { connect: vi.fn() } }));
vi.mock("@/lib/env", () => ({ env: { MONGODB_URI: "mongodb://localhost/test" } }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (global as any).mongooseCache = undefined;
});

describe("connectToDatabase", () => {
  it("connects once and reuses the cached connection on subsequent calls", async () => {
    const mongoose = (await import("mongoose")).default;
    const conn = { readyState: 1 };
    vi.mocked(mongoose.connect).mockResolvedValue(conn as never);

    const { connectToDatabase } = await import("@/lib/db");
    const first = await connectToDatabase();
    const second = await connectToDatabase();

    expect(first).toBe(conn);
    expect(second).toBe(conn);
    expect(mongoose.connect).toHaveBeenCalledTimes(1);
    expect(mongoose.connect).toHaveBeenCalledWith("mongodb://localhost/test");
  });

  it("reuses an in-flight connection promise for concurrent callers", async () => {
    const mongoose = (await import("mongoose")).default;
    const conn = { readyState: 1 };
    vi.mocked(mongoose.connect).mockResolvedValue(conn as never);

    const { connectToDatabase } = await import("@/lib/db");
    const [first, second] = await Promise.all([connectToDatabase(), connectToDatabase()]);

    expect(first).toBe(conn);
    expect(second).toBe(conn);
    expect(mongoose.connect).toHaveBeenCalledTimes(1);
  });
});
