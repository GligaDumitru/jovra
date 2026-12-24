import mongoose from "mongoose";
import "server-only";

import { z } from "zod";

import type { Locale } from "@/i18n/locales";
import { appUrl } from "@/lib/app-url";
import { connectToDatabase } from "@/lib/db";
import { sendGithubLinkedEmail } from "@/lib/email";
import { UserModel } from "@/models/User";

import { logSecurityEvent } from "./security-log";

const GITHUB_API = "https://api.github.com";
const GITHUB_TIMEOUT_MS = 10_000;
const GITHUB_LINK_TTL_MS = 10 * 60 * 1000;

const githubEmailsSchema = z.array(
  z.object({ email: z.string(), primary: z.boolean(), verified: z.boolean() }),
);
type GithubEmail = z.infer<typeof githubEmailsSchema>[number];

function githubGet(path: string, accessToken: string | undefined) {
  return fetch(`${GITHUB_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}`, "User-Agent": "authjs" },
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });
}

// The public profile email first, so most people keep the address they
// already sign in with, then the primary, then any other verified one.
function pickVerifiedEmail(emails: GithubEmail[], publicEmail: unknown): string | null {
  const verified = emails.filter((entry) => entry.verified);
  const wanted = typeof publicEmail === "string" ? publicEmail.toLowerCase() : null;
  const picked =
    verified.find((entry) => entry.email.toLowerCase() === wanted) ??
    verified.find((entry) => entry.primary) ??
    verified[0];
  return picked?.email ?? null;
}

// Replaces the provider's own userinfo request, which takes the email from
// GitHub without looking at whether GitHub verified it. Here `email` is a
// verified address or null, and nothing else.
//
// A failed email lookup does not fail the sign-in: an account that is
// already linked is found by its GitHub id and needs no email.
export async function fetchGithubProfile({ tokens }: { tokens: { access_token?: string } }) {
  const profile = await (await githubGet("/user", tokens.access_token)).json();
  // An error body. Auth.js refuses a profile with no id.
  if (!profile?.id) {
    return profile;
  }

  try {
    const response = await githubGet("/user/emails?per_page=100", tokens.access_token);
    if (!response.ok) {
      throw new Error(`GitHub answered ${response.status}`);
    }
    const emails = githubEmailsSchema.parse(await response.json());
    return { ...profile, email: pickVerifiedEmail(emails, profile.email) };
  } catch (error) {
    // The name only: a parse error can quote what it was given.
    console.error("GitHub email lookup failed", error instanceof Error ? error.name : "unknown");
    return { ...profile, email: null, emailLookupFailed: true };
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === 11000;
}

type LinkedUser = { _id: { toString(): string }; email: string };

// Every path that adds GitHub to an existing account ends here, after the
// change is saved. A failed email never undoes the link.
async function recordGithubLinked(
  user: LinkedUser,
  method: "password" | "magic_link" | "github_verified_email",
  locale: Locale,
) {
  const userId = user._id.toString();
  logSecurityEvent({ event: "github_linked", method, userId });
  try {
    await sendGithubLinkedEmail(user.email, new Date(), `${appUrl()}/forgot-password`, locale);
  } catch {
    // Without the error itself: Resend's messages can quote an address.
    console.error("Failed to send the GitHub linked email", userId);
  }
}

// Completes a link the sign-in below left pending, once the caller has
// proved the account is theirs. One query checks and changes, so a link that
// expired, was replaced or was already used in the meantime is not applied.
// False also covers a GitHub identity another account took while this link
// was pending.
export async function completePendingGithubLink(
  user: LinkedUser & { pendingGithubId?: string | null; pendingGithubImage?: string | null },
  method: "password" | "magic_link",
  locale: Locale,
): Promise<boolean> {
  if (!user.pendingGithubId) {
    return false;
  }

  // Its callers have connected already; this costs nothing then, and keeps
  // an exported query safe on its own (spec 0009, AC-10).
  await connectToDatabase();
  try {
    const linked = await UserModel.findOneAndUpdate(
      {
        _id: user._id,
        emailVerifiedAt: mongoose.trusted({ $ne: null }),
        pendingGithubId: user.pendingGithubId,
        pendingGithubLinkExpiresAt: mongoose.trusted({ $gt: new Date() }),
      },
      {
        $set: {
          githubId: user.pendingGithubId,
          ...(user.pendingGithubImage ? { image: user.pendingGithubImage } : {}),
          pendingGithubId: null,
          pendingGithubImage: null,
          pendingGithubLinkExpiresAt: null,
        },
      },
    );
    if (!linked) {
      return false;
    }
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return false;
    }
    throw error;
  }

  await recordGithubLinked(user, method, locale);
  return true;
}

