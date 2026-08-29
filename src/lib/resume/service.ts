import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import "server-only";

import { getSession } from "@/lib/auth/dal";
import { connectToDatabase } from "@/lib/db";
import {
  defaultPersonalDetails,
  type CoverLetterInput,
  type CustomSectionInput,
  type DeletedEntrySection,
  type EducationEntryInput,
  type EmploymentEntryInput,
  type LanguageEntryInput,
  type LayoutSettingsInput,
  type LinkEntryInput,
  type PersonalDetailsInput,
  type SkillEntryInput,
  type TemplateId,
  type TextSettingsInput,
} from "@/lib/validations/resume";
import { DeletedResumeEntryModel } from "@/models/DeletedResumeEntry";
import { ResumeModel } from "@/models/Resume";

import { ANON_DRAFT_COOKIE } from "./anon-cookie";

async function resolveIdentity() {
  const session = await getSession();
  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;
  return { userId, anonId };
}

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

// Read-time migration, same reasoning as resolveLinks below: any resume
// created before a personalDetails field existed (locale/dateOfBirth/
// showDateOfBirth/maritalStatus/showMaritalStatus, added for Epic 9) has
// that field genuinely absent from its stored document — .lean() reads
// return the raw DB document and do NOT backfill Mongoose schema defaults
// the way a full document instantiation would. Spreading the DB value over
// defaultPersonalDetails (not the other way around) fills exactly those
// gaps without touching any field the document actually has. Skipping this
// doesn't just mis-render — it breaks autosave outright: the missing field
// stays `undefined` in the form, and the server action's own
// personalDetailsSchema.safeParse() rejects `undefined` for a union/boolean
// field, so every save silently fails until the user happens to touch that
// exact field themselves.
export function resolvePersonalDetails(
  personalDetails: Partial<PersonalDetailsInput> | undefined,
): PersonalDetailsInput {
  return { ...defaultPersonalDetails, ...personalDetails };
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
  name?: string;
  personalDetails?: PersonalDetailsInput;
  links?: LinkEntryInput[];
  employment?: EmploymentEntryInput[];
  education?: EducationEntryInput[];
  skills?: SkillEntryInput[];
  languages?: LanguageEntryInput[];
  customSections?: CustomSectionInput[];
  sectionOrder?: string[];
  templateId?: TemplateId;
  accentColor?: string | null;
  textSettings?: TextSettingsInput;
  layoutSettings?: LayoutSettingsInput;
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

// Durable half of the undo story — see DeletedResumeEntry's own comment for
// why this exists as a separate, self-purging (TTL-indexed) collection
// rather than a field on the resume document itself. Fire-and-forget by
// design: a failure to record a tombstone should never be allowed to block
// the deletion the user actually asked for, so callers don't await this on
// the critical path of the delete itself (see the "current" callers in
// each *-form.tsx component).
export async function recordDeletedEntry(params: {
  section: DeletedEntrySection;
  data: unknown;
  customSectionId?: string;
}) {
  const { userId, anonId } = await resolveIdentity();
  if (!userId && !anonId) {
    return;
  }
  await connectToDatabase();
  await DeletedResumeEntryModel.create({
    userId: userId ?? null,
    anonId: anonId ?? null,
    section: params.section,
    customSectionId: params.customSectionId ?? null,
    data: params.data,
  });
}

export async function getRecentlyDeletedEntries() {
  const { userId, anonId } = await resolveIdentity();
  if (!userId && !anonId) {
    return [];
  }
  await connectToDatabase();
  const filter = userId ? { userId } : { anonId };
  return DeletedResumeEntryModel.find(filter).sort({ deletedAt: -1 }).lean();
}

// Deletes the tombstone and re-appends its data to the resume's matching
// array in one step — restoring is meant to be a one-shot action, not a
// two-step "peek then confirm" flow, matching how the 5s client-side undo
// itself feels instant.
export async function restoreDeletedEntry(id: string) {
  const { userId, anonId } = await resolveIdentity();
  if (!userId && !anonId) {
    throw new Error("No resume identity available to restore against");
  }
  await connectToDatabase();

  const filter = userId ? { userId } : { anonId };
  const tombstone = await DeletedResumeEntryModel.findOneAndDelete({ _id: id, ...filter });
  if (!tombstone) {
    return null;
  }

  if (tombstone.section === "custom") {
    if (tombstone.customSectionId) {
      await ResumeModel.updateOne(
        { ...filter, "customSections.id": tombstone.customSectionId },
        { $push: { "customSections.$.items": tombstone.data } },
      );
    }
    // customSectionId missing/no-longer-matching: the parent section was
    // itself removed since — documented no-op rather than reviving an
    // orphaned item into nothing.
  } else {
    await ResumeModel.updateOne(filter, { $push: { [tombstone.section]: tombstone.data } });
  }

  return tombstone;
}
