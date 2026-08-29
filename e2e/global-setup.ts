import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import { ResumeModel } from "../src/models/Resume";
import { UserModel } from "../src/models/User";
import { E2E_BUILDER_USER, E2E_MONGODB_URI, E2E_SHARE_USER, E2E_TEST_USER } from "./env";

// Hashes inline rather than importing src/lib/auth/password.ts: that module
// (correctly) imports "server-only", which throws when loaded outside
// Next.js's own server runtime — this script is a plain Node process.
async function seedUser(user: { email: string; password: string; name: string }) {
  return UserModel.findOneAndUpdate(
    { email: user.email },
    {
      email: user.email,
      name: user.name,
      passwordHash: await bcrypt.hash(user.password, 12),
      emailVerifiedAt: new Date(),
    },
    { upsert: true, new: true },
  );
}

// Seeds pre-verified users directly against the DB (bypassing the real
// email-verification flow, which needs a live inbox) so login-dependent
// specs have ready accounts. Runs once before the whole suite, against the
// dedicated jovra_e2e database — never jovra_preprod. Separate accounts per
// spec file that mutates resume data (see env.ts) means their resume
// documents can be reset to a known state here without racing each other.
export default async function globalSetup() {
  await mongoose.connect(E2E_MONGODB_URI);

  const [, builderUser, shareUser] = await Promise.all([
    seedUser(E2E_TEST_USER),
    seedUser(E2E_BUILDER_USER),
    seedUser(E2E_SHARE_USER),
  ]);

  // Builder spec starts from a clean slate every run — no leftover
  // employment entries from a previous run to confuse its assertions.
  await ResumeModel.findOneAndUpdate(
    { userId: builderUser._id },
    {
      userId: builderUser._id,
      name: "Resume",
      templateId: "minimal",
      accentColor: null,
      textSettings: { fontFamily: null, lineHeight: null, fontSize: null },
      layoutSettings: {
        pageFormat: null,
        dateFormat: null,
        marginTopBottom: null,
        marginLeftRight: null,
        sectionGap: null,
        titleGap: null,
        entryGap: null,
        contentGap: null,
      },
      personalDetails: {},
      links: [],
      employment: [],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
      sectionOrder: ["employment", "education", "skills", "languages"],
      sharingEnabled: false,
    },
    { upsert: true },
  );

  // Sharing spec needs a resume that already exists (setSharing throws
  // otherwise) but sharing itself starts off each run.
  await ResumeModel.findOneAndUpdate(
    { userId: shareUser._id },
    {
      userId: shareUser._id,
      personalDetails: { fullName: "E2E Share User", headline: "QA Engineer" },
      sharingEnabled: false,
    },
    { upsert: true, setDefaultsOnInsert: true },
  );

  await mongoose.disconnect();
}
