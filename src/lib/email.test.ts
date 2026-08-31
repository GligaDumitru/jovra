import { beforeEach, describe, expect, it, vi } from "vitest";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function (this: { emails: { send: typeof send } }) {
    this.emails = { send };
  }),
}));
vi.mock("@/lib/env", () => ({
  env: { RESEND_API_KEY: "key", EMAIL_FROM: "noreply@jovra.test" },
}));

import { sendLoginCodeEmail, sendPasswordResetEmail, sendVerificationEmail } from "@/lib/email";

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

describe("sendLoginCodeEmail", () => {
  it("sends with the code in the body", async () => {
    send.mockResolvedValue({ error: null });
    await sendLoginCodeEmail("a@b.com", "123456");
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ html: expect.stringContaining("123456") }),
    );
  });

  it("throws when Resend reports an error", async () => {
    send.mockResolvedValue({ error: { message: "bounced" } });
    await expect(sendLoginCodeEmail("a@b.com", "123456")).rejects.toThrow(/bounced/);
  });
});
