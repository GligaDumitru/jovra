import { cookies } from "next/headers";
import { randomBytes, randomUUID } from "node:crypto";
import "server-only";

import { getSession } from "@/lib/auth/dal";
import { connectToDatabase } from "@/lib/db";
import { sanitizeHtml } from "@/lib/sanitize-html";
import type { ImportedResume } from "@/lib/validations/ai";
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
  type PhotoInput,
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

// Epic 7 — the shared "which document" filter every resume-scoped
// function below builds from the same three inputs (signed-in userId,
// anon-draft anonId, optional resumeId). Anon users never pass a
// resumeId — multi-document is signed-in-only, per the backlog's own
// "Anon-draft scope recommendation" (one draft, claimed on signup, no
// per-draft picker to build). A resumeId with no matching/owned document
// resolves to a filter that matches nothing, not an error here — callers
// decide how to react to a null/empty result.
function resumeFilter(userId: string | undefined, anonId: string | undefined, resumeId?: string) {
  if (userId) {
    return resumeId ? { _id: resumeId, userId } : { userId };
  }
  return { anonId };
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

  // Claiming attaches the draft as one more of this user's resumes rather
  // than requiring them to have zero already — multi-document (Epic 7)
  // means "already has a resume" is no longer the reason to skip this.
  anonResume.userId = userId;
  anonResume.anonId = null;
  await anonResume.save({ validateModifiedOnly: true });
}

// Epic 7 — resumeId-aware, ownership-checked when given. Without one
// (the legacy /builder entry point, or any as-yet-unmigrated caller),
// falls back to the signed-in user's most-recently-updated resume — never
// ambiguous even once someone has more than one, and exactly today's
// single-resume behavior for anyone who still only has one.
export async function getActiveResume(resumeId?: string) {
  // Read the session (a dynamic API, via cookies()) before touching the DB —
  // that's what lets Next bail this route to dynamic rendering during build
  // instead of actually attempting the DB connection at build time.
  const session = await getSession();
  await connectToDatabase();

  if (session?.user) {
    await claimAnonDraftIfPresent(session.user.id);
    if (resumeId) {
      return ResumeModel.findOne({
        _id: resumeId,
        userId: session.user.id,
        archivedAt: null,
      }).lean();
    }
    return ResumeModel.findOne({ userId: session.user.id, archivedAt: null })
      .sort({ updatedAt: -1 })
      .lean();
  }

  const anonId = (await cookies()).get(ANON_DRAFT_COOKIE)?.value;
  if (!anonId) {
    return null;
  }

  return ResumeModel.findOne({ anonId }).lean();
}

// Epic 7 — what the legacy no-id /builder and /builder/cover-letter
// routes redirect to for a signed-in user, so every mutating action from
// then on always has a real resumeId to operate against (never the
// ambiguous "whichever resume happens to match {userId}" case). Claims a
// pending anon draft first (same as getActiveResume), then resolves to
// the most-recently-updated resume, creating one if this is a genuinely
// new signed-in user with none yet — mirrors the exact "upsert on first
// save" behavior this app already had before multi-document existed, just
// made explicit up front instead of implicit in the first save.
export async function resolveDefaultResumeId(): Promise<string | null> {
  const session = await getSession();
  if (!session?.user) {
    return null;
  }
  await connectToDatabase();
  await claimAnonDraftIfPresent(session.user.id);

  const existing = await ResumeModel.findOne({ userId: session.user.id, archivedAt: null })
    .sort({ updatedAt: -1 })
    .select("_id")
    .lean();
  if (existing) {
    return String(existing._id);
  }

  const created = await ResumeModel.create({ userId: session.user.id });
  return String(created._id);
}