type GithubIdentity = {
  githubId: string;
  // Verified by GitHub, or null (see fetchGithubProfile).
  email: string | null;
  name: string | null;
  image: string | null;
  emailLookupFailed: boolean;
};

// An account whose address was never verified could have been opened by
// anyone, while GitHub just proved whose address it is. So the account goes
// to the GitHub user, and everything a stranger could still hold is dropped:
// the password, every outstanding token and every session. The filter makes
// it one step: an account verified in the meantime is left alone.
async function takeOverUnverifiedAccount(
  userId: unknown,
  { githubId, image }: GithubIdentity,
  locale: Locale,
) {
  const now = new Date();
  const user = await UserModel.findOneAndUpdate(
    { _id: userId, emailVerifiedAt: null },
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
        githubId,
        image,
        sessionsValidFrom: now,
        emailVerifiedAt: now,
      },
    },
  );
  if (!user) {
    return false;
  }

  logSecurityEvent({ event: "email_verified", method: "github", userId: user._id.toString() });
  await recordGithubLinked(user, "github_verified_email", locale);
  return true;
}

async function signInWithIdentity(
  identity: GithubIdentity,
  locale: Locale,
): Promise<true | string> {
  const { githubId, email, name, image, emailLookupFailed } = identity;

  // The GitHub id first, and alone: whatever email GitHub reports today, a
  // linked account is the one this identity belongs to.
  const linked = await UserModel.findOne({ githubId });
  if (linked) {
    linked.image = image ?? linked.image;
    await linked.save();
    return true;
  }

  if (!email) {
    const reason = emailLookupFailed ? "github_unavailable" : "github_email_unverified";
    logSecurityEvent({ event: "sign_in_failed", provider: "github", reason });
    return `/login?error=${reason}`;
  }

  const existing = await UserModel.findOne({ email });
  if (!existing) {
    await UserModel.create({
      email,
      name: name ?? email,
      emailVerifiedAt: new Date(),
      githubId,
      image,
    });
    return true;
  }

  if (
    !existing.emailVerifiedAt &&
    (await takeOverUnverifiedAccount(existing._id, identity, locale))
  ) {
    return true;
  }

  // A verified account is never linked silently. Stash the identity and send
  // them to prove the account is theirs first (/link-account).
  //
  // Unless it has this identity by now: of two sign-ins at once, the other may
  // have created or taken over the account since it was looked up above.
  const { matchedCount } = await UserModel.updateOne(
    { _id: existing._id, githubId: mongoose.trusted({ $ne: githubId }) },
    {
      $set: {
        pendingGithubId: githubId,
        pendingGithubImage: image,
        pendingGithubLinkExpiresAt: new Date(Date.now() + GITHUB_LINK_TTL_MS),
      },
    },
  );
  if (matchedCount === 0) {
    return true;
  }
  return `/link-account?email=${encodeURIComponent(email)}`;
}

// Decides a GitHub sign-in for auth.ts's signIn callback: true to allow it,
// or a path to send the visitor to instead.
// The locale picks the language of the "GitHub was linked" email.
export async function resolveGithubSignIn(
  identity: GithubIdentity,
  locale: Locale,
): Promise<true | string> {
  await connectToDatabase();
  try {
    return await signInWithIdentity(identity, locale);
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
    // Two first sign-ins at once: the other one created the account, so
    // this time there is one to find.
    return signInWithIdentity(identity, locale);
  }
}
