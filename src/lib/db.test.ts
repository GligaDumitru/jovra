import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("mongoose", async (importOriginal) => {
  const { default: mongoose } = await importOriginal<typeof import("mongoose")>();
  return {
    default: { connect: vi.fn(), set: vi.fn(), Error: mongoose.Error, mongo: mongoose.mongo },
  };
});
const env = vi.hoisted(() => ({
  MONGODB_URI: "mongodb://localhost/test",
  NODE_ENV: "test" as string,
}));
vi.mock("@/lib/env", () => ({ env }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.resetModules();
  env.NODE_ENV = "test";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (global as any).mongooseCache = undefined;
});

describe("query filter sanitizing", () => {
  // Spec 0003 AC-4: on for every query, from the moment this module loads.
  it("turns sanitizeFilter on when the module loads, before any connection", async () => {
    const mongoose = (await import("mongoose")).default;

    await import("@/lib/db");

    expect(mongoose.set).toHaveBeenCalledWith("sanitizeFilter", true);
    expect(mongoose.connect).not.toHaveBeenCalled();
  });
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
    // Spec 0009 AC-10: pool settings, and no buffering of a query sent
    // before the connection is open.
    expect(mongoose.connect).toHaveBeenCalledWith("mongodb://localhost/test", {
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 10,
      maxIdleTimeMS: 60000,
      bufferCommands: false,
      autoIndex: false,
    });
  });

  // Spec 0003 AC-9: the app never builds indexes at startup, development
  // included (it shares production's database); the index script owns that.
  it("turns autoIndex off in development too", async () => {
    env.NODE_ENV = "development";
    const mongoose = (await import("mongoose")).default;
    vi.mocked(mongoose.connect).mockResolvedValue({ readyState: 1 } as never);

    const { connectToDatabase } = await import("@/lib/db");
    await connectToDatabase();

    expect(mongoose.connect).toHaveBeenCalledWith(
      "mongodb://localhost/test",
      expect.objectContaining({ autoIndex: false }),
    );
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

  it("tries again after a failed connection instead of remembering it", async () => {
    const mongoose = (await import("mongoose")).default;
    const conn = { readyState: 1 };
    vi.mocked(mongoose.connect)
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue(conn as never);

    const { connectToDatabase } = await import("@/lib/db");
    const failed = await Promise.allSettled([connectToDatabase(), connectToDatabase()]);
    expect(failed.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(mongoose.connect).toHaveBeenCalledTimes(1);

    expect(await connectToDatabase()).toBe(conn);
    expect(mongoose.connect).toHaveBeenCalledTimes(2);
  });
});

describe("isDatabaseUnreachable", () => {
  it("recognises server selection, network and DNS lookup failures", async () => {
    const mongoose = (await import("mongoose")).default;
    const { isDatabaseUnreachable } = await import("@/lib/db");

    const outages = [
      new mongoose.Error.MongooseServerSelectionError("down"),
      new mongoose.mongo.MongoServerSelectionError("down", {} as never),
      new mongoose.mongo.MongoNetworkError("reset"),
      new mongoose.mongo.MongoNetworkTimeoutError("timed out"),
      Object.assign(new Error("querySrv ETIMEOUT"), { code: "ETIMEOUT", syscall: "querySrv" }),
    ];
    expect(outages.map(isDatabaseUnreachable)).toEqual(outages.map(() => true));
  });

  it("does not recognise anything else", async () => {
    const mongoose = (await import("mongoose")).default;
    const { isDatabaseUnreachable } = await import("@/lib/db");

    const others = [
      new TypeError("bug"),
      new mongoose.Error.CastError("ObjectId", "x", "_id"),
      new mongoose.mongo.MongoServerError({ message: "bad auth", code: 18 }),
      Object.assign(new Error("ENOENT"), { code: "ENOENT", syscall: "open" }),
      "down",
      undefined,
    ];
    expect(others.map(isDatabaseUnreachable)).toEqual(others.map(() => false));
  });
});
