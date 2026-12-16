import { createHash } from "node:crypto";

import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import { DeletedResumeEntryModel } from "../src/models/DeletedResumeEntry";
import { ExportLeaseModel } from "../src/models/ExportLease";
import { RateLimitModel } from "../src/models/RateLimit";
import { ResumeModel } from "../src/models/Resume";
import { UserModel } from "../src/models/User";
import {
  E2E_BUILDER_USER,
  E2E_DASHBOARD_USER,
  E2E_EXPIRED_SHARE_ID,
  E2E_HOSTILE_PHOTO_URL,
  E2E_LINK_USER,
  E2E_LOCKOUT_MAGIC_LINK_TOKEN,
  E2E_LOCKOUT_USER,
  E2E_MAGIC_LINK_TOKEN,
  E2E_MAGIC_LINK_USER,
  E2E_MOBILE_USER,
  E2E_MONGODB_URI,
  E2E_PHOTO_SHARE_ID,
  E2E_PHOTO_USER,
  E2E_RATE_LIMIT_USER,
  E2E_REORDER_USER,
  E2E_RESET_TOKEN,
  E2E_RESET_USER,
  E2E_SHARE_PAGINATED_USER,
  E2E_SHARE_ROTATE_USER,
  E2E_SHARE_USER,
  E2E_TEST_USER,
  E2E_VERIFY_TOKEN,
  E2E_VERIFY_USER,
  E2E_VISUAL_SHARE_ID,
  E2E_VISUAL_USER,
  VISUAL_RESUME_IDS,
} from "./env";
import { VISUAL_RESUME_CONTENT, VISUAL_RESUME_DATE } from "./fixtures/visual-resume";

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

  // The app never builds indexes (autoIndex is off everywhere, see
  // src/lib/db.ts), so the e2e database gets them here: the unique shareId
  // index and the TTL indexes (anon_draft_ttl, archived_ttl) exist for the
  // suite exactly as the models declare them. syncIndexes also drops an
  // index the model no longer declares, such as a plain archivedAt index
  // left from before archived_ttl, which would otherwise block the build.
  // Safe only because this is the dedicated e2e database.
  await ResumeModel.syncIndexes();
  await DeletedResumeEntryModel.syncIndexes();

  // Rate-limit counters are per fixed window, so a second run inside the
  // same hour would otherwise start against a partly-spent budget — and
  // the spec that deliberately exhausts a bucket would leave it exhausted
  // for the next run.
  await RateLimitModel.deleteMany({});

  // One PDF export per caller (spec 0006, AC-4). A run that crashed mid
  // export can leave a live lease for up to 60 seconds, which would refuse
  // the next run's first export with 409.
  await ExportLeaseModel.syncIndexes();
  await ExportLeaseModel.deleteMany({});

  const [
    ,
    builderUser,
    shareUser,
    dashboardUser,
    reorderUser,
    ,
    sharePaginatedUser,
    mobileUser,
    photoUser,
    ,
    shareRotateUser,
    ,
    visualUser,
  ] = await Promise.all([
    seedUser(E2E_TEST_USER),
    seedUser(E2E_BUILDER_USER),
    seedUser(E2E_SHARE_USER),
    seedUser(E2E_DASHBOARD_USER),
    seedUser(E2E_REORDER_USER),
    seedUser(E2E_LINK_USER),
    seedUser(E2E_SHARE_PAGINATED_USER),
    seedUser(E2E_MOBILE_USER),
    seedUser(E2E_PHOTO_USER),
    seedUser(E2E_RATE_LIMIT_USER),
    seedUser(E2E_SHARE_ROTATE_USER),
    seedUser(E2E_MAGIC_LINK_USER),
    seedUser(E2E_VISUAL_USER),
    seedUser(E2E_LOCKOUT_USER),
    seedUser(E2E_VERIFY_USER),
    seedUser(E2E_RESET_USER),
  ]);

  // Live magic-link tokens, stored the way requestLoginLink stores one
  // (hash only, with a future expiry). Seeded rather than mailed: there
  // is no inbox in CI, and the happy path — a real token actually
  // signing someone in through the confirmation page — is the half of
  // this flow worth proving.
  for (const [user, token] of [
    [E2E_MAGIC_LINK_USER, E2E_MAGIC_LINK_TOKEN],
    [E2E_LOCKOUT_USER, E2E_LOCKOUT_MAGIC_LINK_TOKEN],
  ] as const) {
    await UserModel.findOneAndUpdate(
      { email: user.email },
      {
        loginLinkTokenHash: createHash("sha256").update(token).digest("hex"),
        loginLinkTokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        // Hours ahead, so the resend cooldown never lapses during a run: the
        // lockout spec passes through the login form's email step, which
        // would otherwise mail a new link and replace this token.
        loginLinkLastSentAt: new Date(Date.now() + 4 * 60 * 60 * 1000),
      },
    );
  }

  // Hours ahead, like the pending GitHub link below.
  const linkExpiry = new Date(Date.now() + 4 * 60 * 60 * 1000);
  await UserModel.updateOne(
    { email: E2E_VERIFY_USER.email },
    {
      emailVerifiedAt: null,
      emailVerificationTokenHash: createHash("sha256").update(E2E_VERIFY_TOKEN).digest("hex"),
      emailVerificationTokenExpiresAt: linkExpiry,
    },
  );
  // Linked to GitHub, which the reset has to undo.
  await UserModel.updateOne(
    { email: E2E_RESET_USER.email },
    {
      githubId: "e2e-reset-github-id",
      passwordResetTokenHash: createHash("sha256").update(E2E_RESET_TOKEN).digest("hex"),
      passwordResetTokenExpiresAt: linkExpiry,
    },
  );

  // Attaches a pending GitHub identity exactly like src/auth.ts's signIn
  // callback does mid-OAuth-flow — see E2E_LINK_USER's own comment for why
  // this is seeded directly rather than driven through a real GitHub login.
  //
  // Expiry is hours out rather than the real flow's ten minutes: both
  // /link-account and linkGithubAccount refuse an expired pending link, and
  // a full suite run takes long enough that a ten-minute window could lapse
  // before this spec gets its turn.
  await UserModel.findOneAndUpdate(
    { email: E2E_LINK_USER.email },
    {
      pendingGithubId: "e2e-github-account-id",
      pendingGithubImage: null,
      pendingGithubLinkExpiresAt: new Date(Date.now() + 4 * 60 * 60 * 1000),
    },
  );

  // Shared by every account below that needs to start from a real,
  // fully-empty resume every run — no leftover entries from a previous run
  // to confuse assertions (builder user) or throw off drag-distance
  // geometry (reorder user, see env.ts's own comment on E2E_REORDER_USER).
  function cleanSlateResume(userId: typeof builderUser._id) {
    return {
      userId,
      name: "Resume",
      templateId: "minimal" as const,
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
      skillsShowLevel: true,
      languages: [],
      languagesShowLevel: true,
      customSections: [],
      sectionOrder: ["employment", "education", "skills", "languages"],
      sharingEnabled: false,
      archivedAt: null,
    };
  }

  // Builder spec starts from a clean slate every run.
  await ResumeModel.findOneAndUpdate(
    { userId: builderUser._id },
    cleanSlateResume(builderUser._id),
    { upsert: true },
  );

  // Reorder spec's resume must stay at zero Employment/Education entries on
  // every run — that's the whole point of this dedicated account.
  await ResumeModel.findOneAndUpdate(
    { userId: reorderUser._id },
    cleanSlateResume(reorderUser._id),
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

  // Pagination spec's own dedicated account (see E2E_SHARE_PAGINATED_USER's
  // comment) — templateId pinned to "minimal" on every run, not just on
  // insert, since the whole point is that this account's template must
  // never be left on whatever a prior run's test happened to switch it to.
  await ResumeModel.findOneAndUpdate(
    { userId: sharePaginatedUser._id },
    {
      userId: sharePaginatedUser._id,
      personalDetails: { fullName: "E2E Share Paginated User", headline: "QA Engineer" },
      templateId: "minimal",
      sharingEnabled: false,
    },
    { upsert: true, setDefaultsOnInsert: true },
  );

  // Photo-SSRF regression spec: a resume already holding a photo URL we
  // never issued, pinned to a known shareId with sharing on. This is the
  // state a write from before the schema was tightened would have left in
  // the database, so the spec exercises the read-time guard specifically,
  // not just the write-side rejection.
  await ResumeModel.findOneAndUpdate(
    { userId: photoUser._id },
    {
      userId: photoUser._id,
      name: "Photo SSRF Resume",
      personalDetails: {
        fullName: "E2E Photo User",
        headline: "QA Engineer",
        photo: { url: E2E_HOSTILE_PHOTO_URL, pathname: "../../someone-elses-blob.jpg" },
        showPhoto: true,
      },
      templateId: "minimal",
      shareId: E2E_PHOTO_SHARE_ID,
      sharingEnabled: true,
      archivedAt: null,
    },
    { upsert: true, setDefaultsOnInsert: true },
  );

  // Share-rotation spec: sharing starts off every run (the spec turns it
  // on itself) and the account holds exactly one resume. deleteMany
  // first, like the dashboard user: this spec rotates share ids, and a
  // stray second resume left by an earlier run would make /builder
  // resolve to whichever was touched last.
  await ResumeModel.deleteMany({ userId: shareRotateUser._id });
  await ResumeModel.create({
    userId: shareRotateUser._id,
    name: "Share Rotate Resume",
    personalDetails: { fullName: "E2E Share Rotate User", headline: "QA Engineer" },
    templateId: "minimal",
    sharingEnabled: false,
    archivedAt: null,
  });

  // A share that is enabled and non-archived but past its window — the
  // only thing stopping it is shareExpiresAt, which is the point. Owned
  // by an anon draft rather than a seeded account: attaching it to one
  // would give that account a second resume, and /builder would then
  // resolve to whichever was touched last.
  await ResumeModel.findOneAndUpdate(
    { shareId: E2E_EXPIRED_SHARE_ID },
    {
      anonId: "e2e-expired-share-anon",
      name: "Expired Share Resume",
      personalDetails: { fullName: "E2E Expired Share", headline: "QA Engineer" },
      templateId: "minimal",
      shareId: E2E_EXPIRED_SHARE_ID,
      sharingEnabled: true,
      shareExpiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      archivedAt: null,
    },
    { upsert: true, setDefaultsOnInsert: true },
  );

  // Dashboard spec (Epic 7) gets a clean slate too: exactly one resume,
  // nothing archived from a prior run left lingering in "Recently
  // deleted," and any extra resumes a prior run's "New resume"/Duplicate
  // clicks created are removed outright — deleteMany here, not
  // archiveMany, since a stray archived-but-not-yet-expired resume from a
  // previous run would otherwise still count toward this user's resume
  // list and break a test asserting an exact count.
  await ResumeModel.deleteMany({ userId: dashboardUser._id });
  await ResumeModel.create({
    userId: dashboardUser._id,
    name: "Dashboard Test Resume",
  });

  // Mobile spec's own account (see E2E_MOBILE_USER's comment) — two known,
  // ordered Employment entries every run, so the mobile ↑/↓ reorder
  // buttons and the section-pill nav have real content without depending
  // on any other spec's own accumulated state.
  await ResumeModel.findOneAndUpdate(
    { userId: mobileUser._id },
    {
      ...cleanSlateResume(mobileUser._id),
      personalDetails: { fullName: "E2E Mobile User", headline: "QA Engineer" },
      employment: [
        {
          id: "mobile-job-1",
          company: "Acme",
          title: "Engineer",
          location: "",
          startDate: "2020-01",
          endDate: "2022-01",
          current: false,
          description: "",
        },
        {
          id: "mobile-job-2",
          company: "Widgets Inc",
          title: "Manager",
          location: "",
          startDate: "2022-02",
          endDate: "",
          current: true,
          description: "",
        },
      ],
    },
    { upsert: true },
  );

  // Screenshot and baseline account: one resume per template. replaceOne,
  // not an upserting update, so no field from an earlier run survives.
  // Anything else on the account goes too, since an extra resume would show
  // up on the dashboard shot. Sequential, because the dashboard sorts by
  // updatedAt, these all tie, and insertion order then decides.
  await ResumeModel.deleteMany({
    userId: visualUser._id,
    _id: { $nin: Object.values(VISUAL_RESUME_IDS) },
  });
  for (const [templateId, _id] of Object.entries(VISUAL_RESUME_IDS)) {
    await ResumeModel.replaceOne(
      { _id },
      {
        ...VISUAL_RESUME_CONTENT,
        userId: visualUser._id,
        name: `Visual ${templateId}`,
        templateId,
        ...(templateId === "minimal"
          ? { shareId: E2E_VISUAL_SHARE_ID, sharingEnabled: true }
          : { sharingEnabled: false }),
        archivedAt: null,
        createdAt: VISUAL_RESUME_DATE,
        updatedAt: VISUAL_RESUME_DATE,
      },
      { upsert: true, timestamps: false },
    );
  }

  await mongoose.disconnect();
}
