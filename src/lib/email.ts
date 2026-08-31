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

export async function sendLoginCodeEmail(to: string, code: string) {
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: `${code} is your Jovra sign-in code`,
    html: `<p>Your Jovra sign-in code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:0.2em;">${code}</p><p>This code expires in 10 minutes. If you didn't request this, you can ignore this email.</p>`,
  });

  if (error) {
    throw new Error(`Failed to send login code email: ${error.message}`);
  }
}