// Read-time migration, same reasoning as resolveLinks below: any resume
// created before a personalDetails field existed (locale/dateOfBirth/
// showDateOfBirth/maritalStatus/showMaritalStatus, added for Epic 9;
// nationality, added for Epic 14) has that field genuinely absent from
// its stored document — .lean() reads return the raw DB document and do
// NOT backfill Mongoose schema defaults the way a full document
// instantiation would. Spreading the DB value over defaultPersonalDetails
// (not the other way around) fills exactly those gaps without touching
// any field the document actually has. Skipping this doesn't just
// mis-render — it breaks autosave outright: the missing field stays
// `undefined` in the form, and the server action's own
// personalDetailsSchema.safeParse() rejects `undefined` for a
// union/boolean field, so every save silently fails until the user
// happens to touch that exact field themselves.
export function resolvePersonalDetails(
  personalDetails: Partial<PersonalDetailsInput> | undefined,
): PersonalDetailsInput {
  const resolved = { ...defaultPersonalDetails, ...personalDetails };
  // Backward-compat for a resume with a photo uploaded before `showPhoto`
  // existed (Epic 10 shipped first, this field later) — its absence on
  // that stored document must not read as "hide a photo the user already
  // made visible." defaultPersonalDetails' blanket `showPhoto: false` is
  // correct for a genuinely new resume (matches showDateOfBirth/
  // showMaritalStatus's own hidden-until-suggested default), but would
  // silently disappear every pre-existing photo overnight without this.
  if (personalDetails?.showPhoto === undefined && personalDetails?.photo?.url) {
    resolved.showPhoto = true;
  }
  return resolved;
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
  skillsShowLevel?: boolean;
  languagesShowLevel?: boolean;
  textSettings?: TextSettingsInput;
  layoutSettings?: LayoutSettingsInput;
  coverLetter?: CoverLetterInput;
};

// Epic 7 — resumeId optional and ownership-checked when present. Upsert
// only applies on the legacy no-id path (today's exact behavior: create
// the one resume on first save) — once a resumeId is given, a filter that
// matches nothing returns null rather than silently creating a new
// document at a caller-supplied id, so a stale/foreign id fails loudly
// instead of writing into existence a resume nobody asked for.
// `expectedUpdatedAt` backs stale-write detection across two tabs editing
// the same document (PRD §6.11) — advisory only, never a gate: the write
// below always proceeds regardless of what the pre-read finds, matching
// this project's advisory-first pattern everywhere else (see
// docs/jovra-vs-resume-io-prd-gap-analysis-3.md). The pre-read and the
// update aren't atomic with each other on purpose — this only needs to
// warn the user their tab's view was stale, not actually prevent the
// write (which per-field $set already makes safe for any *other* section,
// see that same doc's own note on why the real risk is narrow: two tabs
// editing the *same* section concurrently).
export async function saveResumeSection(
  input: ResumeSectionUpdate,
  resumeId?: string,
  expectedUpdatedAt?: string,
) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to save against");
  }

  const filter = resumeFilter(userId, anonId, resumeId);

  const before = expectedUpdatedAt
    ? await ResumeModel.findOne(filter).select("updatedAt").lean()
    : null;

  // runValidators — off by default on findOneAndUpdate — is what actually
  // makes the skills path's dedup validator (Resume.ts) fire on this write
  // path; without it, Mongoose schema validators never run here at all. A
  // real regression found the hard way (an E2E test genuinely broke, not
  // assumed): turning it on unconditionally also re-enables Mongoose's own
  // `required: true` on unrelated paths this app's own Zod validation
  // deliberately treats as advisory/non-blocking mid-edit (e.g. a brand
  // new employment entry's startDate, still blank while its title/company
  // are being typed) — every other section's save started throwing on
  // fields nobody was even touching. Scoped to only the `skills` path
  // actually being written this specific call, so nothing else regresses.
  const saved = await ResumeModel.findOneAndUpdate(
    filter,
    { $set: input },
    { upsert: !resumeId, new: true, runValidators: "skills" in input, context: "query" },
  ).lean();

  if (!saved) {
    return null;
  }

  // .getTime() on both sides, not a string/Date equality check — and
  // expectedUpdatedAt must be a real ISO string (Date.prototype.toString(),
  // used briefly here during development, truncates to *second*
  // precision, silently discarding milliseconds — every comparison would
  // then "mismatch" whenever the true value's ms component wasn't exactly
  // .000, which is nearly always. A real, 100%-reproducible false-positive
  // bug, not a race condition — confirmed by logging both sides during
  // development, not assumed. Every caller must pass/return `.toISOString()`.
  const conflict = Boolean(
    expectedUpdatedAt &&
    before?.updatedAt &&
    new Date(before.updatedAt).getTime() !== new Date(expectedUpdatedAt).getTime(),
  );

  return { ...saved, conflict };
}

