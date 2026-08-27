import "server-only";

import { connectToDatabase } from "@/lib/db";
import { sendPasswordResetEmail, sendVerificationEmail } from "@/lib/email";
import { env } from "@/lib/env";
import type {
  RegisterInput,
  ResetPasswordInput,
  UpdateUserInput,
} from "@/lib/validations/auth";
import { UserModel } from "@/models/User";

import { hashPassword } from "./password";
import { generateToken, hashToken } from "./tokens";

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export async function registerUser(input: RegisterInput) {
  await connectToDatabase();

  const existing = await UserModel.findOne({ email: input.email }).lean();
  if (existing) {
    return { error: "An account with this email already exists." as const };
  }

  const passwordHash = await hashPassword(input.password);
  const { raw, hash } = generateToken();

  await UserModel.create({
    email: input.email,
    name: input.name,
    passwordHash,
    emailVerificationTokenHash: hash,
    emailVerificationTokenExpiresAt: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
  });

  const verifyUrl = `${env.APP_URL}/api/auth/verify-email?token=${raw}`;
  await sendVerificationEmail(input.email, verifyUrl);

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
  await sendPasswordResetEmail(email, resetUrl);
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
  return UserModel.findByIdAndUpdate(
    userId,
    { $set: { name: input.name } },
    { new: true },
  ).select(PROFILE_FIELDS);
}
