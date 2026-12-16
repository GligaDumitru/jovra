import { defineConfig, devices } from "@playwright/test";

import { E2E_BASE_URL, E2E_MONGODB_URI } from "./e2e/env";
import { assertE2eMongoUri } from "./e2e/mongo-uri";
import { serverEnv } from "./e2e/server-env";
import { VISUAL_STORAGE_STATE } from "./e2e/visual/constants";

// Set only by scripts/visual/run.sh. Screenshots depend on the operating
// system's font rendering, so their projects don't even exist outside the
// Docker image the reference PNGs come from: a run on a Mac can neither
// fail on font differences nor write references CI can't match. It also
// keeps them out of a plain `playwright test`.
const isVisualRun = process.env.PLAYWRIGHT_VISUAL_DOCKER === "1";
if (isVisualRun) {
  assertE2eMongoUri(E2E_MONGODB_URI);
}

const VISUAL_SPECS = /.*\.visual\.(spec|setup)\.ts/;

const visualProject = {
  dependencies: ["visual-setup"],
  // One at a time and no retries: a shot that needs a second try is
  // flaky, and should be fixed rather than hidden.
  workers: 1,
  retries: 0,
  snapshotPathTemplate: "{testDir}/visual/__screenshots__/{projectName}/{arg}{ext}",
};
const visualUse = {
  storageState: VISUAL_STORAGE_STATE,
  timezoneId: "UTC",
};

const visualProjects = [
  { name: "visual-setup", testMatch: /.*\.visual\.setup\.ts/, retries: 0 },
  {
    ...visualProject,
    name: "visual-desktop",
    testMatch: /.*\.visual\.spec\.ts/,
    use: { ...devices["Desktop Chrome"], ...visualUse },
  },
  {
    ...visualProject,
    name: "visual-mobile",
    testMatch: /pages\.visual\.spec\.ts/,
    use: { ...devices["Pixel 7"], ...visualUse },
  },
];

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // One worker everywhere. Every spec shares one server, and that server
  // runs at most two PDF renders at once (spec 0006, AC-15), so parallel
  // specs that export would fail each other with 503.
  workers: 1,
  // Visual runs need the HTML report as well: it holds the diff images.
  reporter: isVisualRun
    ? [["list"], ["html", { open: "never" }]]
    : process.env.CI
      ? "list"
      : "html",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    // Regular specs run on desktop only; `*.mobile.spec.ts` files run only
    // on the "mobile" project below (see the mirrored testMatch there) —
    // keeps the mobile-native redesign's own coverage from doubling every
    // existing desktop spec's CI time for surfaces that never change
    // between the two.
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: [/.*\.mobile\.spec\.ts/, VISUAL_SPECS],
    },
    {
      // Pixel 7, not an iPhone preset — deliberately stays on the
      // `chromium` engine (its `defaultBrowserType`) so this project
      // doesn't need CI to install and maintain a second browser engine
      // (webkit) just for one viewport-size concern; the mobile-native
      // redesign is a CSS/layout/JS concern, not a rendering-engine one.
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testMatch: /.*\.mobile\.spec\.ts/,
    },
    ...(isVisualRun ? visualProjects : []),
  ],
  // Tests run against a production build, not `next dev` — matching Next's
  // own recommendation, and doubly important here: two of this session's
  // three real production incidents (a jsdom/Turbopack bundling crash, plus
  // this project's earlier PDF-export chromium binary issue) were only ever
  // reproducible under an actual production build, never in dev.
  webServer: {
    // Runs next start through a small wrapper that filters a short,
    // explicit allowlist of known-expected error blocks out of what
    // reaches the terminal (see run-filtered-server.mjs) — specs that
    // trigger real errors on purpose (a placeholder email key, deliberately
    // wrong login credentials) shouldn't make every other run's output
    // suspect. Playwright's own webServer.stdout/stderr only supports
    // "pipe"/"ignore", not selective filtering, hence the wrapper.
    command: `pnpm build && node e2e/run-filtered-server.mjs`,
    url: E2E_BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: isVisualRun ? 600_000 : 180_000,
    env: serverEnv,
  },
});
