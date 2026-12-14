import { beforeEach, describe, expect, it, vi } from "vitest";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function (this: { emails: { send: typeof send } }) {
    this.emails = { send };
  }),
}));
vi.mock("@/lib/env", () => ({
  env: { RESEND_API_KEY: "key", EMAIL_FROM: "noreply@jovra.test", EMAIL_TRANSPORT: "resend" },
}));

import {
  sendGithubLinkedEmail,
  sendLoginLinkEmail,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "@/lib/email";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("sendVerificationEmail", () => {
  it("sends with the verify URL in the body", async () => {
    send.mockResolvedValue({ error: null });
    await sendVerificationEmail("a@b.com", "https://jovra.test/verify?token=x");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "a@b.com",
        from: "noreply@jovra.test",
        html: expect.stringContaining("https://jovra.test/verify?token=x"),
      }),
    );
  });

  it("throws when Resend reports an error", async () => {
    send.mockResolvedValue({ error: { message: "bounced" } });
    await expect(sendVerificationEmail("a@b.com", "url")).rejects.toThrow(/bounced/);
  });
});

describe("sendPasswordResetEmail", () => {
  it("sends with the reset URL in the body", async () => {
    send.mockResolvedValue({ error: null });
    await sendPasswordResetEmail("a@b.com", "https://jovra.test/reset?token=x");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining("https://jovra.test/reset?token=x"),
      }),
    );
  });

  it("throws when Resend reports an error", async () => {
    send.mockResolvedValue({ error: { message: "bounced" } });
    await expect(sendPasswordResetEmail("a@b.com", "url")).rejects.toThrow(/bounced/);
  });
});

describe("sendLoginLinkEmail", () => {
  it("sends with the login URL in the body", async () => {
    send.mockResolvedValue({ error: null });
    await sendLoginLinkEmail("a@b.com", "https://jovra.test/api/auth/login-link?token=x");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining("https://jovra.test/api/auth/login-link?token=x"),
      }),
    );
  });

  it("throws when Resend reports an error", async () => {
    send.mockResolvedValue({ error: { message: "bounced" } });
    await expect(sendLoginLinkEmail("a@b.com", "url")).rejects.toThrow(/bounced/);
  });
});

describe("sendGithubLinkedEmail", () => {
  it("says what happened, when in UTC, and how to recover", async () => {
    send.mockResolvedValue({ error: null });
    await sendGithubLinkedEmail(
      "a@b.com",
      new Date("2026-12-12T16:05:00+02:00"),
      "https://jovra.test/forgot-password",
    );
    const message = send.mock.calls[0][0];
    expect(message.to).toBe("a@b.com");
    expect(message.subject).toBe("GitHub was linked to your Jovra account");
    expect(message.html).toContain("12 December 2026, 14:05 UTC");
    expect(message.html).toContain('href="https://jovra.test/forgot-password"');
  });
});

describe("sendPasswordChangedEmail", () => {
  it("says what happened, when in UTC, and how to recover", async () => {
    send.mockResolvedValue({ error: null });
    await sendPasswordChangedEmail(
      "a@b.com",
      new Date("2026-12-13T01:05:00+02:00"),
      "https://jovra.test/forgot-password",
    );
    const message = send.mock.calls[0][0];
    expect(message.to).toBe("a@b.com");
    expect(message.subject).toBe("Your Jovra password was changed");
    expect(message.html).toContain("12 December 2026, 23:05 UTC");
    expect(message.html).toContain('href="https://jovra.test/forgot-password"');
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

    await email.sendVerificationEmail("a@b.com", "url");
    await email.sendPasswordResetEmail("a@b.com", "url");
    await email.sendLoginLinkEmail("a@b.com", "url");

    expect(send).not.toHaveBeenCalled();
    vi.doUnmock("@/lib/env");
  });
});
