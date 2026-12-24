import mongoose from "mongoose";
import "server-only";

import type { Locale } from "@/i18n/locales";
import { appUrl } from "@/lib/app-url";
import { connectToDatabase } from "@/lib/db";
import {
  sendLoginLinkEmail,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "@/lib/email";
import { consumeAccountAttempt, refundAccountAttempt } from "@/lib/rate-limit";
import type {
  LinkGithubAccountInput,
  RegisterInput,
  ResetPasswordInput,
  UpdateUserInput,
} from "@/lib/validations/auth";
import { UserModel } from "@/models/User";

import { completePendingGithubLink } from "./github";
import { hashPassword, verifyPassword } from "./password";
import { logSecurityEvent } from "./security-log";
import { generateToken, hashToken } from "./tokens";

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const LOGIN_LINK_TTL_MS = 10 * 60 * 1000;
const LOGIN_LINK_RESEND_COOLDOWN_MS = 60 * 1000;
// Deliberately much shorter than the emailed-link TTLs: this token never
// leaves the server, it only has to survive the same request that minted it.
const ONBOARDING_CLAIM_TTL_MS = 2 * 60 * 1000;

export async function registerUser(input: RegisterInput, locale: Locale) {
  await connectToDatabase();

  const existing = await UserModel.findOne({ email: input.email }).lean();
  if (existing) {
    return {
      error: "An account with this email already exists." as const,
      code: "email_taken" as const,
    };
  }

  const passwordHash = await hashPassword(input.password);
  const { raw, hash } = generateToken();

  const user = await UserModel.create({
    email: input.email,
    name: input.name,
    passwordHash,
    emailVerificationTokenHash: hash,
    emailVerificationTokenExpiresAt: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
  });

  // A page with a button, so opening the link changes nothing by itself: see
  // components/auth/verify-email-form.tsx.
  const verifyUrl = `${appUrl()}/verify-email?token=${raw}`;
  try {
    await sendVerificationEmail(input.email, verifyUrl, locale);
  } catch (error) {
    // Roll back — an unverifiable account with no way to resend the email
    // is a dead end, so let the user retry registration cleanly instead.
    await UserModel.deleteOne({ _id: user._id });
    console.error("Failed to send verification email during registration", errorName(error));
    return {
      error: "We couldn't send the verification email. Please try again in a moment." as const,
      code: "email_delivery_failed" as const,
    };
  }

  return { success: true as const };
}

// Never the error object: a delivery error can quote an email address, and
// the logs must not hold one (spec 0011, AC-6).
function errorName(error: unknown) {
  return error instanceof Error ? error.name : "unknown";
}

type TokenField =
  "emailVerificationToken" | "passwordResetToken" | "onboardingClaimToken" | "loginLinkToken";

// Every token is claimed by the same query that matches it, so of two
// requests arriving at once with one token, only one gets the account. The
// cost is that a failure right after the claim means asking for a new link.
// Matches `<field>Hash` while `<field>ExpiresAt` is still ahead, clears both
// and applies `extraSet` in that one write, and returns the account as it
// was before the claim (the default `new: false`), or null. Call it after
// connectToDatabase(). Spec 0011, AC-5.
function claimTokenField(
  field: TokenField,
  rawToken: string,
  extraSet: Record<string, unknown> = {},
) {
  return UserModel.findOneAndUpdate(
    {
      [`${field}Hash`]: hashToken(rawToken),
      [`${field}ExpiresAt`]: mongoose.trusted({ $gt: new Date() }),
    },
    { $set: { ...extraSet, [`${field}Hash`]: null, [`${field}ExpiresAt`]: null } },
  );
}

export async function verifyEmailToken(token: string) {
  await connectToDatabase();

  const user = await claimTokenField("emailVerificationToken", token, {
    emailVerifiedAt: new Date(),
  });

  if (!user) {
    return { success: false as const };
  }

  logSecurityEvent({
    event: "email_verified",
    method: "verification_link",
    userId: user._id.toString(),
  });

  return { success: true as const };
}

export async function requestPasswordReset(email: string, locale: Locale) {
  await connectToDatabase();

  const user = await UserModel.findOne({ email });
  // Always resolve without signaling whether the account exists.
  if (!user) {
    return;
  }

  const { raw, hash } = generateToken();
  user.passwordResetTokenHash = hash;
  user.passwordResetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await user.save();

  const resetUrl = `${appUrl()}/reset-password?token=${raw}`;
  try {
    await sendPasswordResetEmail(email, resetUrl, locale);
  } catch (error) {
    // Never let a delivery failure leak account existence via a thrown
    // error — log it and resolve the same way as the "no such user" path.
    console.error("Failed to send password reset email", errorName(error));
  }
}

// A reset is what someone does after noticing their account is compromised,
// so it shuts everyone else out completely: every session, every other
// outstanding link, and a GitHub identity an intruder may have attached.
export async function resetPassword(input: ResetPasswordInput, locale: Locale) {
  await connectToDatabase();

  // The account as it was before the claim.
  const user = await claimTokenField("passwordResetToken", input.token);

  if (!user) {
    return {
      error: "Invalid or expired reset link." as const,
      code: "invalid_reset_link" as const,
    };
  }

  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  await UserModel.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash,
        // Sessions are stateless JWTs, so this timestamp is the only
        // revocation mechanism there is (auth.ts's jwt callback enforces
        // it). It signs the resetting user out of their own other sessions
        // too, which is the point.
        sessionsValidFrom: now,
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
        // GitHub is the only source of a picture.
        ...(user.githubId ? { image: null } : {}),
        // The reset link reached this inbox, the same proof the verification
        // token carries. Without this, an account someone else registered
        // under this address is a dead end for its real owner: they set a
        // password here and are still refused at sign-in.
        ...(user.emailVerifiedAt ? {} : { emailVerifiedAt: now }),
      },
      // Removed, never set to null: the unique index on githubId skips only
      // records without the field, so a second null would collide.
      $unset: { githubId: 1 },
    },
  );

  const userId = user._id.toString();
  logSecurityEvent({ event: "password_reset", userId });
  if (!user.emailVerifiedAt) {
    logSecurityEvent({ event: "email_verified", method: "password_reset", userId });
  }

  try {
    await sendPasswordChangedEmail(user.email, now, `${appUrl()}/forgot-password`, locale);
  } catch {
    // Without the error itself: Resend's messages can quote an address.
    console.error("Failed to send the password changed email", userId);
  }

  return { success: true as const };
}

