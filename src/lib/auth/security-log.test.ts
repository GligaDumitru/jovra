import { afterEach, describe, expect, it, vi } from "vitest";

import { logSecurityEvent } from "@/lib/auth/security-log";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("logSecurityEvent", () => {
  it("writes one JSON line carrying the type, the event and its fields", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    logSecurityEvent({
      event: "sign_in_failed",
      provider: "credentials",
      reason: "wrong_password",
      userId: "u1",
    });

    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0][0]);
    expect(line).not.toContain("\n");
    expect(JSON.parse(line)).toEqual({
      type: "security",
      event: "sign_in_failed",
      provider: "credentials",
      reason: "wrong_password",
      userId: "u1",
    });
  });

  it("leaves the user id out when no account matched", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    logSecurityEvent({
      event: "sign_in_failed",
      provider: "credentials",
      reason: "unusable_account",
      userId: undefined,
    });

    expect(JSON.parse(String(info.mock.calls[0][0]))).not.toHaveProperty("userId");
  });
});
