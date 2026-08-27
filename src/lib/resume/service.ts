import "server-only";
import { cookies } from "next/headers";

import { getSession } from "@/lib/auth/dal";
import { connectToDatabase } from "@/lib/db";
import type { PersonalDetailsInput } from "@/lib/validations/resume";
import { ResumeModel } from "@/models/Resume";

import { ANON_DRAFT_COOKIE } from "./anon-cookie";

async function claimAnonDraftIfPresent(userId: string) {
  const anonId = (await cookies()).get(ANON_DRAFT_COOKIE)?.value;
  if (!anonId) {
    return;
  }

  const anonResume = await ResumeModel.findOne({ anonId });
  if (!anonResume) {
    return;
  }

  const existing = await ResumeModel.findOne({ userId });
  if (existing) {
    // Already has a resume — don't silently overwrite it with the anon
    // draft. Just release the draft's identity; it's orphaned from here
    // (eligible for a future cleanup job) rather than merged over real data.
    anonResume.anonId = null;
    await anonResume.save();
    return;
  }

  anonResume.userId = userId;
  anonResume.anonId = null;
  await anonResume.save();
}

export async function getActiveResume() {
  // Read the session (a dynamic API, via cookies()) before touching the DB —
  // that's what lets Next bail this route to dynamic rendering during build
  // instead of actually attempting the DB connection at build time.
  const session = await getSession();
  await connectToDatabase();

  if (session?.user) {
    await claimAnonDraftIfPresent(session.user.id);
    return ResumeModel.findOne({ userId: session.user.id }).lean();
  }

  const anonId = (await cookies()).get(ANON_DRAFT_COOKIE)?.value;
  if (!anonId) {
    return null;
  }

  return ResumeModel.findOne({ anonId }).lean();
}

export async function saveResumeSection(input: { personalDetails?: PersonalDetailsInput }) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to save against");
  }

  const filter = userId ? { userId } : { anonId };

  const update: Record<string, unknown> = {};
  if (input.personalDetails) {
    update.personalDetails = input.personalDetails;
  }

  return ResumeModel.findOneAndUpdate(filter, { $set: update }, { upsert: true, new: true }).lean();
}
