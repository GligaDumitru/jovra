import { Resend } from "resend";
import "server-only";

import { env } from "@/lib/env";

const resend = new Resend(env.RESEND_API_KEY);

type Message = { to: string; subject: string; html: string };

// Every send goes through here so the e2e transport is one branch rather
// than three. Under EMAIL_TRANSPORT=noop nothing reaches Resend: the e2e
// suite exercises these endpoints heavily on purpose (rate-limit.spec.ts
// alone posts to /api/auth/forgot-password 20 times to prove the limiter
// trips), and those sends were spending real quota against @jovra.test
// addresses that can only bounce. env.ts refuses the noop transport
// unless APP_URL is localhost, so a deployment cannot land in this branch.
async function deliver(message: Message, failureDescription: string) {
  if (env.EMAIL_TRANSPORT === "noop") {
    console.info(`[email:noop] ${message.subject} -> ${message.to}`);
    return;
  }

  const { error } = await resend.emails.send({ from: env.EMAIL_FROM, ...message });

  // The Resend SDK resolves with an `error` field on API failures rather than
  // throwing — check it explicitly, or a bounced send silently reports success.
  if (error) {
    throw new Error(`${failureDescription}: ${error.message}`);
  }
}

export async function sendVerificationEmail(to: string, verifyUrl: string) {
  await deliver(
    {
      to,
      subject: "Verify your Jovra account",
      html: `<p>Confirm your email to activate your Jovra account.</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
    },
    "Failed to send verification email",
  );
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  await deliver(
    {
      to,
      subject: "Reset your Jovra password",
      html: `<p>Reset your password. This link expires in 1 hour.</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you didn't request this, you can ignore this email.</p>`,
    },
    "Failed to send password reset email",
  );
}

export async function sendLoginLinkEmail(to: string, loginUrl: string) {
  await deliver(
    {
      to,
      subject: "Sign in to Jovra",
      html: `<p>Click the link below to sign in to Jovra.</p><p><a href="${loginUrl}">${loginUrl}</a></p><p>This link expires in 10 minutes. If you didn't request this, you can ignore this email.</p>`,
    },
    "Failed to send login link email",
  );
}
