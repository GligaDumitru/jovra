import { randomUUID } from "node:crypto";

import mongoose from "mongoose";
import "server-only";

import { connectToDatabase } from "@/lib/db";
import { ExportLeaseModel } from "@/models/ExportLease";

// Longer than the worst render (45 s deadline plus 5 s close bound) and
// equal to the PDF routes' maxDuration, so a lease nobody released (a
// killed function) frees itself about when that function would have ended.
export const EXPORT_LEASE_MS = 60_000;

function isDuplicateKey(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === 11000;
}

// Takes the caller's lease, or returns null when a live one already exists.
//
// One upsert: the filter matches only a lease that has already expired, so
// a live lease makes the filter miss, the insert collides on _id, and the
// duplicate key error is the "already running" answer. Any other error is
// thrown: the export guard fails closed and starts no Chromium.
export async function acquireExportLease(key: string): Promise<string | null> {
  const token = randomUUID();
  const now = new Date();

  await connectToDatabase();

  try {
    await ExportLeaseModel.findOneAndUpdate(
      { _id: key, expiresAt: mongoose.trusted({ $lte: now }) },
      { $set: { token, expiresAt: new Date(now.getTime() + EXPORT_LEASE_MS), createdAt: now } },
      { upsert: true },
    );
  } catch (error) {
    if (isDuplicateKey(error)) {
      return null;
    }
    throw error;
  }
  return token;
}

// Matches on the token too, so a release that arrives late never removes a
// newer lease the same caller took after this one expired. Never throws:
// the export already happened, and the lease frees itself at expiry.
export async function releaseExportLease(key: string, token: string): Promise<void> {
  try {
    await connectToDatabase();
    await ExportLeaseModel.deleteOne({ _id: key, token });
  } catch (error) {
    console.error("Could not release the export lease", error instanceof Error ? error.name : "");
  }
}
