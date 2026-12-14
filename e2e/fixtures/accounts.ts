import { createHash, randomUUID } from "node:crypto";

import mongoose from "mongoose";

import { UserModel } from "../../src/models/User";
import { E2E_MONGODB_URI } from "../env";
import { assertE2eMongoUri } from "../mongo-uri";

// Direct database access for specs about account state no page shows. Every
// account is new, so specs running side by side, and retries, never share one.
// Nothing removes them: they are few, and no other spec can run into them.

export async function connectAccounts() {
  assertE2eMongoUri(E2E_MONGODB_URI);
  await mongoose.connect(E2E_MONGODB_URI);
}

export async function disconnectAccounts() {
  await mongoose.disconnect();
}

export function uniqueEmail(label: string) {
  return `e2e-${label}-${randomUUID()}@jovra.test`;
}

export async function createAccount(label: string, fields: Record<string, unknown> = {}) {
  const account = await UserModel.create({
    email: uniqueEmail(label),
    name: "E2E Account",
    emailVerifiedAt: new Date(),
    ...fields,
  });
  return { id: account._id.toString(), email: account.email as string };
}

export function accountById(id: string) {
  return UserModel.findById(id).lean();
}

export function accountsByEmail(email: string) {
  return UserModel.find({ email }).lean();
}

export async function deleteAccount(id: string) {
  await UserModel.deleteOne({ _id: id });
}

// A token stored the way the app stores one: hash only, with an expiry.
export function storedToken(field: string) {
  const raw = randomUUID();
  return {
    raw,
    fields: {
      [`${field}Hash`]: createHash("sha256").update(raw).digest("hex"),
      [`${field}ExpiresAt`]: new Date(Date.now() + 60 * 60 * 1000),
    },
  };
}
