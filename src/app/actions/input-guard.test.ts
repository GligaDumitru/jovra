import { beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0003 AC-12. Server actions are public HTTP endpoints: whatever the
// TypeScript signature says, a caller can send any JSON value in any
// argument. This guard imports every module in src/app/actions/, lists its
// exports, and holds each one to the rule "parse every argument before
// touching anything": a hostile value in any argument gets an error result
// or a refusal, never a throw, and no dependency (database service, rate
// limiter, session, blob store, model) is called.
//
// A new action fails the first test below until it has a row in ACTIONS.

const AuthError = vi.hoisted(() => class AuthError extends Error {});
const UnsupportedPhotoFormatError = vi.hoisted(() => class extends Error {});

vi.mock("next-auth", () => ({ AuthError }));
vi.mock("@/auth", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: vi.fn(), getLocale: vi.fn() }));
vi.mock("@/i18n/request", () => ({ LOCALE_COOKIE: "locale" }));
vi.mock("ai", () => ({ generateObject: vi.fn(), generateText: vi.fn() }));
vi.mock("mammoth", () => ({ default: { extractRawText: vi.fn() } }));
vi.mock("@vercel/blob", () => ({ put: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/ai/client", () => ({ AI_MODEL: "fake-model", isAiConfigured: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/photo/process-photo", () => ({
  processPhoto: vi.fn(),
  UnsupportedPhotoFormatError,
}));
vi.mock("@/lib/auth/service", () => ({
  claimEmail: vi.fn(),
  linkGithubAccount: vi.fn(),
  registerUser: vi.fn(),
  requestLoginLink: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  updateProfile: vi.fn(),
  verifyEmailToken: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  RateLimitedError: class RateLimitedError extends Error {},
  consumeEmailRateLimit: vi.fn(),
  consumeRateLimitForCaller: vi.fn(),
  consumeRateLimitForIp: vi.fn(),
  refundEmailRateLimit: vi.fn(),
  refundRateLimitForIp: vi.fn(),
}));
vi.mock("@/lib/resume/service", () => ({
  archiveResume: vi.fn(),
  canAttachPhoto: vi.fn(),
  createResume: vi.fn(),
  createResumeFromImport: vi.fn(),
  createResumeFromOnboarding: vi.fn(),
  duplicateResume: vi.fn(),
  getActiveResume: vi.fn(),
  getRecentlyDeletedEntries: vi.fn(),
  listArchivedResumes: vi.fn(),
  recordDeletedEntry: vi.fn(),
  renameResume: vi.fn(),
  resolveLinks: vi.fn(),
  restoreArchivedResume: vi.fn(),
  restoreDeletedEntry: vi.fn(),
  rotateShareLink: vi.fn(),
  saveResumeSection: vi.fn(),
  setPhoto: vi.fn(),
  setSharing: vi.fn(),
}));

import * as auth from "@/auth";
import * as aiClient from "@/lib/ai/client";
import * as dal from "@/lib/auth/dal";
import * as authService from "@/lib/auth/service";
import * as processPhoto from "@/lib/photo/process-photo";
import * as rateLimit from "@/lib/rate-limit";
import * as resumeService from "@/lib/resume/service";
import {
  defaultCoverLetter,
  defaultLayoutSettings,
  defaultPersonalDetails,
  defaultTextSettings,
} from "@/lib/validations/resume";
import * as blob from "@vercel/blob";
import * as ai from "ai";
import mammoth from "mammoth";
import { getLocale, getTranslations } from "next-intl/server";
import * as cache from "next/cache";
import * as headers from "next/headers";
import * as navigation from "next/navigation";
import * as server from "next/server";

const modules = import.meta.glob<Record<string, unknown>>(["./*.ts", "!./*.test.ts"], {
  eager: true,
});

// Every mocked dependency an action could reach. Translations are left
// out: loading a message to word a refusal is not a dependency call.
const dependencies = [
  auth,
  aiClient,
  dal,
  authService,
  processPhoto,
  rateLimit,
  resumeService,
  blob,
  ai,
  mammoth,
  cache,
  headers,
  navigation,
  server,
].flatMap((mod) => Object.values(mod).filter((value) => vi.isMockFunction(value)));

const ID = "64b000000000000000000001";
const OTHER_ID = "64b000000000000000000002";
const EMAIL = "ada@example.com";

// What a hostile caller sends in place of a real argument: a query operator
// (a string id or a value that would reach a Mongoose filter), an array far
// past any cap, and a value of the wrong type.
const OPERATOR = { $ne: null };
const OVERSIZED = Array.from({ length: 10_001 }, () => "x");
const HOSTILE: [string, unknown][] = [
  ["an operator object", OPERATOR],
  ["an oversized array", OVERSIZED],
  ["a number", 42],
];

type Row = {
  // Arguments that parse. The control test proves they reach a dependency,
  // so a refusal in the hostile runs is down to the swapped argument.
  args: unknown[];
  // Argument positions that fall back to a safe default instead of refusing
  // (a redirect path, a tone). A hostile value there must still never reach
  // a dependency, but the call may go on.
  fallback?: number[];
};

const ACTIONS: Record<string, Row | "no arguments"> = {
  // resume.ts
  savePersonalDetailsAction: { args: [defaultPersonalDetails, ID, 3] },
  saveLinksAction: { args: [[], ID, 3] },
  saveEmploymentAction: { args: [[], ID, 3] },
  saveEducationAction: { args: [[], ID, 3] },
  saveSkillsAction: { args: [[], ID, 3] },
  saveLanguagesAction: { args: [[], ID, 3] },
  saveCustomSectionsAction: { args: [[], ID, 3] },
  saveSectionOrderAction: { args: [[], ID] },
  saveResumeNameAction: { args: ["Resume", ID] },
  saveAccentColorAction: { args: ["#2563eb", ID] },
  saveSkillsShowLevelAction: { args: [true, ID] },
  saveLanguagesShowLevelAction: { args: [true, ID] },
  saveTextSettingsAction: { args: [defaultTextSettings, ID] },
  saveLayoutSettingsAction: { args: [defaultLayoutSettings, ID] },
  saveDocumentLanguageAction: { args: ["fr", ID] },
  saveTemplateAction: { args: ["modern", ID] },
  saveCoverLetterAction: { args: [defaultCoverLetter, ID, 3] },
  setSharingAction: { args: [true, ID] },
  rotateShareLinkAction: { args: [ID] },
  recordDeletedEntryAction: { args: ["skills", { id: "s1", name: "TypeScript" }, "c1", ID] },
  getRecentlyDeletedEntriesAction: { args: [ID] },
  restoreDeletedEntryAction: { args: [OTHER_ID, ID] },
  listArchivedResumesAction: "no arguments",
  createResumeAction: "no arguments",
  finishOnboardingAction: { args: [{ templateId: "minimal", fullName: "Ada", email: EMAIL }] },
  duplicateResumeAction: { args: [ID] },
  renameResumeAction: { args: [ID, "Resume"] },
  archiveResumeAction: { args: [ID] },
  restoreArchivedResumeAction: { args: [ID] },
  clearAnonDraftCookie: "no arguments",
  // photo.ts
  uploadPhotoAction: { args: [new FormData(), ID] },
  removePhotoAction: { args: [ID] },
  // ai.ts
  rewriteBulletAction: { args: ["Did things"] },
  critiqueResumeAction: { args: [ID] },
  analyzeJobDescriptionAction: { args: ["React developer", ID] },
  generateCoverLetterAction: { args: ["React developer", ID, "warm"], fallback: [2] },
  // auth.ts
  loginAction: { args: [{ email: EMAIL, password: "secret" }] },
  registerAction: { args: [{ name: "Ada", email: EMAIL, password: "password1" }] },
  forgotPasswordAction: { args: [{ email: EMAIL }] },
  resetPasswordAction: { args: [{ token: "token", password: "password1" }] },
  verifyEmailAction: { args: [{ token: "token" }] },
  requestLoginLinkAction: { args: [{ email: EMAIL }] },
  claimEmailAction: { args: [{ email: EMAIL, name: "Ada" }, "/builder"], fallback: [1] },
  completeLoginLinkAction: { args: ["token"] },
  linkGithubAccountAction: { args: [{ email: EMAIL, password: "secret" }] },
  githubSignInAction: { args: ["/builder"], fallback: [0] },
  logoutAction: "no arguments",
  updateNameAction: { args: [{ name: "Ada" }] },
  // locale.ts
  setLocaleAction: { args: ["en"] },
  // resume-import.ts
  importResumeAction: { args: [new FormData()] },
  uploadCvAction: { args: [new FormData()] },
};

type Action = (...args: unknown[]) => Promise<unknown>;

const exported = Object.entries(modules).flatMap(([file, mod]) =>
  Object.entries(mod)
    .filter(([, value]) => typeof value === "function")
    .map(([name, fn]) => ({ file, name, fn: fn as Action })),
);
const byName = new Map(exported.map((entry) => [entry.name, entry.fn]));

const rows = Object.entries(ACTIONS).flatMap(([name, row]) =>
  row === "no arguments" ? [] : [{ name, ...row }],
);

const hostileCalls = rows.flatMap(({ name, args, fallback = [] }) =>
  args.flatMap((_, position) =>
    HOSTILE.filter(
      // A checked save's version is a number, so any whole one is valid.
      ([, value]) => !(typeof args[position] === "number" && typeof value === "number"),
    ).map(([label, value]) => ({
      name,
      position,
      label,
      args: args.map((arg, i) => (i === position ? value : arg)),
      fallsBack: fallback.includes(position),
    })),
  ),
);

// True when `needle` (by identity) sits anywhere inside `haystack`.
function contains(haystack: unknown, needle: unknown, seen = new Set<unknown>()): boolean {
  if (haystack === needle) {
    return true;
  }
  if (typeof haystack !== "object" || haystack === null || seen.has(haystack)) {
    return false;
  }
  seen.add(haystack);
  return Object.values(haystack).some((value) => contains(value, needle, seen));
}

function isRefusal(result: unknown): boolean {
  if (result === undefined) {
    return true;
  }
  if (Array.isArray(result)) {
    return result.length === 0;
  }
  return typeof result === "object" && result !== null && "error" in result;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getTranslations).mockResolvedValue(((key: string) => key) as never);
  vi.mocked(getLocale).mockResolvedValue("en");
  // Every limiter refuses, so a call that gets past parsing stops at the
  // first dependency instead of running deeper on empty mocks.
  const refused = { allowed: false, limit: 0, remaining: 0, retryAfterSeconds: 60 };
  vi.mocked(rateLimit.consumeRateLimitForCaller).mockResolvedValue(refused);
  vi.mocked(rateLimit.consumeRateLimitForIp).mockResolvedValue(refused);
  vi.mocked(rateLimit.consumeEmailRateLimit).mockResolvedValue(refused);
});