const PROFILE_FIELDS = "email name image emailVerifiedAt createdAt" as const;

export async function getProfile(userId: string) {
  await connectToDatabase();
  return UserModel.findById(userId).select(PROFILE_FIELDS).lean();
}

export async function updateProfile(userId: string, input: UpdateUserInput) {
  await connectToDatabase();
  return UserModel.findByIdAndUpdate(userId, { $set: { name: input.name } }, { new: true }).select(
    PROFILE_FIELDS,
  );
}

// Passwordless magic-link sign-in (login-wizard.tsx). Completing the link
// for an email with no account yet creates one — deliberate passwordless
// signup, not just passwordless login — so this never signals whether the
// email was already registered.
export async function requestLoginLink(email: string, locale: Locale) {
  await connectToDatabase();

  let user = await UserModel.findOne({ email });
  if (!user) {
    user = await UserModel.create({ email, name: email.split("@")[0] });
  }

  if (
    user.loginLinkLastSentAt &&
    Date.now() - user.loginLinkLastSentAt.getTime() < LOGIN_LINK_RESEND_COOLDOWN_MS
  ) {
    // Cooldown — no-op rather than resend or error, so the client sees the
    // same generic "check your email" outcome either way. Reported back so
    // the caller's rate limit only charges for mail that was really sent.
    return { sent: false as const };
  }

  const { raw, hash } = generateToken();
  user.loginLinkTokenHash = hash;
  user.loginLinkTokenExpiresAt = new Date(Date.now() + LOGIN_LINK_TTL_MS);
  user.loginLinkLastSentAt = new Date();
  await user.save();

  // Points at the confirmation page, not a Route Handler that would
  // sign the visitor in on GET — see components/auth/login-link-form.tsx.
  const loginUrl = `${appUrl()}/login-link?token=${raw}`;
  try {
    await sendLoginLinkEmail(email, loginUrl, locale);
  } catch (error) {
    // Same non-throwing pattern as requestPasswordReset — never let a
    // delivery failure leak anything beyond the generic client message.
    console.error("Failed to send login link email", errorName(error));
  }

  return { sent: true as const };
}

