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

  // covers: spec 0006 AC-8
  it("logs an export refusal with its reason, format and caller kind", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    logSecurityEvent({
      event: "export_refused",
      reason: "rate_limited",
      format: "pdf",
      anon: true,
    });
    logSecurityEvent({ event: "export_refused", reason: "cross_site", format: "docx" });

    expect(JSON.parse(String(info.mock.calls[0][0]))).toEqual({
      type: "security",
      event: "export_refused",
      reason: "rate_limited",
      format: "pdf",
      anon: true,
    });
    expect(JSON.parse(String(info.mock.calls[1][0]))).not.toHaveProperty("anon");
  });

  // covers: spec 0006 AC-8, AC-15
  it("logs a busy instance refusal with format and anon only", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    logSecurityEvent({ event: "export_refused", reason: "busy", format: "pdf", anon: false });

    expect(JSON.parse(String(info.mock.calls[0][0]))).toEqual({
      type: "security",
      event: "export_refused",
      reason: "busy",
      format: "pdf",
      anon: false,
    });
  });

  // covers: spec 0006 AC-8
  it("logs an export failure with the error name only", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    logSecurityEvent({ event: "export_failed", reason: "timeout", format: "cover_letter_pdf" });
    logSecurityEvent({
      event: "export_failed",
      reason: "error",
      format: "docx",
      error: "TypeError",
    });

    expect(JSON.parse(String(info.mock.calls[0][0]))).toEqual({
      type: "security",
      event: "export_failed",
      reason: "timeout",
      format: "cover_letter_pdf",
    });
    expect(JSON.parse(String(info.mock.calls[1][0]))).toMatchObject({ error: "TypeError" });
  });

  // covers: spec 0006 AC-8
  it("logs a blocked render request by origin only", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    logSecurityEvent({ event: "export_request_blocked", origin: "https://evil.example" });

    expect(JSON.parse(String(info.mock.calls[0][0]))).toEqual({
      type: "security",
      event: "export_request_blocked",
      origin: "https://evil.example",
    });
  });
});
