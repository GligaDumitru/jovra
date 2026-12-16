import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));

import { acquireExportLease, EXPORT_LEASE_MS, releaseExportLease } from "@/lib/pdf/export-lease";
import { ExportLeaseModel } from "@/models/ExportLease";

const NOW = new Date("2026-12-16T10:00:00.000Z");

function duplicateKeyError() {
  return Object.assign(new Error("E11000 duplicate key error"), { code: 11000 });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("acquireExportLease", () => {
  // covers: spec 0006 AC-4
  it("upserts on the caller key, matching only an expired lease, and returns its token", async () => {
    const findOneAndUpdate = vi
      .spyOn(ExportLeaseModel, "findOneAndUpdate")
      .mockResolvedValue(null as never);

    const token = await acquireExportLease("user:u1");

    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    const [filter, update, options] = findOneAndUpdate.mock.calls[0] as unknown as [
      Record<string, unknown>,
      { $set: Record<string, unknown> },
      Record<string, unknown>,
    ];
    expect(filter._id).toBe("user:u1");
    // Wrapped, so sanitizeFilter keeps the operator (spec 0003).
    expect(filter.expiresAt).toEqual(mongoose.trusted({ $lte: NOW }));
    expect(update.$set).toEqual({
      token,
      expiresAt: new Date(NOW.getTime() + EXPORT_LEASE_MS),
      createdAt: NOW,
    });
    expect(options).toEqual({ upsert: true });
  });

  // covers: spec 0006 AC-4
  it("gives each export a fresh token", async () => {
    vi.spyOn(ExportLeaseModel, "findOneAndUpdate").mockResolvedValue(null as never);

    expect(await acquireExportLease("user:u1")).not.toBe(await acquireExportLease("user:u1"));
  });

  // covers: spec 0006 AC-4
  it("returns null when a live lease makes the insert collide on the key", async () => {
    vi.spyOn(ExportLeaseModel, "findOneAndUpdate").mockRejectedValue(duplicateKeyError());

    expect(await acquireExportLease("ip:203.0.113.7")).toBeNull();
  });

  // covers: spec 0006 AC-3
  it("throws any other error, so the guard fails closed", async () => {
    vi.spyOn(ExportLeaseModel, "findOneAndUpdate").mockRejectedValue(new Error("network"));

    await expect(acquireExportLease("user:u1")).rejects.toThrow("network");
  });

  it("lasts as long as the PDF routes may run", () => {
    expect(EXPORT_LEASE_MS).toBe(60_000);
  });
});

describe("releaseExportLease", () => {
  // covers: spec 0006 AC-4
  it("deletes only the lease holding its own token", async () => {
    const deleteOne = vi.spyOn(ExportLeaseModel, "deleteOne").mockResolvedValue({} as never);

    await releaseExportLease("user:u1", "token-1");

    expect(deleteOne).toHaveBeenCalledWith({ _id: "user:u1", token: "token-1" });
  });

  // covers: spec 0006 AC-4
  it("logs and swallows a failed release", async () => {
    vi.spyOn(ExportLeaseModel, "deleteOne").mockRejectedValue(new TypeError("down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(releaseExportLease("user:u1", "token-1")).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalledWith("Could not release the export lease", "TypeError");
  });
});

describe("ExportLeaseModel", () => {
  // covers: spec 0006 AC-4
  it("declares the expires_ttl index that deletes a lease once it expires", () => {
    expect(ExportLeaseModel.schema.indexes()).toEqual([
      [{ expiresAt: 1 }, expect.objectContaining({ expireAfterSeconds: 0, name: "expires_ttl" })],
    ]);
  });
});
