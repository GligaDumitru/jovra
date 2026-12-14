import { cookies } from "next/headers";
import { randomBytes, randomUUID } from "node:crypto";
import "server-only";

import { getSession } from "@/lib/auth/dal";
import { connectToDatabase } from "@/lib/db";
import { isTrustedPhotoPathname, isTrustedPhotoUrl } from "@/lib/photo/photo-url";
import { sanitizeHtml, sanitizeHtmlFields } from "@/lib/sanitize-html";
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

// Shared "which document" filter every resume-scoped function below
// builds from signed-in userId / anon-draft anonId / optional resumeId.
// Anon users never pass a resumeId — multi-document is signed-in-only.
// A resumeId with no matching document resolves to a filter that
// matches nothing, not an error — callers decide how to react.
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

  // Attaches as one more of this user's resumes rather than requiring
  // they have zero already — multi-document means that's no longer a
  // reason to skip claiming the draft.
  anonResume.userId = userId;
  anonResume.anonId = null;
  await anonResume.save({ validateModifiedOnly: true });
}

// resumeId-aware, ownership-checked when given. Without one, falls back
// to the signed-in user's most-recently-updated resume — never ambiguous
// once someone has more than one.
export async function getActiveResume(resumeId?: string) {
  // Read the session (a dynamic API) before touching the DB, so Next
  // bails this route to dynamic rendering instead of hitting the DB at
  // build time.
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

// What the legacy no-id /builder routes redirect to for a signed-in
// user, so every mutating action afterward has a real resumeId instead
// of the ambiguous "whichever resume matches {userId}". Claims a
// pending anon draft first, then resolves to (or creates) the
// most-recently-updated resume.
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

// Read-time migration: a resume created before some personalDetails
// field existed has that field genuinely absent from its stored
// document, since .lean() reads don't backfill Mongoose schema
// defaults. Spreading the DB value over defaultPersonalDetails fills
// the gap — skipping this breaks autosave, since the missing field
// stays `undefined` and personalDetailsSchema.safeParse() rejects that.
export function resolvePersonalDetails(
  personalDetails: Partial<PersonalDetailsInput> | undefined,
): PersonalDetailsInput {
  const resolved = { ...defaultPersonalDetails, ...personalDetails };

  // Read-side backstop for the photo SSRF. Every render surface — the
  // builder, the public share page, and the two /print pages Puppeteer
  // loads for PDF export — comes through here, so a URL that is not one
  // we issued is dropped before anything can fetch it. The write paths
  // already refuse to store one; this also covers values written before
  // they did.
  if (resolved.photo && !isTrustedPhotoUrl(resolved.photo.url)) {
    resolved.photo = null;
  }

  // Backward-compat: a resume with a photo uploaded before `showPhoto`
  // existed has that field absent, which must not read as "hide a photo
  // the user already made visible" — the default `false` is only
  // correct for a genuinely new resume.
  if (personalDetails?.showPhoto === undefined && resolved.photo?.url) {
    resolved.showPhoto = true;
  }
  return resolved;
}

// Read-time migration: personalDetails.website (removed from the Zod
// schema, kept on the Mongoose schema for this) seeds a real Links list
// the first time a resume is displayed. saveLinksAction clears it in the
// same update that writes the links array — the point at which the
// migrated value has been superseded by a real stored link. Until then
// it has to survive, since nothing else holds that URL, which is why
// clearing it is tied to the links save and not to every save.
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

// Dot-notation writes for individual personalDetails fields.
// savePersonalDetailsAction uses these instead of replacing the whole
// subdocument, because it is not allowed to write `photo` and a
// whole-subdocument $set would drop the stored one. `photo` itself is
// absent here by design — setPhoto owns that field.
type PersonalDetailsFieldUpdate = {
  [
    K in keyof Omit<PersonalDetailsInput, "photo"> as `personalDetails.${K}`
  ]?: PersonalDetailsInput[K];
} & {
  // Legacy, off-schema field — see resolveLinks. Only saveLinksAction
  // writes it, and only ever to clear it.
  "personalDetails.website"?: string;
};

export type ResumeSectionUpdate = PersonalDetailsFieldUpdate & {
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

// resumeId optional and ownership-checked when present. Upsert only
// applies on the legacy no-id path — once a resumeId is given, a filter
// matching nothing returns null instead of silently creating a document
// at a caller-supplied id, so a stale/foreign id fails loudly.
// `expectedUpdatedAt` backs stale-write detection across two tabs
// editing the same document — advisory only: the write always proceeds
// regardless of what the pre-read finds, it just warns the caller their
// view was stale.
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

  // runValidators is off by default on findOneAndUpdate, which is what
  // lets Mongoose's `required: true` stay non-blocking mid-edit (e.g. a
  // blank startDate while title/company are still being typed) —
  // enabling it unconditionally broke every other section's save on
  // untouched fields, so it's scoped to only the skills path (needs its
  // dedup validator to actually fire).
  const saved = await ResumeModel.findOneAndUpdate(
    filter,
    { $set: input },
    { upsert: !resumeId, new: true, runValidators: "skills" in input, context: "query" },
  ).lean();

  if (!saved) {
    return null;
  }

  // .getTime() on both sides, not string/Date equality — expectedUpdatedAt
  // must be a real ISO string, since Date.prototype.toString() truncates
  // to second precision and would false-positive on nearly every compare.
  const conflict = Boolean(
    expectedUpdatedAt &&
    before?.updatedAt &&
    new Date(before.updatedAt).getTime() !== new Date(expectedUpdatedAt).getTime(),
  );

  return { ...saved, conflict };
}

// Long enough not to interrupt an active job hunt, short enough that a
// link posted somewhere forgotten stops working. Re-enabling sharing or
// rotating the link starts a fresh window.
const SHARE_LINK_TTL_MS = 90 * 24 * 60 * 60 * 1000;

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
  // Stamped when a link starts sharing, not on every call that says
  // enabled. A second tab re-sending setSharing(true) on a link that is
  // already live would otherwise keep pushing its expiry out, which is a
  // renewal nobody asked for. Re-enabling after sharing was off, or on a
  // window that has already run out, is an explicit act and does restart
  // the clock; a legacy link with no expiry at all keeps none until then.
  const windowHasRunOut = Boolean(resume.shareExpiresAt && resume.shareExpiresAt <= new Date());
  if (enabled && (!resume.sharingEnabled || windowHasRunOut)) {
    resume.shareExpiresAt = new Date(Date.now() + SHARE_LINK_TTL_MS);
  }
  resume.sharingEnabled = enabled;
  await resume.save({ validateModifiedOnly: true });

  return {
    shareId: resume.shareId,
    sharingEnabled: resume.sharingEnabled,
    shareExpiresAt: resume.shareExpiresAt ? resume.shareExpiresAt.toISOString() : null,
    updatedAt: resume.updatedAt.toISOString(),
  };
}

