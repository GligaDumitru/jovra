import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import "server-only";

import { getSession } from "@/lib/auth/dal";
import { connectToDatabase } from "@/lib/db";
import type {
  CoverLetterInput,
  CustomSectionInput,
  EducationEntryInput,
  EmploymentEntryInput,
  LinkEntryInput,
  PersonalDetailsInput,
  SkillEntryInput,
  TemplateId,
} from "@/lib/validations/resume";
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

// Read-time migration: personalDetails.website (removed from the Zod schema,
// still present on the Mongoose schema for exactly this) becomes the seed of
// a proper Links list the first time a resume is displayed, without needing
// a write/backfill pass — the field is only ever read here, never written
// back, and naturally stops mattering once the user's next personal-details
// save replaces the subdocument without it.
export function resolveLinks(resume: {
  links?: LinkEntryInput[];
  personalDetails?: { website?: string };
}): LinkEntryInput[] {
  if (resume.links && resume.links.length > 0) {
    return resume.links;
  }
  const legacyWebsite = resume.personalDetails?.website;
  if (!legacyWebsite) {
    return [];
  }
  return [{ id: "legacy-website", label: "Website", url: legacyWebsite, type: "other" }];
}

export type ResumeSectionUpdate = {
  personalDetails?: PersonalDetailsInput;
  links?: LinkEntryInput[];
  employment?: EmploymentEntryInput[];
  education?: EducationEntryInput[];
  skills?: SkillEntryInput[];
  customSections?: CustomSectionInput[];
  sectionOrder?: string[];
  templateId?: TemplateId;
  coverLetter?: CoverLetterInput;
};

export async function saveResumeSection(input: ResumeSectionUpdate) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to save against");
  }

  const filter = userId ? { userId } : { anonId };

  return ResumeModel.findOneAndUpdate(filter, { $set: input }, { upsert: true, new: true }).lean();
}

export async function setSharing(enabled: boolean) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to update sharing for");
  }

  const filter = userId ? { userId } : { anonId };
  const resume = await ResumeModel.findOne(filter);
  if (!resume) {
    throw new Error("No resume to share yet");
  }

  if (enabled && !resume.shareId) {
    resume.shareId = randomBytes(9).toString("base64url");
  }
  resume.sharingEnabled = enabled;
  await resume.save();

  return { shareId: resume.shareId, sharingEnabled: resume.sharingEnabled };
}

// Public read — no auth, no anon-cookie check. Only returns a resume that
// exists, matches the shareId, AND has sharing currently enabled, so turning
// sharing off immediately 404s the old link without needing to invalidate it.
export async function getSharedResume(shareId: string) {
  await connectToDatabase();
  return ResumeModel.findOne({ shareId, sharingEnabled: true }).lean();
}