// Shared by the onboarding wizard's Contact Info step and the homepage
// Upload-my-CV modal — both collect a bare email with no proof of
// ownership, so this only ever creates a *new* account; an email that
// already belongs to someone gets a real magic link instead of being
// silently signed into.
//
// The returned claimToken is the *only* thing that authorizes an
// onboarding-claim sign-in. It's bound to the account this call just
// created and expires in minutes, so the publicly reachable provider
// callback can't be driven with an attacker-supplied email alone.
export async function claimEmail(email: string, name: string, locale: Locale) {
  await connectToDatabase();

  const existing = await UserModel.findOne({ email });
  if (existing) {
    // Reported back so the caller can charge its email budget for a
    // message that actually went out. This branch mails a stranger's
    // address on demand, so it has to be metered like every other send.
    const { sent } = await requestLoginLink(email, locale);
    return { claimed: false as const, sent };
  }

  const { raw, hash } = generateToken();
  const user = await UserModel.create({
    email,
    name,
    onboardingClaimTokenHash: hash,
    onboardingClaimTokenExpiresAt: new Date(Date.now() + ONBOARDING_CLAIM_TTL_MS),
  });

  return { claimed: true as const, user, claimToken: raw };
}

// Single-use counterpart to claimEmail's token, called from the
// onboarding-claim provider's authorize(). The clearing update is the same
// query that matches the token, so two concurrent callbacks replaying one
// token can't both come back with a user.
export async function consumeOnboardingClaimToken(token: string) {
  await connectToDatabase();

  const user = await claimTokenField("onboardingClaimToken", token);

  if (!user) {
    return {
      error: "Invalid or expired onboarding claim." as const,
      code: "invalid_claim" as const,
    };
  }

  return { success: true as const, user };
}

export async function verifyLoginLinkToken(token: string, locale: Locale) {
  await connectToDatabase();

  const user = await claimTokenField("loginLinkToken", token);

  if (!user) {
    return { error: "Invalid or expired link." as const, code: "invalid_login_link" as const };
  }

  // The link itself just proved ownership of this inbox — the same signal
  // email-verification's own token flow proves, so this is the moment to
  // set it here too, not something a separate step still needs to gate.
  //
  // Any password on the account was set *before* that proof existed, and
  // registerUser lets anyone set one on any address: the verification mail
  // goes to the real owner, who may well ignore it, while the account —
  // and the password — persist. Promoting the account to verified without
  // dropping that password hands whoever registered it a working
  // credentials login (auth.ts gates only on passwordHash + emailVerifiedAt)
  // over everything the real owner then builds. So verification by a
  // channel other than the account's own verification token discards every
  // credential accumulated while unverified, leaving a passwordless
  // account: inbox ownership is proved, knowledge of that password is not.
  // The owner can set their own via "forgot password".
  //
  // Sessions established while the account was unverified go the same way,
  // for the same reason. `claimEmail` signs its visitor straight in to a
  // brand-new unverified account addressed to whoever they typed, so until
  // this proof arrived any of those sessions might have belonged to someone
  // other than the owner. Stamped inside this branch only: an ordinary
  // magic-link sign-in to an already-verified account must not sign the
  // owner out of their other devices. The sign-in this call is part of
  // survives, since auth.ts stamps its `authAt` after this returns.
  //
  // Filtered on still being unverified: an account verified through its own
  // link in the meantime keeps the password that link confirmed.
  if (!user.emailVerifiedAt) {
    const now = new Date();
    const { modifiedCount } = await UserModel.updateOne(
      { _id: user._id, emailVerifiedAt: null },
      {
        $set: {
          emailVerifiedAt: now,
          passwordHash: null,
          emailVerificationTokenHash: null,
          emailVerificationTokenExpiresAt: null,
          sessionsValidFrom: now,
        },
      },
    );
    if (modifiedCount > 0) {
      logSecurityEvent({
        event: "email_verified",
        method: "login_link",
        userId: user._id.toString(),
      });
    }
  }

  // A passwordless account (no passwordHash) can never complete GitHub
  // linking through linkGithubAccount below — there's no password to
  // verify. Clicking this magic link proves the same inbox ownership a
  // password would, so if a link attempt is still pending and unexpired,
  // complete it here instead of leaving it to silently time out. After the
  // update, and with its outcome ignored, even an error: the token is already
  // spent, so failing here would cost the visitor a sign-in they proved.
  try {
    await completePendingGithubLink(user, "magic_link", locale);
  } catch (error) {
    // The name only: a database error can quote the values it was given.
    console.error(
      "Failed to complete a pending GitHub link",
      error instanceof Error ? error.name : "unknown",
    );
  }

  return { success: true as const, user };
}

