import type { TemplateId } from "../src/lib/validations/resume";
import { deriveE2eMongoUri } from "./mongo-uri";

// Unlike `next build`/`next dev`, a plain Node process (this config, and
// global-setup.ts) doesn't auto-load .env.local. CI doesn't have that file
// at all — it sets MONGODB_URI directly — so this is a no-op there.
if (!process.env.CI) {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No .env.local present; nothing to load.
  }
}

// CI sets MONGODB_URI directly to a throwaway service-container database.
// Locally, prefer a dedicated E2E_MONGODB_URI (its own Atlas DB user,
// scoped only to jovra_e2e — least-privilege, and doesn't require widening
// the main app user's permissions). Falls back to deriving a jovra_e2e
// database from the prod credentials if no dedicated user has been set up.
export const E2E_MONGODB_URI = process.env.CI
  ? process.env.MONGODB_URI!
  : (process.env.E2E_MONGODB_URI ??
    deriveE2eMongoUri(process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/jovra_e2e"));

export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;

// Separate accounts per spec file that mutates resume data, so parallel
// runs never race on the same document — this seeded set is idempotent and
// reset to a known state on every global-setup run (see global-setup.ts).
export const E2E_TEST_USER = {
  email: "e2e-auth@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Auth User",
};

export const E2E_BUILDER_USER = {
  email: "e2e-builder@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Builder User",
};

export const E2E_SHARE_USER = {
  email: "e2e-share@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Share User",
};

// Its own account, not E2E_SHARE_USER — "DOCX export 404s for a template
// that doesn't support it" (builder.spec.ts) switches E2E_SHARE_USER's
// templateId to Classic and never switches it back (global-setup.ts's own
// upsert doesn't reset templateId on an existing document, only on
// insert), which would otherwise make this account's own template a moving
// target the pagination spec can't rely on staying pagination-compatible.
export const E2E_SHARE_PAGINATED_USER = {
  email: "e2e-share-paginated@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Share Paginated User",
};

// Epic 7 — dashboard tests create/duplicate/delete resumes under this
// account, which would otherwise make the builder-user's own single
// resume ambiguous (resolveDefaultResumeId() would no longer know which
// of several resumes /builder should redirect to) if they shared one.
export const E2E_DASHBOARD_USER = {
  email: "e2e-dashboard@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Dashboard User",
};

// The keyboard section-reorder test's drag distance is geometry-dependent
// (dnd-kit's default sortable coordinate getter moves by the dragged
// element's own rendered height per arrow press) — sharing E2E_BUILDER_USER
// made it flaky purely from file position: every other builder.spec.ts test
// that runs first adds real, uncleaned-up Employment/Education entries to
// that same account, growing the card stack until a single ArrowDown
// over/undershoots. A dedicated account whose resume is always reset to
// zero entries removes the dependency at its root instead of relying on
// staying "early enough" in an ever-growing file.
export const E2E_REORDER_USER = {
  email: "e2e-reorder@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Reorder User",
};

// GitHub-account-linking spec: a password account seeded with a *pending*
// GitHub link already attached (global-setup.ts), simulating exactly what
// src/auth.ts's signIn callback leaves behind on a real OAuth round-trip —
// there's no way to drive a real GitHub OAuth handshake from Playwright, so
// this is the same "seed the hard-to-reach precondition directly" approach
// E2E_REORDER_USER already uses for its own always-zero-entries state.
export const E2E_LINK_USER = {
  email: "e2e-link@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Link User",
};

// Mobile-native redesign specs (`*.mobile.spec.ts`, only run on the
// "mobile" Playwright project) — its own dedicated account, seeded with
// exactly two known Employment entries (global-setup.ts) so the mobile
// ↑/↓ reorder buttons and the section-pill nav have real, predictable
// content to act on, without racing E2E_BUILDER_USER's own
// ever-growing entry count from the desktop suite (same reasoning as
// E2E_REORDER_USER's own dedicated account).
export const E2E_MOBILE_USER = {
  email: "e2e-mobile@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Mobile User",
};

// Photo-SSRF regression spec: seeded with a resume whose stored photo URL
// points at a host we never issued (global-setup.ts), which is exactly the
// state a pre-fix write could leave behind. Its own account and its own
// fixed shareId so the spec can hit the public page without driving the
// sharing UI, and without racing the other share accounts.
export const E2E_PHOTO_USER = {
  email: "e2e-photo@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Photo User",
};

// Deliberately a dead local port: if the read-time guard ever regresses,
// the page tries to load this and the spec's request listener sees it.
export const E2E_HOSTILE_PHOTO_URL = "http://127.0.0.1:9/ssrf-probe.jpg";
export const E2E_PHOTO_SHARE_ID = "e2ephotossrf";

// Rate-limit spec: its own inbox to exhaust. The mail limit is keyed on
// the recipient, so spending this one leaves every other spec's budget
// alone.
export const E2E_RATE_LIMIT_USER = {
  email: "e2e-rate-limit@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Rate Limit User",
};

// Password-attempt limit spec: its own account, since the test locks
// password sign-in on it for the rest of the window. The magic link token
// is seeded like E2E_MAGIC_LINK_TOKEN, to prove that way in stays open.
export const E2E_LOCKOUT_USER = {
  email: "e2e-lockout@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Lockout User",
};

export const E2E_LOCKOUT_MAGIC_LINK_TOKEN = "e2e-lockout-magic-link-token-0123456789ab";

// Share-link rotation spec: its own account, since the test turns
// sharing on and replaces the link, and the other share accounts assert
// their own link's stability.
export const E2E_SHARE_ROTATE_USER = {
  email: "e2e-share-rotate@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Share Rotate User",
};

// Seeded with shareExpiresAt already in the past (global-setup.ts): the
// 90-day window cannot be waited out in a test.
export const E2E_EXPIRED_SHARE_ID = "e2eexpiredshare";
// Magic-link happy path: the only way to exercise a real, valid token
// end to end without a live inbox is to seed its hash directly
// (global-setup.ts), the same "seed the hard-to-reach precondition"
// approach E2E_LINK_USER already uses for a pending GitHub link.
export const E2E_MAGIC_LINK_USER = {
  email: "e2e-magic-link@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Magic Link User",
};

export const E2E_MAGIC_LINK_TOKEN = "e2e-magic-link-token-0123456789abcdef";

// Emailed link specs (email-links.spec.ts): an unverified account and an
// account with a reset under way, their tokens seeded like the one above.
export const E2E_VERIFY_USER = {
  email: "e2e-verify@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Verify User",
};

export const E2E_VERIFY_TOKEN = "e2e-verify-token-0123456789abcdef";

export const E2E_RESET_USER = {
  email: "e2e-reset@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Reset User",
};

export const E2E_RESET_TOKEN = "e2e-reset-token-0123456789abcdef";

// Screenshot specs and the audit baseline (e2e/visual, scripts/baseline):
// read only by convention. Owns one resume per template, all rendering the
// same fixture, fully replaced on every seed.
export const E2E_VISUAL_USER = {
  email: "e2e-visual@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Visual User",
};

// Fixed ids keep every URL stable between runs. Typed as a full Record, so
// adding a template without giving it an id here fails the typecheck.
export const VISUAL_RESUME_IDS: Record<TemplateId, string> = {
  minimal: "65a000000000000000000001",
  modern: "65a000000000000000000002",
  classic: "65a000000000000000000003",
  essential: "65a000000000000000000004",
  professional: "65a000000000000000000005",
  signal: "65a000000000000000000006",
  fieldnote: "65a000000000000000000007",
  numeral: "65a000000000000000000008",
  fullstop: "65a000000000000000000009",
  banner: "65a00000000000000000000a",
  foundry: "65a00000000000000000000b",
  council: "65a00000000000000000000c",
  confetti: "65a00000000000000000000d",
  ledger: "65a00000000000000000000e",
  atelier: "65a00000000000000000000f",
  milan: "65a000000000000000000010",
};

// Sharing is on for the minimal resume only.
export const E2E_VISUAL_SHARE_ID = "e2evisualshare";

// GitHub does not pass repository secrets to workflows triggered by a
// Dependabot pull request — those read from a separate Dependabot secrets
// store — so BLOB_READ_WRITE_TOKEN arrives empty on every one of them and
// the photo upload genuinely fails. Since #166 made a failed upload keep
// its dialog open and report the message, that failure is now deterministic
// rather than intermittent, and it blocked all seven open Dependabot PRs.
//
// A test that cannot run without a credential should say so rather than
// fail: the one spec that performs a real upload skips on this flag, and
// Playwright reports it as skipped. Every other run — ordinary pushes and
// non-Dependabot pull requests — has the secret and exercises the full
// path. Adding the token to the repository's Dependabot secrets would also
// work, and would be strictly better; this makes the suite honest in the
// meantime, and keeps working whether or not that happens.
export const HAS_BLOB_TOKEN = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