export async function setSharing(enabled: boolean, resumeId?: string) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to update sharing for");
  }

  const filter = resumeFilter(userId, anonId, resumeId);
  const resume = await ResumeModel.findOne(filter);
  if (!resume) {
    throw new Error("No resume to share yet");
  }

  if (enabled && !resume.shareId) {
    resume.shareId = randomBytes(9).toString("base64url");
  }
  resume.sharingEnabled = enabled;
  await resume.save({ validateModifiedOnly: true });

  return {
    shareId: resume.shareId,
    sharingEnabled: resume.sharingEnabled,
    updatedAt: resume.updatedAt.toISOString(),
  };
}

// Epic 10 — sets/clears personalDetails.photo directly (immediate, like
// setSharing above — accentColor/templateId's own "direct per-click save"
// pattern, not the debounced autosave every other personalDetails field
// uses), so a slow autosave debounce can never leave the DB pointing at a
// blob that isn't actually uploaded yet. Scoped to just this one field via
// dot-path $set rather than round-tripping the whole personalDetails
// object, to avoid clobbering a concurrent in-flight autosave of some
// other field. `new: false` (Mongoose's default) returns the document as
// it was *before* the update — deliberately, so the caller (the Server
// Action) can del() the previous blob without a second read.
//
// upsert: !resumeId — same condition saveResumeSection already uses, for
// the same reason: an anon draft or a brand-new signed-in resume has no
// Resume document at all until *something* is saved into it, and photo
// shouldn't be the one field that can't be that first save. On upsert,
// `previous` legitimately comes back null (nothing existed to return) —
// only treat null as a real "not found" error on the explicit-resumeId
// path, where upsert is off and a non-matching id really does mean the
// resume is gone, not that this is the first save.
export async function setPhoto(photo: PhotoInput, resumeId?: string) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to update a photo for");
  }

  const filter = resumeFilter(userId, anonId, resumeId);
  // {new: true} to also hand back the post-update updatedAt (stale-write
  // detection, PRD §6.11 — see saveResumeSection's identical reasoning)
  // means the pre-update photo has to come from a separate read first,
  // rather than the single findOneAndUpdate call this used to be.
  const previous = await ResumeModel.findOne(filter).select("personalDetails.photo").lean();
  if (!previous && resumeId) {
    throw new Error("No resume to attach a photo to yet");
  }

  const saved = await ResumeModel.findOneAndUpdate(
    filter,
    { $set: { "personalDetails.photo": photo } },
    { upsert: !resumeId, new: true },
  ).lean();

  return {
    previousPhoto: previous?.personalDetails?.photo ?? null,
    updatedAt: saved?.updatedAt ? saved.updatedAt.toISOString() : null,
  };
}

// Marks the resume as freshly exported (Epic 7's dashboard "last exported"
// column) — called from both PDF export routes right after a successful
// render. Best-effort: a failure here should never fail the actual
// download, so callers wrap this in their own try/catch or fire-and-forget
// it rather than let it block the response.
export async function markResumeExported(resumeId?: string) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;
  if (!userId && !anonId) {
    return;
  }

  const filter = resumeFilter(userId, anonId, resumeId);
  await ResumeModel.updateOne(filter, { $set: { lastExportedAt: new Date() } });
}

