import { z } from "zod";

// bcrypt reads only the first 72 bytes and ignores the rest without saying
// so. Counted in bytes, not characters: an accented letter takes two or more.
// Only where a password is chosen; signing in accepts what it always did.
const MAX_PASSWORD_BYTES = 72;

const newPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .refine(
    (value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES,
    "Password is too long. Use at most 72 characters, fewer with accents or emoji",
  );

// Shared between the signup form (client) and its Route Handler (server) —
// one schema, one source of truth. Full auth flow lands in Epic 2.
export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.email("Enter a valid email"),
  password: newPassword,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.email("Enter a valid email"),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  password: newPassword,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().min(1, "Verification token is required"),
});

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

// Passwordless magic-link sign-in (login-wizard.tsx) — same shared
// client+server pattern as every other form here.
export const requestLoginLinkSchema = z.object({
  email: z.email("Enter a valid email"),
});

export type RequestLoginLinkInput = z.infer<typeof requestLoginLinkSchema>;

// Onboarding wizard's Contact Info step / the homepage Upload-my-CV modal —
// both collect a bare email with no password, so name is required too
// (there's no existing account to source it from).
export const claimEmailSchema = z.object({
  email: z.email("Enter a valid email"),
  name: z.string().trim().min(1, "Name is required"),
});

export type ClaimEmailInput = z.infer<typeof claimEmailSchema>;

// GitHub OAuth vs. an existing email+password account with the same email —
// src/auth.ts's signIn callback never links them silently; this is the form
// on /link-account that proves ownership of the existing account first.
export const linkGithubAccountSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export type LinkGithubAccountInput = z.infer<typeof linkGithubAccountSchema>;

// .strict() rejects unknown keys, so the field allowlist for updateNameAction
// (src/app/actions/auth.ts) lives in the schema shape itself, not just in
// what the action happens to read.
export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
  })
  .strict();

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// Where a sign in lands afterwards. Only a path on this site: it must start
// with exactly one "/" ("//evil.example" and "/\evil.example" are both read
// by browsers as another host). No whitespace or control character anywhere
// either: browsers drop a tab or newline from a URL, so "/\t/evil.example"
// would become "//evil.example". A real path encodes those (%20). Anything
// else falls back to the home page rather than failing, since a bad value
// should cost the destination, never the sign in.
export const redirectPathSchema = z
  .string()
  .max(2048)
  .regex(/^\/(?![/\\])[^\s\p{Cc}]*$/u)
  .catch("/");

// The code in an emailed sign in link. Bounded so a caller cannot hand the
// token lookup an arbitrarily large value.
export const loginLinkTokenSchema = z.string().min(1).max(256);
