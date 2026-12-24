import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@/i18n/locales";
import { enTranslations } from "@/lib/test/translations";

import en from "../../messages/en.json";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function (this: { emails: { send: typeof send } }) {
    this.emails = { send };
  }),
}));
vi.mock("@/lib/env", () => ({
  env: { RESEND_API_KEY: "key", EMAIL_FROM: "noreply@jovra.test", EMAIL_TRANSPORT: "resend" },
}));
vi.mock("next-intl/server", () => ({ getTranslations: vi.fn(enTranslations) }));

import {
  sendGithubLinkedEmail,
  sendLoginLinkEmail,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "@/lib/email";

type Sent = { to: string; subject: string; html: string; text: string };

// Every email, sent in one locale. The date is fixed so its formatting can
// be checked.
const AT = new Date("2026-12-12T16:05:00+02:00");
const URL = "https://jovra.test/link?token=x";
const SENDERS: [string, (locale: Locale) => Promise<void>][] = [
  ["verification", (l) => sendVerificationEmail("a@b.com", URL, l)],
  ["password reset", (l) => sendPasswordResetEmail("a@b.com", URL, l)],
  ["login link", (l) => sendLoginLinkEmail("a@b.com", URL, l)],
  ["GitHub linked", (l) => sendGithubLinkedEmail("a@b.com", AT, URL, l)],
  ["password changed", (l) => sendPasswordChangedEmail("a@b.com", AT, URL, l)],
];

async function sentIn(locale: Locale, sendOne: (locale: Locale) => Promise<void>) {
  send.mockResolvedValue({ error: null });
  await sendOne(locale);
  return send.mock.calls[0][0] as Sent;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe.each(SENDERS)("the %s email", (_name, sendOne) => {
  it("sends from EMAIL_FROM with the link in the HTML and the text", async () => {
    const message = await sentIn("en", sendOne);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "a@b.com", from: "noreply@jovra.test" }),
    );
    expect(message.html).toContain(`<a href="${URL}">${URL}</a>`);
    expect(message.text).toContain(URL);
    expect(message.subject).toMatch(/Jovra/);
  });

  // Spec 0013, AC-10: no English catalog value in a French email.
  it("has no English text in French", async () => {
    const message = await sentIn("fr", sendOne);
    const sent = `${message.subject}\n${message.html}\n${message.text}`;
    for (const value of Object.values(en.Email)) {
      // A `{date}` sentence is checked by its words before the placeholder.
      const words = value.split("{")[0].trim();
      expect(sent).not.toContain(words);
    }
  });

  it("throws when Resend reports an error", async () => {
    send.mockResolvedValue({ error: { message: "bounced" } });
    await expect(sendOne("en")).rejects.toThrow(/bounced/);
  });
});

describe("the security emails", () => {
  it("say when, in UTC, in the reader's locale", async () => {
    const english = await sentIn("en", (l) => sendGithubLinkedEmail("a@b.com", AT, URL, l));
    expect(english.subject).toBe("GitHub was linked to your Jovra account");
    expect(english.html).toContain("December 12, 2026 at 2:05 PM UTC");

    vi.clearAllMocks();
    const french = await sentIn("fr", (l) => sendPasswordChangedEmail("a@b.com", AT, URL, l));
    expect(french.subject).toBe("Le mot de passe de votre compte Jovra a été modifié");
    expect(french.html).toContain("12 décembre 2026 à 14:05 UTC");
  });
});

describe("HTML escaping", () => {
  it("escapes the link and the translated text", async () => {
    const link = 'https://jovra.test/x?a=1&b="2"<script>';
    const message = await sentIn("fr", (l) => sendVerificationEmail("a@b.com", link, l));
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("a=1&amp;b=&quot;2&quot;&lt;script&gt;");
    // The plain text part is not HTML, so it carries the link as is.
    expect(message.text).toContain(link);
  });

  it("escapes an apostrophe in a catalog value", async () => {
    const message = await sentIn("fr", (l) => sendPasswordResetEmail("a@b.com", URL, l));
    expect(message.html).toContain("n&#39;êtes");
  });
});

// The e2e suite runs with EMAIL_TRANSPORT=noop so its deliberate flood of
// forgot-password requests (rate-limit.spec.ts sends 20 in a row) never
// reaches the real Resend account.
describe("EMAIL_TRANSPORT=noop", () => {
  it("delivers nothing to Resend", async () => {
    vi.resetModules();
    vi.doMock("@/lib/env", () => ({
      env: { RESEND_API_KEY: "key", EMAIL_FROM: "noreply@jovra.test", EMAIL_TRANSPORT: "noop" },
    }));
    const email = await import("@/lib/email");

    await email.sendVerificationEmail("a@b.com", "url", "en");
    await email.sendPasswordResetEmail("a@b.com", "url", "en");
    await email.sendLoginLinkEmail("a@b.com", "url", "en");

    expect(send).not.toHaveBeenCalled();
    vi.doUnmock("@/lib/env");
  });
});