// Public read — no auth, no anon-cookie check. Only returns a resume that
// exists, matches the shareId, AND has sharing currently enabled, so turning
// sharing off immediately 404s the old link without needing to invalidate it.
// Archived (soft-deleted) resumes are excluded too — sharing survives a
// resume being edited, but not it being trashed.
export async function getSharedResume(shareId: string) {
  await connectToDatabase();
  return ResumeModel.findOne({ shareId, sharingEnabled: true, archivedAt: null }).lean();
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
  resumeId?: string;
}) {
  const { userId, anonId } = await resolveIdentity();
  if (!userId && !anonId) {
    return;
  }
  await connectToDatabase();
  await DeletedResumeEntryModel.create({
    userId: userId ?? null,
    anonId: anonId ?? null,
    resumeId: params.resumeId ?? null,
    section: params.section,
    customSectionId: params.customSectionId ?? null,
    data: params.data,
  });
}

// Epic 7 — scoped to the specific resume once resumeId is known, so a
// tombstone from a *different* one of this user's resumes never shows up
// in "Recently deleted" while editing this one. Falls back to the old
// userId/anonId-only filter for the legacy no-id single-resume path,
// where every tombstone already belongs to the one resume anyway.
export async function getRecentlyDeletedEntries(resumeId?: string) {
  const { userId, anonId } = await resolveIdentity();
  if (!userId && !anonId) {
    return [];
  }
  await connectToDatabase();
  const filter: Record<string, unknown> = userId ? { userId } : { anonId };
  if (resumeId) {
    filter.resumeId = resumeId;
  }
  return DeletedResumeEntryModel.find(filter).sort({ deletedAt: -1 }).lean();
}

// Deletes the tombstone and re-appends its data to the resume's matching
// array in one step — restoring is meant to be a one-shot action, not a
// two-step "peek then confirm" flow, matching how the 5s client-side undo
// itself feels instant.
export async function restoreDeletedEntry(id: string, resumeId?: string) {
  const { userId, anonId } = await resolveIdentity();
  if (!userId && !anonId) {
    throw new Error("No resume identity available to restore against");
  }
  await connectToDatabase();

  const tombstoneFilter: Record<string, unknown> = userId ? { userId } : { anonId };
  if (resumeId) {
    tombstoneFilter.resumeId = resumeId;
  }
  const tombstone = await DeletedResumeEntryModel.findOneAndDelete({
    _id: id,
    ...tombstoneFilter,
  });
  if (!tombstone) {
    return null;
  }

  const resumeUpdateFilter = resumeFilter(userId, anonId, resumeId);

  if (tombstone.section === "custom") {
    if (tombstone.customSectionId) {
      await ResumeModel.updateOne(
        { ...resumeUpdateFilter, "customSections.id": tombstone.customSectionId },
        { $push: { "customSections.$.items": tombstone.data } },
      );
    }
    // customSectionId missing/no-longer-matching: the parent section was
    // itself removed since — documented no-op rather than reviving an
    // orphaned item into nothing.
  } else {
    await ResumeModel.updateOne(resumeUpdateFilter, {
      $push: { [tombstone.section]: tombstone.data },
    });
  }

  return tombstone;
}

// --- Multi-document dashboard (Epic 7) — all signed-in-only, matching the
// backlog's own scope decision that anon drafts stay single-document. ---

async function requireSignedInUserId(): Promise<string> {
  const session = await getSession();
  if (!session?.user?.id) {
    throw new Error("Sign in required");
  }
  return session.user.id;
}

export async function listUserResumes() {
  const session = await getSession();
  if (!session?.user) {
    return [];
  }
  await connectToDatabase();
  return ResumeModel.find({ userId: session.user.id, archivedAt: null })
    .sort({ updatedAt: -1 })
    .lean();
}

export async function listArchivedResumes() {
  const session = await getSession();
  if (!session?.user) {
    return [];
  }
  await connectToDatabase();
  return ResumeModel.find({ userId: session.user.id, archivedAt: { $ne: null } })
    .sort({ archivedAt: -1 })
    .lean();
}

export async function createResume() {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await ResumeModel.create({ userId });
  return String(resume._id);
}

// Onboarding wizard's final step (/builder/new) — same requireSignedInUserId
// gate as createResume above, called only once a real session exists
// (either GitHub or claimEmailAction's onboarding-claim provider), never for
// an anonymous visitor.
export async function createResumeFromOnboarding(input: {
  templateId: TemplateId;
  fullName: string;
  email: string;
}) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await ResumeModel.create({
    userId,
    templateId: input.templateId,
    personalDetails: { ...defaultPersonalDetails, fullName: input.fullName, email: input.email },
  });
  return String(resume._id);
}

