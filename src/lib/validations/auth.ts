import { z } from "zod";

// Shared between the signup form (client) and its Route Handler (server) —
// one schema, one source of truth. Full auth flow lands in Epic 2.
export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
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
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// Disney-style passwordless sign-in — one schema per wizard step
// (login-wizard.tsx), same shared client+server pattern as every other form
// here.
export const requestLoginCodeSchema = z.object({
  email: z.email("Enter a valid email"),
});

export type RequestLoginCodeInput = z.infer<typeof requestLoginCodeSchema>;

export const verifyLoginCodeSchema = z.object({
  email: z.email("Enter a valid email"),
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export type VerifyLoginCodeInput = z.infer<typeof verifyLoginCodeSchema>;

// GitHub OAuth vs. an existing email+password account with the same email —
// src/auth.ts's signIn callback never links them silently; this is the form
// on /link-account that proves ownership of the existing account first.
export const linkGithubAccountSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export type LinkGithubAccountInput = z.infer<typeof linkGithubAccountSchema>;

// .strict() rejects unknown keys — the field allowlist for PATCH /api/users/me
// lives in the schema shape itself, not just in what the handler happens to read.
export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required"),
  })
  .strict();

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
