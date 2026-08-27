import { describe, expect, it } from "vitest";

import { generateToken, hashToken } from "./tokens";

describe("tokens", () => {
  it("generates a raw token whose hash matches hashToken(raw)", () => {
    const { raw, hash } = generateToken();
    expect(hashToken(raw)).toBe(hash);
  });

  it("never persists the raw token as its own hash", () => {
    const { raw, hash } = generateToken();
    expect(hash).not.toBe(raw);
  });

  it("generates unique tokens across calls", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a.raw).not.toBe(b.raw);
  });
});
