import "server-only";

import { connectToDatabase } from "@/lib/db";
import { sendLoginLinkEmail, sendPasswordResetEmail, sendVerificationEmail } from "@/lib/email";
import { env } from "@/lib/env";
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

export async function registerUser(input: RegisterInput) {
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

  const verifyUrl = `${env.APP_URL}/api/auth/verify-email?token=${raw}`;
  try {
    await sendVerificationEmail(input.email, verifyUrl);
  } catch (error) {
    // Roll back — an unverifiable account with no way to resend the email
    // is a dead end, so let the user retry registration cleanly instead.
    await UserModel.deleteOne({ _id: user._id });
    console.error("Failed to send verification email during registration", error);
    return {
      error: "We couldn't send the verification email. Please try again in a moment." as const,
      code: "email_delivery_failed" as const,
    };
  }

  return { success: true as const };
}

export async function verifyEmailToken(token: string) {
  await connectToDatabase();

  const user = await UserModel.findOne({
    emailVerificationTokenHash: hashToken(token),
    emailVerificationTokenExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    return { success: false as const };
  }

  user.emailVerifiedAt = new Date();
  user.emailVerificationTokenHash = null;
  user.emailVerificationTokenExpiresAt = null;
  await user.save();

  return { success: true as const };
}

export async function requestPasswordReset(email: string) {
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

  const resetUrl = `${env.APP_URL}/reset-password?token=${raw}`;
  try {
    await sendPasswordResetEmail(email, resetUrl);
  } catch (error) {
    // Never let a delivery failure leak account existence via a thrown
    // error — log it and resolve the same way as the "no such user" path.
    console.error("Failed to send password reset email", error);
  }
}

export async function resetPassword(input: ResetPasswordInput) {
  await connectToDatabase();

  const user = await UserModel.findOne({
    passwordResetTokenHash: hashToken(input.token),
    passwordResetTokenExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    return { error: "Invalid or expired reset link." as const };
  }

  user.passwordHash = await hashPassword(input.password);
  user.passwordResetTokenHash = null;
  user.passwordResetTokenExpiresAt = null;
  // Changing the password evicts every session that existed before it.
  // Sessions are stateless JWTs, so this timestamp is the only revocation
  // mechanism there is (auth.ts's jwt callback enforces it); a reset is
  // exactly what someone does after noticing their account is compromised,
  // and until now it left the intruder's token working for up to 30 days.
  // This signs the resetting user out of their own other sessions too,
  // which is the point — they continue from /login with the new password.
  user.sessionsValidFrom = new Date();
  // Clicking an emailed reset link proves the same inbox ownership the
  // verification token does, so treat it as verification too. Otherwise an
  // account someone else registered under this address is a dead end for
  // its real owner: they can set a password here and still be refused at
  // sign-in, with nothing in the UI explaining why. The token reached only
  // this inbox, so there is no one else this can be acting for.
  if (!user.emailVerifiedAt) {
    user.emailVerifiedAt = new Date();
    user.emailVerificationTokenHash = null;
    user.emailVerificationTokenExpiresAt = null;
  }
  await user.save();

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
export async function requestLoginLink(email: string) {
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
  const loginUrl = `${env.APP_URL}/login-link?token=${raw}`;
  try {
    await sendLoginLinkEmail(email, loginUrl);
  } catch (error) {
    // Same non-throwing pattern as requestPasswordReset — never let a
    // delivery failure leak anything beyond the generic client message.
    console.error("Failed to send login link email", error);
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
export async function claimEmail(email: string, name: string) {
  await connectToDatabase();

  const existing = await UserModel.findOne({ email });
  if (existing) {
    // Reported back so the caller can charge its email budget for a
    // message that actually went out. This branch mails a stranger's
    // address on demand, so it has to be metered like every other send.
    const { sent } = await requestLoginLink(email);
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

  const user = await UserModel.findOneAndUpdate(
    {
      onboardingClaimTokenHash: hashToken(token),
      onboardingClaimTokenExpiresAt: { $gt: new Date() },
    },
    {
      $set: { onboardingClaimTokenHash: null, onboardingClaimTokenExpiresAt: null },
    },
  );

  if (!user) {
    return { error: "Invalid or expired onboarding claim." as const };
  }

  return { success: true as const, user };
}

export async function verifyLoginLinkToken(token: string) {
  await connectToDatabase();

  const user = await UserModel.findOne({
    loginLinkTokenHash: hashToken(token),
    loginLinkTokenExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    return { error: "Invalid or expired link." as const };
  }

  user.loginLinkTokenHash = null;
  user.loginLinkTokenExpiresAt = null;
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
  if (!user.emailVerifiedAt) {
    user.emailVerifiedAt = new Date();
    user.passwordHash = null;
    user.emailVerificationTokenHash = null;
    user.emailVerificationTokenExpiresAt = null;
    user.sessionsValidFrom = new Date();
  }
  await user.save();

  // A passwordless account (no passwordHash) can never complete GitHub
  // linking through linkGithubAccount below — there's no password to
  // verify. Clicking this magic link proves the same inbox ownership a
  // password would, so if a link attempt is still pending and unexpired,
  // complete it here instead of leaving it to silently time out. After the
  // save, and with its outcome ignored, even an error: the token is already
  // spent, so failing here would cost the visitor a sign-in they proved.
  try {
    await completePendingGithubLink(user, "magic_link");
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
    emailVerifiedAt: { $ne: null },
    pendingGithubId: { $ne: null },
    pendingGithubLinkExpiresAt: { $gt: new Date() },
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
export async function linkGithubAccount(input: LinkGithubAccountInput) {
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

  if (!(await completePendingGithubLink(user, "password"))) {
    return LINK_EXPIRED;
  }

  return { success: true as const };
}
