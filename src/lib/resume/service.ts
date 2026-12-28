import mongoose from "mongoose";
import { cacheLife } from "next/cache";
import { cookies } from "next/headers";
import { randomBytes, randomUUID } from "node:crypto";
import "server-only";

import { type Locale } from "@/i18n/locales";
import { getSession } from "@/lib/auth/dal";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { connectToDatabase } from "@/lib/db";
import { formatMessage } from "@/lib/i18n/format";
import { isTrustedPhotoPathname, isTrustedPhotoUrl } from "@/lib/photo/photo-url";
import {
  consumeRateLimitForIp,
  hasRateLimitRoomForIp,
  RateLimitedError,
  refundRateLimitForIp,
} from "@/lib/rate-limit";
import {
  logStoredHtmlChange,
  sanitizeHtmlFields,
  sanitizeStoredResume,
  type StoredHtmlFields,
  type StoredHtmlLoader,
} from "@/lib/sanitize-html";

import type { ImportedResume } from "@/lib/validations/ai";
import { objectIdSchema } from "@/lib/validations/ids";
import {
  defaultCoverLetter,
  defaultLayoutSettings,
  defaultPersonalDetails,
  defaultSectionOrder,
  defaultTextSettings,
  safeLinkUrl,
  SECTION_CAPS,
  type DeletedEntrySection,
  type LayoutSettingsInput,
  type LinkEntryInput,
  type PersonalDetailsInput,
  type PhotoInput,
  type TemplateId,
  type TextSettingsInput,
} from "@/lib/validations/resume";
import {
  DeletedResumeEntryModel,
  MAX_DELETED_ENTRIES_PER_RESUME,
} from "@/models/DeletedResumeEntry";
import { ResumeModel } from "@/models/Resume";
import { getDocumentText } from "./document-messages";
import { normalizeDocumentLanguage, type DocumentMessages } from "./document-text";

import { ANON_DRAFT_COOKIE } from "./anon-cookie";
import { clampImportedResume } from "./import-caps";
import {
  resolveSectionVersions,
  type CheckedSection,
  type SectionConflict,
  type SectionContent,
} from "./section-versions";

const IMPORT_CLAMP_LOGGED_PATHS = 20;

// The one read of the anon draft cookie (spec 0011, AC-2). Most callers go
// through resolveIdentity, which skips it for a signed in caller; only the
// claim of a leftover anon draft reads it while signed in.
async function readAnonId() {
  return (await cookies()).get(ANON_DRAFT_COOKIE)?.value;
}

async function resolveIdentity() {
  const session = await getSession();
  const userId = session?.user?.id;
  const anonId = userId ? undefined : await readAnonId();
  return { userId, anonId };
}

// The one "which document" filter every resume write below goes through.
// Signed in: the write must name its resume, and that resume must be the
// caller's and not archived (an archived resume is read only until
// restored). With no id there is no filter at all, not `{ userId }`: that
// used to match whichever of the user's resumes MongoDB returned first.
// Anon: exactly the one draft behind the cookie; a resumeId is ignored,
// since multi document is signed in only.
// Returns null when there is nothing the caller may write to; a filter
// that matches nothing is also possible, and callers treat both the same.
function resumeFilter(userId: string | undefined, anonId: string | undefined, resumeId?: string) {
  if (userId) {
    return resumeId ? { _id: resumeId, userId, archivedAt: null } : null;
  }
  return anonId ? { anonId } : null;
}

// The id of the resume a write filter names, or null: the one "does the
// caller have this resume" probe the photo and tombstone paths share.
// Call it after connectToDatabase(), like any query.
function findOwnedResumeId(filter: NonNullable<ReturnType<typeof resumeFilter>>) {
  return ResumeModel.findOne(filter).select("_id").lean();
}

// The one write that can create an anon draft, shared by saveResumeSection
// and setPhoto. A new draft spends one `anon-draft` unit, taken before the
// write so a refusal creates nothing. `isNew` is the caller's read of
// "this cookie has no draft yet"; two first saves fired together can both
// read that, so the upsert's own result decides: when it updated a draft a
// sibling save had just created, or the write threw, the unit goes back.
// Saves into an existing draft never touch the bucket.
//
// It never carries a checked section's content (spec 0014): that race could
// write it into the sibling's draft without its version check.
//
// A draft this write creates gets its `documentLanguage` (the caller's UI
// locale) and the default name in it (spec 0013, AC-5), unless the update
// itself sets that field: Mongo refuses one path in both $set and
// $setOnInsert.
async function upsertAnonDraft(
  anonId: string,
  isNew: boolean,
  update: { $set: SettingsUpdate | { "personalDetails.photo": PhotoInput } },
  documentLanguage: Locale,
) {
  if (isNew && !(await consumeRateLimitForIp("anon-draft")).allowed) {
    throw new RateLimitedError("anon-draft");
  }
  try {
    const onInsert = Object.fromEntries(
      Object.entries(await newRowFields(documentLanguage)).filter(([key]) => !(key in update.$set)),
    );
    const result = await ResumeModel.findOneAndUpdate(
      { anonId },
      { ...update, $setOnInsert: onInsert },
      { upsert: true, new: true, includeResultMetadata: true },
    ).lean();
    if (isNew && result.lastErrorObject?.updatedExisting) {
      await refundRateLimitForIp("anon-draft");
    }
    return result.value;
  } catch (error) {
    if (isNew) {
      await refundRateLimitForIp("anon-draft");
    }
    throw error;
  }
}