// An account with a GitHub link to complete. Only a verified one: a password
// set before the address was proved may belong to a stranger, so it must not
// be able to attach a GitHub identity. A GitHub sign-in takes such an account
// over instead (lib/auth/github.ts).
function pendingGithubLinkFilter(email: string) {
  return {
    email,
    emailVerifiedAt: mongoose.trusted({ $ne: null }),
    pendingGithubId: mongoose.trusted({ $ne: null }),
    pendingGithubLinkExpiresAt: mongoose.trusted({ $gt: new Date() }),
  };
}

// /link-account (the page, not this action) needs two things before
// rendering: whether there is a link to complete at all, and which proof
// method to ask for — a password account gets the existing password form,
// a passwordless one (magic-link or onboarding-claim in origin) gets a
// "confirm by email" form, since it has no password for linkGithubAccount
// below to check.
//
// Returning null for anything other than an account mid-flow is what
// keeps this from being an email-existence oracle. The page takes its
// address from an unauthenticated query parameter, and the previous
// version of this answered "does this address have a password account"
// for any address asked, with no rate limit — which is exactly the
// population credential stuffing and account pre-hijacking target. A
// pending link exists only because a GitHub sign-in (github.ts) just wrote
// one, so only an address actually being linked right now gets an answer;
// every other address, registered or not, gets the same nothing. Expiry
// is part of that: distinguishing "expired" from "no such account" would
// put the oracle straight back.
export async function getPendingGithubLink(
  email: string,
): Promise<{ hasPassword: boolean } | null> {
  await connectToDatabase();
  const user = await UserModel.findOne(pendingGithubLinkFilter(email))
    .select("passwordHash")
    .lean();

  return user ? { hasPassword: Boolean(user.passwordHash) } : null;
}

const LINK_EXPIRED = {
  error: "That linking request has expired. Try signing in with GitHub again.",
  code: "no_pending_link",
} as const;

// GitHub OAuth landed on an email that already has a password account
// not yet linked to this GitHub identity — proves the existing
// account's password before actually linking.
//
// The pending link is part of the query, so the password is not looked at
// unless there is a link to complete. This form takes any email, and
// checking the password first made it a guessing endpoint that told a right
// password from a wrong one on every account. Every other address,
// registered or not, gets the same "expired" answer. Nor does it spend the
// account's budget, or this would be a way to block someone's password
// sign-in from a form that cannot sign them in.
//
// The caller has already spent the per-address budget.
export async function linkGithubAccount(input: LinkGithubAccountInput, locale: Locale) {
  await connectToDatabase();

  const user = await UserModel.findOne(pendingGithubLinkFilter(input.email));
  if (!user) {
    return LINK_EXPIRED;
  }

  if (!(await consumeAccountAttempt(input.email)).allowed) {
    return { error: "Too many attempts." as const, code: "rate_limited" as const };
  }

  if (!user.passwordHash || !(await verifyPassword(input.password, user.passwordHash))) {
    logSecurityEvent({
      event: "sign_in_failed",
      provider: "credentials",
      reason: user.passwordHash ? "wrong_password" : "unusable_account",
      userId: user._id.toString(),
    });
    return { error: "Incorrect password." as const, code: "wrong_password" as const };
  }

  // Before the link, which can still fail: only wrong passwords count.
  await refundAccountAttempt(input.email);

  if (!(await completePendingGithubLink(user, "password", locale))) {
    return LINK_EXPIRED;
  }

  return { success: true as const };
}