// Invalidates the old link and issues a new one. Until now the only way
// to revoke a link that had been forwarded further than intended was to
// turn sharing off entirely, which also took it away from everyone the
// owner did mean to share it with.
export async function rotateShareLink(resumeId?: string) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to rotate a share link for");
  }

  const resume = await ResumeModel.findOne(resumeFilter(userId, anonId, resumeId));
  if (!resume) {
    throw new Error("No resume to rotate a share link for");
  }

  resume.shareId = randomBytes(9).toString("base64url");
  resume.shareExpiresAt = new Date(Date.now() + SHARE_LINK_TTL_MS);
  await resume.save({ validateModifiedOnly: true });

  return {
    shareId: resume.shareId,
    sharingEnabled: resume.sharingEnabled,
    shareExpiresAt: resume.shareExpiresAt.toISOString(),
    updatedAt: resume.updatedAt.toISOString(),
  };
}

// Sets/clears personalDetails.photo immediately (not the debounced
// autosave every other field uses), so autosave's debounce can never
// leave the DB pointing at a blob that isn't actually uploaded yet.
// The same identity and ownership checks setPhoto below performs, exposed
// so the upload action can run them *before* it writes anything to blob
// storage. setPhoto throws on a caller with no identity, or on a resumeId
// they do not own — but a throw there is too late: the object is already
// public, permanent and referenced by no database row, so nothing will
// ever clean it up.
//
// Mirrors setPhoto's upsert rule rather than inventing its own: with no
// resumeId an identity is enough (an anon draft has no document until
// something is saved into it), and only an explicit resumeId has to
// resolve to a resume the caller owns.
export async function canAttachPhoto(resumeId?: string): Promise<boolean> {
  const { userId, anonId } = await resolveIdentity();
  if (!userId && !anonId) {
    return false;
  }
  if (!resumeId) {
    return true;
  }
  await connectToDatabase();
  const owned = await ResumeModel.findOne(resumeFilter(userId, anonId, resumeId))
    .select("_id")
    .lean();
  return Boolean(owned);
}