describe("server action input guard", () => {
  it("has a row for every exported action, and no row for one that is gone", () => {
    const names = exported.map((entry) => entry.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(0);

    const missing = names.filter((name) => !(name in ACTIONS));
    const stale = Object.keys(ACTIONS).filter((name) => !byName.has(name));
    expect(missing, "add these to ACTIONS in input-guard.test.ts").toEqual([]);
    expect(stale, "remove these from ACTIONS in input-guard.test.ts").toEqual([]);
  });

  it.each(rows)("$name: the valid arguments reach a dependency", async ({ name, args }) => {
    await byName.get(name)!(...args).catch(() => undefined);
    expect(dependencies.some((dependency) => vi.mocked(dependency).mock.calls.length > 0)).toBe(
      true,
    );
  });

  it.each(hostileCalls)(
    "$name: $label in argument $position is refused before any dependency",
    async ({ name, args, fallsBack }) => {
      const result = await byName.get(name)!(...args);

      for (const dependency of dependencies) {
        for (const call of vi.mocked(dependency).mock.calls) {
          expect(contains(call, OPERATOR)).toBe(false);
          expect(contains(call, OVERSIZED)).toBe(false);
        }
      }
      if (fallsBack) {
        return;
      }
      expect(isRefusal(result)).toBe(true);
      for (const dependency of dependencies) {
        expect(dependency).not.toHaveBeenCalled();
      }
    },
  );
});