// Deep clone, stripping identity/sharing fields that must never carry over
// (PRD §2.3 step 2's own default naming, and — critically — sharing state:
// a duplicate must never accidentally start out publicly shared just
// because the original was).
export async function duplicateResume(resumeId: string) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const original = await ResumeModel.findOne({ _id: resumeId, userId }).lean();
  if (!original) {
    throw new Error("Resume not found");
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructured only to omit them from `rest`
  const { _id, shareId, sharingEnabled, createdAt, updatedAt, archivedAt, ...rest } = original;
  const copy = await ResumeModel.create({
    ...rest,
    userId,
    name: `${original.name || "Resume"} copy`,
  });
  return String(copy._id);
}

// Resume import (docs/REBUILD_BACKLOG.md Epic 7 Tier 2) — the one write
// path in this file that assigns its own ids rather than trusting the
// client, since the source of this data is an AI extraction, not a form
// the user directly edited. Every array entry gets a fresh
// crypto.randomUUID() here (the AI's own schema, validations/ai.ts's
// importedResumeSchema, has no id field for it to invent). personalDetails
// is spread over defaultPersonalDetails rather than assigned directly —
// the AI schema only asks for the fields worth extracting (fullName,
// headline, email, phone, location, summary, nationality); photo/locale/
// dateOfBirth/showDateOfBirth/maritalStatus/showMaritalStatus all keep
// their real defaults, exactly as if the user had left them blank.
export async function createResumeFromImport(data: ImportedResume) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();

  // Every description field renders via dangerouslySetInnerHTML
  // (resume-preview.tsx) — every other write path sanitizes at this exact
  // boundary (saveEmploymentAction/saveEducationAction/
  // saveCustomSectionsAction in actions/resume.ts) before persisting, and
  // this one is no different just because the HTML came from a model
  // instead of Tiptap: nothing stops a PDF from containing adversarial
  // text aimed at the model, so the model's own HTML output is exactly as
  // untrusted as anything else that ends up in this field.
  const resume = await ResumeModel.create({
    userId,
    name: data.personalDetails.fullName || "Imported resume",
    personalDetails: { ...defaultPersonalDetails, ...data.personalDetails },
    links: data.links.map((link) => ({ ...link, id: randomUUID() })),
    employment: data.employment.map((entry) => ({
      ...entry,
      id: randomUUID(),
      description: sanitizeHtml(entry.description),
    })),
    education: data.education.map((entry) => ({
      ...entry,
      id: randomUUID(),
      description: sanitizeHtml(entry.description),
    })),
    skills: data.skills.map((entry) => ({ ...entry, id: randomUUID() })),
    languages: data.languages.map((entry) => ({ ...entry, id: randomUUID() })),
    customSections: data.customSections.map((section) => ({
      ...section,
      id: randomUUID(),
      items: section.items.map((item) => ({
        ...item,
        id: randomUUID(),
        description: sanitizeHtml(item.description),
      })),
    })),
  });
  return String(resume._id);
}

export async function renameResume(resumeId: string, name: string) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await ResumeModel.findOneAndUpdate(
    { _id: resumeId, userId },
    { $set: { name } },
    { new: true },
  ).lean();
  if (!resume) {
    throw new Error("Resume not found");
  }
  return resume;
}

export async function archiveResume(resumeId: string) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await ResumeModel.findOneAndUpdate(
    { _id: resumeId, userId },
    { $set: { archivedAt: new Date() } },
    { new: true },
  ).lean();
  if (!resume) {
    throw new Error("Resume not found");
  }
  return resume;
}

export async function restoreArchivedResume(resumeId: string) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await ResumeModel.findOneAndUpdate(
    { _id: resumeId, userId },
    { $set: { archivedAt: null } },
    { new: true },
  ).lean();
  if (!resume) {
    throw new Error("Resume not found");
  }
  return resume;
}