// One atomic write, not a read then a save: a draft the anon TTL deletes
// in between is simply not found, instead of a save on a document that is
// gone. Attaches as one more of this user's resumes rather than requiring
// they have zero already.
// True when the caller still carried the anon draft cookie and the claim
// finished (a draft was claimed, or there was none left to claim): the
// cookie has done its job, and the builder clears it so later loads skip
// this write (spec 0009, AC-4). A claim that throws keeps the cookie, so the
// next load tries again.
async function claimAnonDraftIfPresent(userId: string) {
  const anonId = await readAnonId();
  if (!anonId) {
    return false;
  }
  await ResumeModel.findOneAndUpdate({ anonId }, { $set: { userId, anonId: null } });
  return true;
}

// The read side wall (spec 0004, AC-2, AC-3): every loader that hands a
// stored resume to a render cleans its HTML fields again on the way out
// and reports a field that was not already clean. Saves keep sanitizing
// too; this catches a missed save path, an old row or a sanitizer gap.
// Every loader that returns a resume goes through here, so it is also where
// `documentLanguage` is normalised: a row from before the field, or an
// unknown value, reads as "en" (spec 0013, AC-4).
function cleanOnRead<T extends StoredHtmlFields & { _id: unknown; documentLanguage?: unknown }>(
  doc: T | null,
  loader: StoredHtmlLoader,
): (T & { documentLanguage: Locale }) | null {
  const { doc: clean, changed } = sanitizeStoredResume(doc);
  if (!clean) {
    return null;
  }
  logStoredHtmlChange(String(clean._id), loader, changed);
  return { ...clean, documentLanguage: normalizeDocumentLanguage(clean.documentLanguage) };
}

// resumeId-aware, ownership-checked when given. Without one, falls back
// to the signed-in user's most-recently-updated resume — never ambiguous
// once someone has more than one. A malformed id (from a URL or a query
// string) is the same "not found" as someone else's id, not a cast error.
// `fields` narrows the read to a projection; omitted, the whole document.
// `anonDraftClaimed` reports the claim above (see claimAnonDraftIfPresent).
async function findActiveResume(resumeId: string | undefined, fields?: string) {
  // Read the session (a dynamic API) before touching the DB, so Next
  // bails this route to dynamic rendering instead of hitting the DB at
  // build time.
  const session = await getSession();
  if (resumeId !== undefined && !objectIdSchema.safeParse(resumeId).success) {
    return { doc: null, anonDraftClaimed: false };
  }
  await connectToDatabase();

  const read = (filter: Record<string, unknown>, newest = false) => {
    const query = ResumeModel.findOne(filter);
    if (newest) {
      query.sort({ updatedAt: -1 });
    }
    if (fields) {
      query.select(fields);
    }
    return query.lean();
  };

  if (session?.user) {
    const anonDraftClaimed = await claimAnonDraftIfPresent(session.user.id);
    const doc = await (resumeId
      ? read({ _id: resumeId, userId: session.user.id, archivedAt: null })
      : read({ userId: session.user.id, archivedAt: null }, true));
    return { doc, anonDraftClaimed };
  }

  const anonId = await readAnonId();
  if (!anonId) {
    return { doc: null, anonDraftClaimed: false };
  }

  return { doc: await read({ anonId }), anonDraftClaimed: false };
}

export async function getActiveResume(resumeId?: string) {
  return cleanOnRead((await findActiveResume(resumeId)).doc, "getActiveResume");
}

// getActiveResume for the builder pages, which also learn whether this
// load claimed the anon draft, so they can clear its cookie (spec 0009,
// AC-4; see ClearAnonDraftCookie).
export async function getBuilderResume(resumeId?: string) {
  const { doc, anonDraftClaimed } = await findActiveResume(resumeId);
  return { resume: cleanOnRead(doc, "getActiveResume"), anonDraftClaimed };
}

// What a PDF export route needs before it renders (spec 0009, AC-11): proof
// the resume exists for this caller, plus the page settings and the name
// for the file. The print page does the full read. Carries no stored HTML,
// so there is nothing to clean.
export type ExportTarget = {
  _id: mongoose.Types.ObjectId;
  layoutSettings?: { pageFormat?: "a4" | "letter" | null; marginTopBottom?: number | null } | null;
  personalDetails?: { fullName?: string | null } | null;
};

