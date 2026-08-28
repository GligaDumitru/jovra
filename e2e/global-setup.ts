import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import { UserModel } from "../src/models/User";
import { E2E_MONGODB_URI, E2E_TEST_USER } from "./env";

// Hashes inline rather than importing src/lib/auth/password.ts: that module
// (correctly) imports "server-only", which throws when loaded outside
// Next.js's own server runtime — this script is a plain Node process.

// Seeds one pre-verified user directly against the DB (bypassing the real
// email-verification flow, which needs a live inbox) so login-dependent
// specs have a ready account. Runs once before the whole suite, against the
// dedicated jovra_e2e database — never jovra_preprod.
export default async function globalSetup() {
  await mongoose.connect(E2E_MONGODB_URI);

  await UserModel.findOneAndUpdate(
    { email: E2E_TEST_USER.email },
    {
      email: E2E_TEST_USER.email,
      name: E2E_TEST_USER.name,
      passwordHash: await bcrypt.hash(E2E_TEST_USER.password, 12),
      emailVerifiedAt: new Date(),
    },
    { upsert: true },
  );

  await mongoose.disconnect();
}
