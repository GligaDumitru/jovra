import { getTranslations } from "next-intl/server";
import { Resend } from "resend";
import "server-only";

import type { Locale } from "@/i18n/locales";
import { env } from "@/lib/env";

const resend = new Resend(env.RESEND_API_KEY);

type Message = { to: string; subject: string; html: string; text: string };

// Every send goes through here so the e2e transport is one branch rather
// than three. Under EMAIL_TRANSPORT=noop nothing reaches Resend: the e2e
// suite exercises these endpoints heavily on purpose (rate-limit.spec.ts
// alone submits the forgot password form 20 times to prove the limiter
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

// One paragraph of text, or a paragraph holding one link that shows its URL.
type Block = string | { link: string };

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

// The markup lives here, the words in the `Email` catalog namespace (spec
// 0013, AC-10). Every value is escaped, translated text included.
function compose(to: string, subject: string, blocks: Block[]): Message {
  const html = blocks
    .map((block) => {
      if (typeof block === "string") {
        return `<p>${escapeHtml(block)}</p>`;
      }
      const url = escapeHtml(block.link);
      return `<p><a href="${url}">${url}</a></p>`;
    })
    .join("");
  const text = blocks.map((block) => (typeof block === "string" ? block : block.link)).join("\n\n");
  return { to, subject, html, text };
}

// The caller passes the locale: the password reset sends from `after()`,
// where there is no request cookie to read.
function emailText(locale: Locale) {
  return getTranslations({ locale, namespace: "Email" });
}

// "12 décembre 2026 à 14:05 UTC". Always UTC: the server does not know the
// reader's timezone, so the email has to name the one it used.
function formatUtc(at: Date, locale: Locale): string {
  const formatted = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(at);
  return `${formatted} UTC`;
}

export async function sendVerificationEmail(to: string, verifyUrl: string, locale: Locale) {
  const t = await emailText(locale);
  await deliver(
    compose(to, t("verifySubject"), [t("verifyBody"), { link: verifyUrl }]),
    "Failed to send verification email",
  );
}

export async function sendPasswordResetEmail(to: string, resetUrl: string, locale: Locale) {
  const t = await emailText(locale);
  await deliver(
    compose(to, t("resetSubject"), [t("resetBody"), { link: resetUrl }, t("ignoreNote")]),
    "Failed to send password reset email",
  );
}

export async function sendLoginLinkEmail(to: string, loginUrl: string, locale: Locale) {
  const t = await emailText(locale);
  await deliver(
    compose(to, t("loginSubject"), [
      t("loginBody"),
      { link: loginUrl },
      `${t("loginExpiry")} ${t("ignoreNote")}`,
    ]),
    "Failed to send login link email",
  );
}

export async function sendGithubLinkedEmail(
  to: string,
  at: Date,
  recoveryUrl: string,
  locale: Locale,
) {
  const t = await emailText(locale);
  await deliver(
    compose(to, t("githubLinkedSubject"), [
      t("githubLinkedBody", { date: formatUtc(at, locale) }),
      t("notYouNote"),
      { link: recoveryUrl },
    ]),
    "Failed to send GitHub linked email",
  );
}

export async function sendPasswordChangedEmail(
  to: string,
  at: Date,
  recoveryUrl: string,
  locale: Locale,
) {
  const t = await emailText(locale);
  await deliver(
    compose(to, t("passwordChangedSubject"), [
      t("passwordChangedBody", { date: formatUtc(at, locale) }),
      t("notYouNote"),
      { link: recoveryUrl },
    ]),
    "Failed to send password changed email",
  );
}
