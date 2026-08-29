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

// Epic 7 — dashboard tests create/duplicate/delete resumes under this
// account, which would otherwise make the builder-user's own single
// resume ambiguous (resolveDefaultResumeId() would no longer know which
// of several resumes /builder should redirect to) if they shared one.
export const E2E_DASHBOARD_USER = {
  email: "e2e-dashboard@jovra.test",
  password: "E2eTestPassw0rd!",
  name: "E2E Dashboard User",
};