// Scoped to just this field via dot-path $set to avoid clobbering a
// concurrent autosave of some other field.
//
// upsert: !resumeId, same as saveResumeSection — an anon draft or
// brand-new resume has no document at all until something is saved
// into it. On upsert, `previous` legitimately comes back null; only
// treat null as a real error on the explicit-resumeId path.
export async function setPhoto(photo: PhotoInput, resumeId?: string) {
  const session = await getSession();
  await connectToDatabase();

  const userId = session?.user?.id;
  const anonId = userId ? undefined : (await cookies()).get(ANON_DRAFT_COOKIE)?.value;

  if (!userId && !anonId) {
    throw new Error("No resume identity available to update a photo for");
  }

  // Defense in depth: setPhoto is only ever called with what Vercel Blob
  // just returned, so this should never fire — but it is the one function
  // that writes the field, and the field is the SSRF sink.
  if (photo && (!isTrustedPhotoUrl(photo.url) || !isTrustedPhotoPathname(photo.pathname))) {
    throw new Error("Refusing to store a photo that is not a Jovra blob");
  }

  const filter = resumeFilter(userId, anonId, resumeId);
  // {new: true} below (for stale-write detection) means the pre-update
  // photo needs its own separate read first.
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

// Marks the resume as freshly exported (dashboard's "last exported"
// column). Best-effort: a failure here should never fail the actual
// download, so callers try/catch or fire-and-forget this.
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

// Public read — no auth. Only returns a resume matching shareId with
// sharing currently enabled, so turning sharing off immediately 404s the
// old link. Archived (soft-deleted) resumes are excluded too.
export async function getSharedResume(shareId: string) {
  await connectToDatabase();
  // shareExpiresAt null means a link issued before expiry existed — those
  // keep working rather than breaking on deploy; every link issued since
  // carries a date and stops at it.
  return ResumeModel.findOne({
    shareId,
    sharingEnabled: true,
    archivedAt: null,
    $or: [{ shareExpiresAt: null }, { shareExpiresAt: { $gt: new Date() } }],
  }).lean();
}

// Durable half of the undo story — a separate, self-purging (TTL-indexed)
// collection rather than a field on the resume itself. Fire-and-forget:
// a failure to record a tombstone should never block the deletion the
// user actually asked for.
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
  // Sanitized here rather than in the calling action, even though the
  // sibling section saves sanitize in theirs: the tombstone's payload is
  // a `Mixed` blob that later gets `$push`ed back into the live resume
  // under a computed key, so this is the only point every route into that
  // blob passes through. A stored-XSS payload that got in here would be
  // restored into the resume and rendered raw by the preview and the PDF
  // export.
  await DeletedResumeEntryModel.create({
    userId: userId ?? null,
    anonId: anonId ?? null,
    resumeId: params.resumeId ?? null,
    section: params.section,
    customSectionId: params.customSectionId ?? null,
    data: sanitizeHtmlFields(params.data),
  });
}

// Scoped to the specific resume once resumeId is known, so a tombstone
// from a different one of this user's resumes never shows up in
// "Recently deleted" while editing this one.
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

// Deletes the tombstone and re-appends its data in one step — restoring
// is a one-shot action, not a "peek then confirm" flow.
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

  // Sanitized again on the way out, not only on the way in: tombstones
  // written before recordDeletedEntry sanitized are still inside the 24h
  // TTL window, and this is the write that puts the value back where the
  // preview renders it raw. Sanitizing a second time is a no-op on an
  // already-clean value. Called inline at each `$push` rather than hoisted
  // into a variable so the sanitizer sits in the same expression as the
  // write, which is what the guard in sanitize-html.guard.test.ts reads.
  if (tombstone.section === "custom") {
    if (tombstone.customSectionId) {
      await ResumeModel.updateOne(
        { ...resumeUpdateFilter, "customSections.id": tombstone.customSectionId },
        { $push: { "customSections.$.items": sanitizeHtmlFields(tombstone.data) } },
      );
    }
    // customSectionId missing/no-longer-matching: the parent section was
    // itself removed since — documented no-op rather than reviving an
    // orphaned item into nothing.
  } else {
    await ResumeModel.updateOne(resumeUpdateFilter, {
      $push: { [tombstone.section]: sanitizeHtmlFields(tombstone.data) },
    });
  }

  return tombstone;
}

// --- Multi-document dashboard — all signed-in-only; anon drafts stay
// single-document. ---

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

// Deep clone, stripping identity/sharing fields — critically, a
// duplicate must never accidentally start out publicly shared just
// because the original was.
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

// The one write path in this file that assigns its own ids rather than
// trusting the client, since the source is an AI extraction, not a form
// the user directly edited — every array entry gets a fresh
// crypto.randomUUID() here. personalDetails is spread over
// defaultPersonalDetails since the AI schema only asks for a subset of
// fields; the rest keep their real defaults, as if left blank.
// `ownerId` is for a caller that signed the user in during this same request:
// auth() reads the request's own headers, which don't hold the new session
// cookie until the next one. Only pass an id the server itself established.
export async function createResumeFromImport(data: ImportedResume, ownerId?: string) {
  const userId = ownerId ?? (await requireSignedInUserId());
  await connectToDatabase();

  // Every description renders via dangerouslySetInnerHTML, so the
  // model's HTML output is sanitized here same as any other write path —
  // a PDF can contain adversarial text aimed at the model just as easily
  // as a user typing directly.
  const resume = await ResumeModel.create({
    userId,
    name: data.personalDetails.fullName || "Imported resume",
    personalDetails: { ...defaultPersonalDetails, ...data.personalDetails },
    // Drop links with no url — the AI schema defaults url to "" when it
    // can't find one (e.g. a "Portfolio" label with no actual link in the
    // PDF), but the real Resume schema requires url on every entry. An
    // empty-url link carries no information anyway, so dropping it is
    // correct, not data loss — previously this crashed create() entirely.
    links: data.links
      .filter((link) => link.url.trim())
      .map((link) => ({ ...link, id: randomUUID() })),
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
