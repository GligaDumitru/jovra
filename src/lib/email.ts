import { Resend } from "resend";
import "server-only";

import { env } from "@/lib/env";

const resend = new Resend(env.RESEND_API_KEY);

export async function sendVerificationEmail(to: string, verifyUrl: string) {
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: "Verify your Jovra account",
    html: `<p>Confirm your email to activate your Jovra account.</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
  });

  // The Resend SDK resolves with an `error` field on API failures rather than
  // throwing — check it explicitly, or a bounced send silently reports success.
  if (error) {
    throw new Error(`Failed to send verification email: ${error.message}`);
  }
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: "Reset your Jovra password",
    html: `<p>Reset your password. This link expires in 1 hour.</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you didn't request this, you can ignore this email.</p>`,
  });

  if (error) {
    throw new Error(`Failed to send password reset email: ${error.message}`);
  }
}

export async function sendLoginLinkEmail(to: string, loginUrl: string) {
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: "Sign in to Jovra",
    html: `<p>Click the link below to sign in to Jovra.</p><p><a href="${loginUrl}">${loginUrl}</a></p><p>This link expires in 10 minutes. If you didn't request this, you can ignore this email.</p>`,
  });

  if (error) {
    throw new Error(`Failed to send login link email: ${error.message}`);
  }
}