export async function getExportTarget(resumeId?: string): Promise<ExportTarget | null> {
  return (
    await findActiveResume(
      resumeId,
      "_id layoutSettings.pageFormat layoutSettings.marginTopBottom personalDetails.fullName",
    )
  ).doc as ExportTarget | null;
}

// What the legacy no-id /builder routes redirect to for a signed-in
// user, so every mutating action afterward has a real resumeId instead
// of the ambiguous "whichever resume matches {userId}". Claims a
// pending anon draft first, then resolves to (or creates) the
// most-recently-updated resume.
export async function resolveDefaultResumeId(documentLanguage: Locale): Promise<string | null> {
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

  const created = await createResumeRow({ userId: session.user.id }, documentLanguage);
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

// The public share page hands personalDetails to a client component, so
// everything in it reaches every visitor in the page payload, rendered or
// not. A date of birth, marital status or photo the owner chose to hide
// must not be in there at all. Expects the output of resolvePersonalDetails,
// so a legacy photo with no showPhoto still counts as shown.
export function toSharedPersonalDetails(details: PersonalDetailsInput): PersonalDetailsInput {
  return {
    ...details,
    dateOfBirth: details.showDateOfBirth ? details.dateOfBirth : "",
    maritalStatus: details.showMaritalStatus ? details.maritalStatus : "",
    photo: details.showPhoto ? details.photo : null,
  };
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
  // The same link rule as stored links (spec 0005, AC-6), so this legacy
  // field cannot render a `javascript:` href either.
  const legacyWebsite = safeLinkUrl(resume.personalDetails?.website ?? "");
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

// The content of one checked section (spec 0014), saved only together with
// the version it started from.
export type SectionContentUpdate = PersonalDetailsFieldUpdate &
  Partial<Omit<SectionContent, "personalDetails">>;

// Everything else a save action writes: the last change wins.
export type SettingsUpdate = {
  name?: string;
  sectionOrder?: string[];
  templateId?: TemplateId;
  accentColor?: string | null;
  skillsShowLevel?: boolean;
  languagesShowLevel?: boolean;
  textSettings?: TextSettingsInput;
  documentLanguage?: Locale;
  layoutSettings?: LayoutSettingsInput;
};

export type VersionCheck = { section: CheckedSection; expectedVersion: number };

export type SettingsSaved = { status: "saved" };
export type SectionSaved =
  | { status: "saved"; version: number }
  | ({ status: "conflict" } & SectionConflict<SectionContent[CheckedSection]>);

// Returns null when there is no resume the caller may write to (see
// resumeFilter). Only an anon caller can create one, since their draft has
// no document until something is saved into it; whether a resumeId was sent
// plays no part. Creating that draft can be refused by the anon draft
// limit, which throws RateLimitedError (see upsertAnonDraft). A signed in
// write never creates a document, so a stale or foreign id fails loudly
// instead of creating one at a caller-supplied id.
//
// A checked save (spec 0014) carries `check`: the write matches only while
// the section's counter still equals `expectedVersion`, and moves it by one
// in the same operation, so of two saves from one version exactly one lands.
// A refusal changes nothing and returns what is stored. The counter never
// decides who may write: the owner filter does, on the write and on the
// read after a refusal.
export function saveResumeSection(
  input: SettingsUpdate,
  resumeId: string | undefined,
  documentLanguage: Locale,
): Promise<SettingsSaved | null>;
export function saveResumeSection(
  input: SectionContentUpdate,
  resumeId: string | undefined,
  documentLanguage: Locale,
  check: VersionCheck,
): Promise<SectionSaved | null>;
export async function saveResumeSection(
  input: SettingsUpdate | SectionContentUpdate,
  resumeId: string | undefined,
  // The caller's UI locale, used only when this save creates an anon
  // draft (spec 0013, AC-5). The service never reads the cookie itself.
  documentLanguage: Locale,
  check?: VersionCheck,
): Promise<SettingsSaved | SectionSaved | null> {
  const { userId, anonId } = await resolveIdentity();
  await connectToDatabase();

  if (!userId && !anonId) {
    throw new Error("No resume identity available to save against");
  }

  const filter = resumeFilter(userId, anonId, resumeId);
  if (!filter) {
    return null;
  }

  // One round trip (spec 0009, AC-5), and no upsert. Timestamps are off for
  // this one call and updatedAt is set here instead. Setting it is not
  // optional: the share page cache is keyed by it (see
  // service.updated-at.guard.test.ts).
  //
  // runValidators is off by default on findOneAndUpdate, which is what
  // lets Mongoose's `required: true` stay non-blocking mid-edit (e.g. a
  // blank startDate while title/company are still being typed) —
  // enabling it unconditionally broke every other section's save on
  // untouched fields, so it's scoped to only the skills path (needs its
  // dedup validator to actually fire).
  const write = (expectedVersion?: number) =>
    ResumeModel.findOneAndUpdate(
      check ? { ...filter, ...atVersion(check.section, expectedVersion ?? 0) } : filter,
      {
        $set: { ...input, updatedAt: new Date() },
        ...(check && { $inc: { [`sectionVersions.${check.section}`]: 1 } }),
      },
      { timestamps: false, runValidators: "skills" in input, context: "query" },
    )
      .select("_id")
      .lean();

  if (await write(check?.expectedVersion)) {
    return check ? { status: "saved", version: check.expectedVersion + 1 } : { status: "saved" };
  }

  if (!check) {
    if (userId) {
      return null;
    }
    const created = await upsertAnonDraft(
      anonId!,
      true,
      { $set: input as SettingsUpdate },
      documentLanguage,
    );
    return created ? { status: "saved" } : null;
  }

  const refused = await readConflict(filter, check.section);
  if (refused || userId) {
    return refused;
  }
  // No draft yet, or it expired while its tab was open: make an empty one,
  // then save into it from version 0. Only a second save racing this one
  // can still be refused.
  await upsertAnonDraft(anonId!, true, { $set: {} }, documentLanguage);
  if (await write(0)) {
    return { status: "saved", version: 1 };
  }
  return readConflict(filter, check.section);
}

// Matches a resume whose counter is exactly `version`; a missing counter
// is 0.
function atVersion(section: CheckedSection, version: number) {
  return {
    [`sectionVersions.${section}`]: version === 0 ? mongoose.trusted({ $in: [0, null] }) : version,
  };
}

// What a refused save hands back, or null when the owner filter finds no
// resume. The content goes through the same cleaning and fallbacks as a
// page load.
async function readConflict(
  filter: NonNullable<ReturnType<typeof resumeFilter>>,
  section: CheckedSection,
): Promise<SectionSaved | null> {
  const stored = cleanOnRead(
    await ResumeModel.findOne(filter)
      .select(["sectionVersions", "personalDetails", section].join(" "))
      .lean(),
    "saveResumeSection",
  );
  if (!stored) {
    return null;
  }
  return {
    status: "conflict",
    version: resolveSectionVersions(stored.sectionVersions)[section],
    value: sectionContent(stored, section),
  };
}

function sectionContent(
  resume: Partial<Omit<SectionContent, "personalDetails">> & {
    personalDetails?: Partial<PersonalDetailsInput> & { website?: string };
  },
  section: CheckedSection,
): SectionContent[CheckedSection] {
  switch (section) {
    case "personalDetails":
      return resolvePersonalDetails(resume.personalDetails);
    case "links":
      return resolveLinks(resume);
    case "coverLetter":
      return resume.coverLetter ?? defaultCoverLetter;
    default:
      return resume[section] ?? [];
  }
}

// Long enough not to interrupt an active job hunt, short enough that a
// link posted somewhere forgotten stops working. Re-enabling sharing or
// rotating the link starts a fresh window.
const SHARE_LINK_TTL_MS = 90 * 24 * 60 * 60 * 1000;

type ResumeDocument = NonNullable<Awaited<ReturnType<typeof ResumeModel.findOne>>>;

// The load and save steps setSharing and rotateShareLink share: the
// caller's resume (hydrated, so `save` runs the model's validators on the
// changed fields), the change, then the share state the client shows.
// `messages` keeps each caller's own error text.
async function updateShareLink(
  resumeId: string | undefined,
  messages: { noIdentity: string; noResume: string },
  change: (resume: ResumeDocument) => void,
) {
  const { userId, anonId } = await resolveIdentity();
  await connectToDatabase();

  if (!userId && !anonId) {
    throw new Error(messages.noIdentity);
  }

  const filter = resumeFilter(userId, anonId, resumeId);
  const resume = filter ? await ResumeModel.findOne(filter) : null;
  if (!resume) {
    throw new Error(messages.noResume);
  }

  change(resume);
  await resume.save({ validateModifiedOnly: true });

  return {
    shareId: resume.shareId,
    sharingEnabled: resume.sharingEnabled,
    shareExpiresAt: resume.shareExpiresAt?.toISOString() ?? null,
  };
}

function newShareId() {
  return randomBytes(9).toString("base64url");
}

export async function setSharing(enabled: boolean, resumeId?: string) {
  return updateShareLink(
    resumeId,
    {
      noIdentity: "No resume identity available to update sharing for",
      noResume: "No resume to share yet",
    },
    (resume) => {
      if (enabled && !resume.shareId) {
        resume.shareId = newShareId();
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
    },
  );
}

// Invalidates the old link and issues a new one. Until now the only way
// to revoke a link that had been forwarded further than intended was to
// turn sharing off entirely, which also took it away from everyone the
// owner did mean to share it with.
export async function rotateShareLink(resumeId?: string) {
  const result = await updateShareLink(
    resumeId,
    {
      noIdentity: "No resume identity available to rotate a share link for",
      noResume: "No resume to rotate a share link for",
    },
    (resume) => {
      resume.shareId = newShareId();
      resume.shareExpiresAt = new Date(Date.now() + SHARE_LINK_TTL_MS);
    },
  );
  // A rotation always sets an expiry, so the result keeps its `string` type.
  return { ...result, shareExpiresAt: result.shareExpiresAt as string };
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
// Mirrors setPhoto's upsert rule rather than inventing its own: an anon
// caller with a cookie is enough (their draft has no document until
// something is saved into it), and a signed in caller has to name a live
// resume they own. An anon caller with no draft yet is about to create
// one, so the anon draft limit is checked here too and a full bucket
// throws RateLimitedError: no blob is stored for a draft setPhoto would
// refuse. Only a peek; setPhoto spends the unit.
export async function canAttachPhoto(resumeId?: string): Promise<boolean> {
  const { userId, anonId } = await resolveIdentity();
  const filter = resumeFilter(userId, anonId, resumeId);
  if (!filter) {
    return false;
  }
  await connectToDatabase();
  if (!userId) {
    const hasDraft = await ResumeModel.exists({ anonId });
    if (!hasDraft && !(await hasRateLimitRoomForIp("anon-draft"))) {
      throw new RateLimitedError("anon-draft");
    }
    return true;
  }
  return Boolean(await findOwnedResumeId(filter));
}

// Scoped to just this field via dot-path $set to avoid clobbering a
// concurrent autosave of some other field.
//
// upsert: !userId, same as saveResumeSection — an anon draft has no
// document at all until something is saved into it. On that upsert,
// `previous` legitimately comes back null (and is the "new draft" read
// the anon draft limit needs); for a signed in caller null is a real
// error.
// `documentLanguage` (the caller's UI locale) is used only when this creates
// an anon draft (spec 0013, AC-5).
export async function setPhoto(photo: PhotoInput, documentLanguage: Locale, resumeId?: string) {
  const { userId, anonId } = await resolveIdentity();
  await connectToDatabase();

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
  if (!filter) {
    throw new Error("No resume to attach a photo to yet");
  }
  // Read before the write: the caller deletes the blob this one replaces.
  const previous = await ResumeModel.findOne(filter).select("personalDetails.photo").lean();
  if (!previous && userId) {
    throw new Error("No resume to attach a photo to yet");
  }

  const update = { $set: { "personalDetails.photo": photo } };
  if (userId) {
    await ResumeModel.updateOne(filter, update);
  } else {
    await upsertAnonDraft(anonId!, !previous, update, documentLanguage);
  }

  return { previousPhoto: previous?.personalDetails?.photo ?? null };
}

// Whether any resume row (active, archived or anon, anyone's) still holds
// this photo, so its blob must stay. Matched on `pathname`, never `url`,
// and with no owner filter on purpose: a duplicated resume shares its
// source's blob. Spec 0005, AC-10, backed by the photo_pathname_1 index.
export async function isPhotoPathnameInUse(pathname: string): Promise<boolean> {
  await connectToDatabase();
  return (await ResumeModel.exists({ "personalDetails.photo.pathname": pathname })) !== null;
}

// Marks the resume as freshly exported (dashboard's "last exported"
// column). Best-effort: a failure here should never fail the actual
// download, so callers try/catch or fire-and-forget this. Callers pass the
// _id of the document they actually exported, not the raw query
// parameter, so an export with no id stamps the resume it exported.
export async function markResumeExported(resumeId: string) {
  const { userId, anonId } = await resolveIdentity();
  await connectToDatabase();
  const filter = resumeFilter(userId, anonId, resumeId);
  if (!filter) {
    return;
  }
  await ResumeModel.updateOne(filter, { $set: { lastExportedAt: new Date() } });
}

// Public read, no auth (spec 0009, AC-7). Two steps, so the live checks
// are never cached:
// 1. The gate, uncached: a resume matching shareId with sharing on, not
//    archived and not expired, projected to _id and updatedAt. Turning
//    sharing off, archiving or passing the expiry 404s the link on the
//    very next request, on every instance.
// 2. The full read, cached ('use cache', hours) and keyed by the resume id
//    and updatedAt. Every write that changes what the page shows bumps
//    updatedAt (service.updated-at.guard.test.ts), so an edit is a new key and
//    shows on the next load. A cache hit skips the full read and the
//    cleaning, so the stored HTML log fires only on a miss.
export async function getSharedResume(shareId: string): Promise<SharedResume | null> {
  await connectToDatabase();
  // shareExpiresAt null means a link issued before expiry existed — those
  // keep working rather than breaking on deploy; every link issued since
  // carries a date and stops at it.
  const gate = await ResumeModel.findOne({
    shareId,
    sharingEnabled: true,
    archivedAt: null,
    $or: [{ shareExpiresAt: null }, { shareExpiresAt: mongoose.trusted({ $gt: new Date() }) }],
  })
    .select("_id updatedAt")
    .lean();
  if (!gate) {
    return null;
  }
  return readSharedResume(String(gate._id), gate.updatedAt?.toISOString() ?? "");
}

// The cached half. Reads by _id only: the gate above already decided the
// link is live. The result is cleaned (spec 0004), stripped of the hidden
// private fields (spec 0003, AC-1) and plain JSON, so the cache holds no
// ObjectId or Date and nothing a visitor must not get.
async function readSharedResume(resumeId: string, updatedAt: string) {
  "use cache";
  cacheLife("hours");
  // updatedAt is only part of the cache key; the read does not need it.
  void updatedAt;
  await connectToDatabase();
  const resume = cleanOnRead(
    await ResumeModel.findOne({ _id: resumeId }).lean(),
    "getSharedResume",
  );
  if (!resume) {
    return null;
  }
  const shared = {
    // Normalised inside the cache, so an entry written before this field
    // existed simply has none and the page reads it as "en" (spec 0013).
    documentLanguage: normalizeDocumentLanguage(resume.documentLanguage),
    personalDetails: toSharedPersonalDetails(resolvePersonalDetails(resume.personalDetails)),
    links: resolveLinks(resume),
    employment: resume.employment ?? [],
    education: resume.education ?? [],
    skills: resume.skills ?? [],
    skillsShowLevel: resume.skillsShowLevel ?? true,
    languages: resume.languages ?? [],
    languagesShowLevel: resume.languagesShowLevel ?? true,
    customSections: resume.customSections ?? [],
    sectionOrder: resume.sectionOrder ?? defaultSectionOrder,
    templateId: resume.templateId ?? "minimal",
    accentColor: resume.accentColor ?? null,
    textSettings: resume.textSettings ?? defaultTextSettings,
    layoutSettings: resume.layoutSettings ?? defaultLayoutSettings,
  };
  // Round trip through JSON: subdocument ObjectIds become strings and any
  // Date an ISO string, so the cached value is plain data.
  return JSON.parse(JSON.stringify(shared)) as typeof shared;
}

export type SharedResume = NonNullable<Awaited<ReturnType<typeof readSharedResume>>>;

// Durable half of the undo story — a separate, self-purging (TTL-indexed)
// collection rather than a field on the resume itself. Fire-and-forget:
// a failure to record a tombstone should never block the deletion the
// user actually asked for. Stored only against a resume the caller may
// write to (for an anon caller, an existing draft), so nobody can fill the
// collection with tombstones that belong to nothing.
export async function recordDeletedEntry(params: {
  section: DeletedEntrySection;
  data: unknown;
  customSectionId?: string;
  resumeId?: string;
}) {
  const { userId, anonId } = await resolveIdentity();
  const filter = resumeFilter(userId, anonId, params.resumeId);
  if (!filter) {
    return;
  }
  await connectToDatabase();
  const owned = await findOwnedResumeId(filter);
  if (!owned) {
    return;
  }
  // A full undo list stores nothing more: the deletion itself still
  // happens, it just cannot be undone. Without this, one account could
  // fill the collection (and, through restore, keep feeding entries back).
  // Two deletions at once can both pass the count, so the limit is soft by
  // a request or two, which is enough to keep the collection bounded.
  const stored = await DeletedResumeEntryModel.countDocuments({ resumeId: owned._id });
  if (stored >= MAX_DELETED_ENTRIES_PER_RESUME) {
    return;
  }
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
    resumeId: String(owned._id),
    section: params.section,
    customSectionId: params.customSectionId ?? null,
    data: sanitizeHtmlFields(params.data),
  });
}

// Tombstones of one caller's resume: signed in, the named resume only
// (none named, none listed), so a tombstone from a different one of this
// user's resumes never shows up in "Recently deleted" while editing this
// one; anon, the one draft's.
function tombstoneFilter(
  userId: string | undefined,
  anonId: string | undefined,
  resumeId?: string,
) {
  if (userId) {
    return resumeId ? { userId, resumeId } : null;
  }
  return anonId ? { anonId } : null;
}

export async function getRecentlyDeletedEntries(resumeId?: string) {
  const { userId, anonId } = await resolveIdentity();
  const filter = tombstoneFilter(userId, anonId, resumeId);
  if (!filter) {
    return [];
  }
  await connectToDatabase();
  return DeletedResumeEntryModel.find(filter).sort({ deletedAt: -1 }).lean();
}

// Deletes the tombstone and re-appends its data in one step — restoring
// is a one-shot action, not a "peek then confirm" flow. The target resume
// is checked first: restoring into an archived, foreign or unnamed resume
// is refused and the tombstone stays, instead of being deleted with its
// data going nowhere.
//
// The tombstone is claimed (deleted) before the push, so two restores at
// once cannot both add the entry. If the push then lands nowhere (the
// resume was archived in between, the section is full, the custom section
// was removed or never had an id, or the write itself failed), the
// tombstone is put back and the restore is refused. The entry is lost only
// if putting it back fails too, which is logged.
export async function restoreDeletedEntry(id: string, resumeId?: string) {
  const { userId, anonId } = await resolveIdentity();
  const resumeUpdateFilter = resumeFilter(userId, anonId, resumeId);
  const ownTombstones = tombstoneFilter(userId, anonId, resumeId);
  if (!resumeUpdateFilter || !ownTombstones) {
    return null;
  }
  await connectToDatabase();

  const target = await findOwnedResumeId(resumeUpdateFilter);
  if (!target) {
    return null;
  }

  const tombstone = await DeletedResumeEntryModel.findOneAndDelete({
    _id: id,
    ...ownTombstones,
  });
  if (!tombstone) {
    return null;
  }

  // Sanitized again on the way out, not only on the way in: tombstones
  // written before recordDeletedEntry sanitized are still inside the 24h
  // TTL window, and this is the write that puts the value back where the
  // preview renders it raw. Sanitizing a second time is a no-op on an
  // already-clean value. Called inline at each `$push` rather than hoisted
  // into a variable so the sanitizer sits in the same expression as the
  // write, which is what the guard in sanitize-html.guard.test.ts reads.
  // Each push moves the section's counter too, so a tab that has not seen
  // the entry gets a conflict instead of dropping it (spec 0014).
  const pushBack = async () => {
    if (tombstone.section === "custom") {
      // customSectionId missing: an item from before sections had ids, with
      // no section to return to. Nothing is revived into nowhere; the entry
      // stays listed and its restore does nothing (spec 0003, accepted risks).
      if (!tombstone.customSectionId) {
        return false;
      }
      // The section must exist and still have room: a restore obeys the
      // same caps as a save (AC-10), so a full section refuses it and the
      // tombstone goes back.
      const pushed = await ResumeModel.updateOne(
        {
          ...resumeUpdateFilter,
          customSections: mongoose.trusted({
            $elemMatch: {
              id: tombstone.customSectionId,
              [`items.${SECTION_CAPS.customSectionItems - 1}`]: { $exists: false },
            },
          }),
        },
        {
          $push: { "customSections.$.items": sanitizeHtmlFields(tombstone.data) },
          $inc: { "sectionVersions.customSections": 1 },
        },
      );
      return pushed.matchedCount > 0;
    }
    // No element at the last allowed index means the list has room.
    const section = tombstone.section as Exclude<DeletedEntrySection, "custom">;
    const pushed = await ResumeModel.updateOne(
      {
        ...resumeUpdateFilter,
        [`${section}.${SECTION_CAPS[section] - 1}`]: mongoose.trusted({ $exists: false }),
      },
      {
        $push: { [section]: sanitizeHtmlFields(tombstone.data) },
        $inc: { [`sectionVersions.${section}`]: 1 },
      },
    );
    return pushed.matchedCount > 0;
  };

  let restored = false;
  try {
    restored = await pushBack();
  } catch (error) {
    // The name only: a database error can quote the values it was given.
    console.error(
      "Failed to restore a deleted entry",
      error instanceof Error ? error.name : "unknown",
    );
  }
  return restored ? tombstone : putTombstoneBack(tombstone);
}

// Undoes a claim whose restore landed nowhere. Same _id and deletedAt, so
// the entry keeps its place in "Recently deleted" and its 24 hour expiry.
async function putTombstoneBack(tombstone: { toObject(): object }) {
  try {
    await DeletedResumeEntryModel.create(tombstone.toObject());
  } catch (error) {
    console.error(
      "Failed to put back a deleted entry after a restore that matched no resume",
      error instanceof Error ? error.name : "unknown",
    );
  }
  return null;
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

const DASHBOARD_EXCLUDED_FIELDS =
  "-coverLetter -shareId -sharingEnabled -shareExpiresAt -anonId -archivedAt -sectionVersions";

export async function listUserResumes() {
  const session = await getSession();
  if (!session?.user) {
    return [];
  }
  await connectToDatabase();
  // Served by user_active_updated, filter and sort (spec 0009, AC-6). The
  // cards render a full thumbnail, so only the fields no card reads are
  // left out.
  const resumes = await ResumeModel.find({ userId: session.user.id, archivedAt: null })
    .select(DASHBOARD_EXCLUDED_FIELDS)
    .sort({ updatedAt: -1 })
    .lean();
  return resumes.map((resume) => cleanOnRead(resume, "listUserResumes")!);
}

export async function listArchivedResumes() {
  const session = await getSession();
  if (!session?.user) {
    return [];
  }
  await connectToDatabase();
  // Only what listArchivedResumesAction's summary reads (spec 0009, AC-6).
  return ResumeModel.find({ userId: session.user.id, archivedAt: mongoose.trusted({ $ne: null }) })
    .select("_id name templateId updatedAt lastExportedAt")
    .sort({ archivedAt: -1 })
    .lean();
}

// The one way a resume row is created outside the anon upsert (spec 0013,
// AC-5): it carries its `documentLanguage`, and its default name is written
// in that language. `name` picks which catalog name; a caller with a real
// name (an imported full name) passes it as a field instead.
async function newRowFields(documentLanguage: Locale, name: NameKey = "defaultName") {
  const { messages } = await getDocumentText(documentLanguage);
  return { documentLanguage, name: messages[name] };
}

type NameKey = keyof Pick<DocumentMessages, "defaultName" | "importedName">;

async function createResumeRow(
  fields: Record<string, unknown>,
  documentLanguage: Locale,
  name: NameKey = "defaultName",
) {
  return ResumeModel.create({ ...(await newRowFields(documentLanguage, name)), ...fields });
}

export async function createResume(documentLanguage: Locale) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await createResumeRow({ userId }, documentLanguage);
  return String(resume._id);
}

// Onboarding wizard's final step (/builder/new) — same requireSignedInUserId
// gate as createResume above, called only once a real session exists
// (either GitHub or claimEmailAction's onboarding-claim provider), never for
// an anonymous visitor.
export async function createResumeFromOnboarding(
  input: {
    templateId: TemplateId;
    fullName: string;
    email: string;
  },
  documentLanguage: Locale,
) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await createResumeRow(
    {
      userId,
      templateId: input.templateId,
      personalDetails: { ...defaultPersonalDetails, fullName: input.fullName, email: input.email },
    },
    documentLanguage,
  );
  return String(resume._id);
}

// Deep clone, stripping identity/sharing fields — critically, a
// duplicate must never accidentally start out publicly shared just
// because the original was.
export async function duplicateResume(resumeId: string) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const original = await ResumeModel.findOne({ _id: resumeId, userId, archivedAt: null }).lean();
  if (!original) {
    throw new Error("Resume not found");
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructured only to omit them from `rest`
  const { _id, shareId, sharingEnabled, createdAt, updatedAt, archivedAt, ...rest } = original;
  // The copy is written through the read side wall, so a dirty source row
  // never gets a second dirty twin.
  const { doc: clean, changed } = sanitizeStoredResume(rest);
  logStoredHtmlChange(String(_id), "duplicateResume", changed);
  // The copy keeps the source's language, and its name says "copy" in it.
  const documentLanguage = normalizeDocumentLanguage(original.documentLanguage);
  const { messages } = await getDocumentText(documentLanguage);
  const copy = await createResumeRow(
    {
      ...clean,
      // A copy starts its own count (spec 0014).
      sectionVersions: undefined,
      userId,
      name: formatMessage(messages.copyName, { name: original.name || messages.defaultName }),
    },
    documentLanguage,
  );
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
// `uiLocale` is the caller's UI language, the fallback when the model did
// not name the CV's language (spec 0013, AC-5).
export async function createResumeFromImport(
  input: ImportedResume,
  uiLocale: Locale,
  ownerId?: string,
) {
  const userId = ownerId ?? (await requireSignedInUserId());
  await connectToDatabase();

  // First, before the name falls back to fullName: the model's output is
  // held to what a manual save allows, links go through the link rule, and
  // every description is sanitized (a document can carry text aimed at the
  // model as easily as a user can type it). Spec 0005, AC-7.
  const { data, changed } = clampImportedResume(input);

  const documentLanguage = input.documentLanguage ?? uiLocale;
  const resume = await createResumeRow(
    {
      userId,
      ...(data.personalDetails.fullName ? { name: data.personalDetails.fullName } : {}),
      personalDetails: { ...defaultPersonalDetails, ...data.personalDetails },
      links: data.links.map((link) => ({ ...link, id: randomUUID() })),
      employment: data.employment.map((entry) => ({ ...entry, id: randomUUID() })),
      education: data.education.map((entry) => ({ ...entry, id: randomUUID() })),
      skills: data.skills.map((entry) => ({ ...entry, id: randomUUID() })),
      languages: data.languages.map((entry) => ({ ...entry, id: randomUUID() })),
      customSections: data.customSections.map((section) => ({
        ...section,
        id: randomUUID(),
        items: section.items.map((item) => ({ ...item, id: randomUUID() })),
      })),
    },
    documentLanguage,
    "importedName",
  );
  const resumeId = String(resume._id);
  if (changed.length > 0) {
    logSecurityEvent({
      event: "import_clamped",
      resumeId,
      paths: changed.slice(0, IMPORT_CLAMP_LOGGED_PATHS),
      pathCount: changed.length,
    });
  }
  return resumeId;
}

export async function renameResume(resumeId: string, name: string) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await ResumeModel.findOneAndUpdate(
    { _id: resumeId, userId, archivedAt: null },
    { $set: { name } },
    { new: true },
  ).lean();
  if (!resume) {
    throw new Error("Resume not found");
  }
  return resume;
}

// Only a live resume: archiving one that is already archived would move
// its 30 day deletion clock.
export async function archiveResume(resumeId: string) {
  const userId = await requireSignedInUserId();
  await connectToDatabase();
  const resume = await ResumeModel.findOneAndUpdate(
    { _id: resumeId, userId, archivedAt: null },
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
    { _id: resumeId, userId, archivedAt: mongoose.trusted({ $ne: null }) },
    { $set: { archivedAt: null } },
    { new: true },
  ).lean();
  if (!resume) {
    throw new Error("Resume not found");
  }
  return resume;
}
