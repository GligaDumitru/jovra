import { describe, expect, it } from "vitest";

import {
  forgotPasswordSchema,
  linkGithubAccountSchema,
  loginSchema,
  registerSchema,
  requestLoginLinkSchema,
  resetPasswordSchema,
  updateUserSchema,
} from "@/lib/validations/auth";

describe("registerSchema", () => {
  it("accepts a valid registration payload", () => {
    const result = registerSchema.safeParse({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "correct-horse-battery",
    });

    expect(result.success).toBe(true);
  });

  it("rejects a password under 8 characters", () => {
    const result = registerSchema.safeParse({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "short",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an invalid email", () => {
    const result = registerSchema.safeParse({
      name: "Ada Lovelace",
      email: "not-an-email",
      password: "correct-horse-battery",
    });

    expect(result.success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("accepts a valid login payload", () => {
    const result = loginSchema.safeParse({
      email: "ada@example.com",
      password: "anything",
    });

    expect(result.success).toBe(true);
  });

  it("rejects an empty password", () => {
    const result = loginSchema.safeParse({ email: "ada@example.com", password: "" });
    expect(result.success).toBe(false);
  });
});

describe("forgotPasswordSchema", () => {
  it("rejects an invalid email", () => {
    const result = forgotPasswordSchema.safeParse({ email: "not-an-email" });
    expect(result.success).toBe(false);
  });
});

describe("resetPasswordSchema", () => {
  it("rejects a password under 8 characters", () => {
    const result = resetPasswordSchema.safeParse({ token: "abc", password: "short" });
    expect(result.success).toBe(false);
  });

  it("requires a token", () => {
    const result = resetPasswordSchema.safeParse({ token: "", password: "long-enough-pw" });
    expect(result.success).toBe(false);
  });
});

// bcrypt ignores everything past 72 bytes, so a longer password would be
// cut without a word.
describe("the 72 byte limit on a new password", () => {
  const choose = {
    register: (password: string) =>
      registerSchema.safeParse({ name: "Ada", email: "ada@example.com", password }),
    reset: (password: string) => resetPasswordSchema.safeParse({ token: "abc", password }),
  };

  it.each(["register", "reset"] as const)("%s accepts 72 bytes and refuses 73", (form) => {
    expect(choose[form]("a".repeat(72)).success).toBe(true);
    const refused = choose[form]("a".repeat(73));
    expect(refused.error?.issues[0].message).toMatch(/too long/);
  });

  it.each(["register", "reset"] as const)("%s counts bytes, not characters", (form) => {
    // 37 characters, 74 bytes.
    expect(choose[form]("é".repeat(37)).success).toBe(false);
    expect(choose[form]("é".repeat(36)).success).toBe(true);
  });

  it("does not apply to signing in", () => {
    const password = "a".repeat(100);
    expect(loginSchema.safeParse({ email: "ada@example.com", password }).success).toBe(true);
    expect(linkGithubAccountSchema.safeParse({ email: "ada@example.com", password }).success).toBe(
      true,
    );
  });
});

describe("requestLoginLinkSchema", () => {
  it("accepts a valid email", () => {
    expect(requestLoginLinkSchema.safeParse({ email: "ada@example.com" }).success).toBe(true);
  });

  it("rejects an invalid email", () => {
    expect(requestLoginLinkSchema.safeParse({ email: "nope" }).success).toBe(false);
  });
});

describe("linkGithubAccountSchema", () => {
  it("accepts a valid payload", () => {
    expect(
      linkGithubAccountSchema.safeParse({ email: "ada@example.com", password: "x" }).success,
    ).toBe(true);
  });

  it("rejects an empty password", () => {
    expect(
      linkGithubAccountSchema.safeParse({ email: "ada@example.com", password: "" }).success,
    ).toBe(false);
  });
});

describe("updateUserSchema", () => {
  it("accepts a name-only payload", () => {
    const result = updateUserSchema.safeParse({ name: "Ada" });
    expect(result.success).toBe(true);
  });

  it("rejects fields outside the allowlist", () => {
    const result = updateUserSchema.safeParse({ name: "Ada", passwordHash: "hijacked" });
    expect(result.success).toBe(false);
  });
});
