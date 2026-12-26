import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://jovra.test" } }));
vi.mock("@/lib/email", () => ({ sendGithubLinkedEmail: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/models/User", () => ({
  UserModel: { findOne: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn(), create: vi.fn() },
}));

import {
  completePendingGithubLink,
  fetchGithubProfile,
  resolveGithubSignIn,
} from "@/lib/auth/github";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { sendGithubLinkedEmail } from "@/lib/email";
import { UserModel } from "@/models/User";
import mongoose from "mongoose";

const duplicateKey = () => Object.assign(new Error("E11000"), { code: 11000 });

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.resetAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchGithubProfile", () => {
  const email = (address: string, verified: boolean, primary = false) => ({
    email: address,
    verified,
    primary,
    visibility: null,
  });

  function stubGithub(profile: unknown, emails: () => Response | Promise<Response>) {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/user") ? Response.json(profile) : emails(),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const load = () => fetchGithubProfile({ tokens: { access_token: "secret-token" } });

  it.each([
    [
      "the public email when GitHub verified it, whatever its case",
      "Public@b.com",
      [email("main@b.com", true, true), email("public@b.com", true)],
      "public@b.com",
    ],
    [
      "the verified primary over an unverified public email",
      "public@b.com",
      [email("public@b.com", false), email("other@b.com", true), email("main@b.com", true, true)],
      "main@b.com",
    ],
    [
      "any verified email when the primary is not",
      null,
      [email("main@b.com", false, true), email("other@b.com", true)],
      "other@b.com",
    ],
    ["nothing when no email is verified", "main@b.com", [email("main@b.com", false, true)], null],
    ["nothing when there is no email at all", "main@b.com", [], null],
  ])("picks %s", async (_case, publicEmail, emails, expected) => {
    stubGithub({ id: 1, login: "ana", email: publicEmail }, () => Response.json(emails));

    const profile = await load();

    expect(profile).toMatchObject({ id: 1, login: "ana", email: expected });
    expect(profile).not.toHaveProperty("emailLookupFailed");
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ["an error status", () => Response.json({ message: "down" }, { status: 503 })],
    ["an unexpected body", () => Response.json({ message: "main@b.com" })],
    ["a network failure", () => Promise.reject(new TypeError("fetch failed"))],
  ])("drops the email and says the lookup failed on %s", async (_case, emails) => {
    stubGithub({ id: 1, email: "main@b.com" }, emails);

    expect(await load()).toMatchObject({ id: 1, email: null, emailLookupFailed: true });

    const logged = JSON.stringify(consoleError.mock.calls);
    expect(consoleError).toHaveBeenCalledOnce();
    expect(logged).not.toContain("main@b.com");
    expect(logged).not.toContain("secret-token");
  });

  it("does not look up emails when GitHub refused the profile", async () => {
    const fetchMock = stubGithub({ message: "Bad credentials" }, () => Response.json([]));

    expect(await load()).toEqual({ message: "Bad credentials" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

describe("resolveGithubSignIn", () => {
  const identity = {
    githubId: "gh1",
    email: "ana@b.com",
    name: "Ana",
    image: "new.png",
    emailLookupFailed: false,
  };

  // Answers by the key that was asked for, so a lookup by the wrong one
  // finds nothing.
  function stubAccounts(accounts: { byGithubId?: unknown; byEmail?: unknown }) {
    vi.mocked(UserModel.findOne).mockImplementation(((filter: Record<string, unknown>) =>
      Promise.resolve(
        (filter.githubId === "gh1" && accounts.byGithubId) ||
          (filter.email === "ana@b.com" && accounts.byEmail) ||
          null,
      )) as never);
  }

  it.each([
    ["a different email", { email: "changed@b.com" }],
    ["no verified email", { email: null }],
    ["a failed email lookup", { email: null, emailLookupFailed: true }],
  ])("signs a linked identity in with %s", async (_case, change) => {
    const save = vi.fn();
    const linked = { email: "ana@b.com", image: "old.png", save };
    stubAccounts({ byGithubId: linked });

    expect(await resolveGithubSignIn({ ...identity, ...change }, "fr")).toBe(true);

    expect(linked).toEqual({ email: "ana@b.com", image: "new.png", save });
    expect(save).toHaveBeenCalledOnce();
    expect(UserModel.create).not.toHaveBeenCalled();
    expect(UserModel.updateOne).not.toHaveBeenCalled();
  });

  it.each([
    [false, "github_email_unverified"],
    [true, "github_unavailable"],
  ])(
    "changes nothing without a verified email (lookup failed: %s)",
    async (emailLookupFailed, reason) => {
      stubAccounts({});

      expect(await resolveGithubSignIn({ ...identity, email: null, emailLookupFailed }, "fr")).toBe(
        `/login?error=${reason}`,
      );

      expect(UserModel.create).not.toHaveBeenCalled();
      expect(UserModel.updateOne).not.toHaveBeenCalled();
      expect(UserModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
        event: "sign_in_failed",
        provider: "github",
        reason,
      });
    },
  );

  it("creates a verified account for a new email", async () => {
    stubAccounts({});

    expect(await resolveGithubSignIn(identity, "fr")).toBe(true);

    expect(UserModel.create).toHaveBeenCalledExactlyOnceWith({
      email: "ana@b.com",
      name: "Ana",
      emailVerifiedAt: expect.any(Date),
      githubId: "gh1",
      image: "new.png",
    });
    // Nothing existed to link to, so there is nobody to warn.
    expect(sendGithubLinkedEmail).not.toHaveBeenCalled();
  });

  it("signs in when another first sign in created the account meanwhile", async () => {
    vi.mocked(UserModel.findOne)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ image: null, save: vi.fn() } as never);
    vi.mocked(UserModel.create).mockRejectedValueOnce(duplicateKey());

    expect(await resolveGithubSignIn(identity, "fr")).toBe(true);
    expect(UserModel.create).toHaveBeenCalledOnce();
  });

  it("tries only once more, and not at all for another error", async () => {
    stubAccounts({});
    vi.mocked(UserModel.create).mockRejectedValue(duplicateKey());
    await expect(resolveGithubSignIn(identity, "fr")).rejects.toThrow("E11000");
    expect(UserModel.create).toHaveBeenCalledTimes(2);

    vi.mocked(UserModel.create).mockReset().mockRejectedValue(new Error("down"));
    await expect(resolveGithubSignIn(identity, "fr")).rejects.toThrow("down");
    expect(UserModel.create).toHaveBeenCalledOnce();
  });

  // Two sign-ins at once with one identity: the account was read by email just
  // before the other one linked it, so the copy in hand is out of date and
  // only the write can tell.
  it.each([
    ["created", new Date()],
    ["took over", null],
  ])("signs in when another sign in %s the account meanwhile", async (_case, emailVerifiedAt) => {
    stubAccounts({ byEmail: { _id: "u1", emailVerifiedAt } });
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null);
    vi.mocked(UserModel.updateOne).mockResolvedValue({ matchedCount: 0 } as never);

    expect(await resolveGithubSignIn(identity, "fr")).toBe(true);
  });

  describe("on an account whose email was never verified", () => {
    const account = { _id: "u1", email: "ana@b.com", emailVerifiedAt: null };

    it("hands it over in one step, dropping everything a stranger could hold", async () => {
      stubAccounts({ byEmail: account });
      vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(account as never);

      expect(await resolveGithubSignIn(identity, "fr")).toBe(true);

      expect(UserModel.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
        { _id: "u1", emailVerifiedAt: null },
        {
          $set: {
            passwordHash: null,
            emailVerificationTokenHash: null,
            emailVerificationTokenExpiresAt: null,
            passwordResetTokenHash: null,
            passwordResetTokenExpiresAt: null,
            loginLinkTokenHash: null,
            loginLinkTokenExpiresAt: null,
            onboardingClaimTokenHash: null,
            onboardingClaimTokenExpiresAt: null,
            pendingGithubId: null,
            pendingGithubImage: null,
            pendingGithubLinkExpiresAt: null,
            githubId: "gh1",
            image: "new.png",
            sessionsValidFrom: expect.any(Date),
            emailVerifiedAt: expect.any(Date),
          },
        },
      );
      expect(vi.mocked(logSecurityEvent).mock.calls).toEqual([
        [{ event: "email_verified", method: "github", userId: "u1" }],
        [{ event: "github_linked", method: "github_verified_email", userId: "u1" }],
      ]);
      expect(sendGithubLinkedEmail).toHaveBeenCalledExactlyOnceWith(
        "ana@b.com",
        expect.any(Date),
        "https://jovra.test/forgot-password",
        "fr",
      );
    });

    it("asks for proof instead when the account was verified in the meantime", async () => {
      stubAccounts({ byEmail: account });
      vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null);
      vi.mocked(UserModel.updateOne).mockResolvedValue({ matchedCount: 1 } as never);

      expect(await resolveGithubSignIn(identity, "fr")).toBe("/link-account?email=ana%40b.com");
      expect(sendGithubLinkedEmail).not.toHaveBeenCalled();
    });
  });

  it("never links a verified account silently", async () => {
    stubAccounts({ byEmail: { _id: "u1", emailVerifiedAt: new Date() } });
    vi.mocked(UserModel.updateOne).mockResolvedValue({ matchedCount: 1 } as never);
    const before = Date.now();

    expect(await resolveGithubSignIn(identity, "fr")).toBe("/link-account?email=ana%40b.com");

    expect(UserModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(UserModel.updateOne).toHaveBeenCalledExactlyOnceWith(
      { _id: "u1", githubId: mongoose.trusted({ $ne: "gh1" }) },
      {
        $set: {
          pendingGithubId: "gh1",
          pendingGithubImage: "new.png",
          pendingGithubLinkExpiresAt: expect.any(Date),
        },
      },
    );
    const update = vi.mocked(UserModel.updateOne).mock.calls[0][1] as {
      $set: { pendingGithubLinkExpiresAt: Date };
    };
    const ttl = update.$set.pendingGithubLinkExpiresAt.getTime() - before;
    expect(ttl).toBeGreaterThanOrEqual(10 * 60_000);
    expect(ttl).toBeLessThan(11 * 60_000);
  });
});

describe("completePendingGithubLink", () => {
  const user = {
    _id: "u1",
    email: "ana@b.com",
    pendingGithubId: "gh1",
    pendingGithubImage: "new.png",
  };

  it("links a verified account with an unexpired link, in one step", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(user as never);

    expect(await completePendingGithubLink(user, "password", "fr")).toBe(true);

    expect(UserModel.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      {
        _id: "u1",
        emailVerifiedAt: mongoose.trusted({ $ne: null }),
        pendingGithubId: "gh1",
        pendingGithubLinkExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }),
      },
      {
        $set: {
          githubId: "gh1",
          image: "new.png",
          pendingGithubId: null,
          pendingGithubImage: null,
          pendingGithubLinkExpiresAt: null,
        },
      },
    );
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "github_linked",
      method: "password",
      userId: "u1",
    });
    // covers: spec 0013 AC-10: the email goes out in the caller's locale
    expect(sendGithubLinkedEmail).toHaveBeenCalledExactlyOnceWith(
      "ana@b.com",
      expect.any(Date),
      "https://jovra.test/forgot-password",
      "fr",
    );
  });

  it("keeps the current picture when GitHub gave none", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(user as never);

    await completePendingGithubLink({ ...user, pendingGithubImage: null }, "magic_link", "fr");

    expect(vi.mocked(UserModel.findOneAndUpdate).mock.calls[0][1]).not.toHaveProperty("$set.image");
  });

  it("does nothing with no link pending", async () => {
    expect(
      await completePendingGithubLink({ ...user, pendingGithubId: null }, "magic_link", "fr"),
    ).toBe(false);
    expect(UserModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("reports a link that expired, or that another account took", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValueOnce(null);
    expect(await completePendingGithubLink(user, "password", "fr")).toBe(false);

    vi.mocked(UserModel.findOneAndUpdate).mockRejectedValueOnce(duplicateKey());
    expect(await completePendingGithubLink(user, "password", "fr")).toBe(false);

    expect(sendGithubLinkedEmail).not.toHaveBeenCalled();
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  it("lets any other database error through", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockRejectedValueOnce(new Error("down"));
    await expect(completePendingGithubLink(user, "password", "fr")).rejects.toThrow("down");
  });

  it("stays linked when the email fails, and logs no address", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(user as never);
    vi.mocked(sendGithubLinkedEmail).mockRejectedValue(new Error("ana@b.com bounced"));

    expect(await completePendingGithubLink(user, "password", "fr")).toBe(true);

    expect(consoleError).toHaveBeenCalledOnce();
    expect(String(consoleError.mock.calls[0])).not.toContain("ana@b.com");
  });
});
