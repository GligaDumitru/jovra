"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";

import { signIn, signOut } from "@/auth";
import {
  linkGithubAccount,
  registerUser,
  requestLoginCode,
  requestPasswordReset,
  resetPassword,
} from "@/lib/auth/service";
import type {
  ForgotPasswordInput,
  LinkGithubAccountInput,
  LoginInput,
  RegisterInput,
  RequestLoginCodeInput,
  ResetPasswordInput,
  VerifyLoginCodeInput,
} from "@/lib/validations/auth";
import {
  forgotPasswordSchema,
  linkGithubAccountSchema,
  loginSchema,
  registerSchema,
  requestLoginCodeSchema,
  resetPasswordSchema,
  verifyLoginCodeSchema,
} from "@/lib/validations/auth";

export type ActionResult = { error?: string; message?: string } | undefined;

export async function loginAction(input: LoginInput): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email and password." };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        error: "Invalid email or password, or account not yet verified.",
      };
    }
    throw error;
  }
}

export async function registerAction(input: RegisterInput): Promise<ActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const result = await registerUser(parsed.data);
  if ("error" in result) {
    return { error: result.error };
  }

  redirect("/login?registered=1");
}

export async function forgotPasswordAction(input: ForgotPasswordInput): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email." };
  }

  await requestPasswordReset(parsed.data.email);

  return {
    message: "If that email is registered, a reset link is on its way.",
  };
}

export async function resetPasswordAction(input: ResetPasswordInput): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const result = await resetPassword(parsed.data);
  if ("error" in result) {
    return { error: result.error };
  }

  redirect("/login?reset=1");
}

export async function requestLoginCodeAction(input: RequestLoginCodeInput): Promise<ActionResult> {
  const parsed = requestLoginCodeSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email." };
  }

  await requestLoginCode(parsed.data.email);

  return { message: "Check your email for the code." };
}

export async function verifyLoginCodeAction(input: VerifyLoginCodeInput): Promise<ActionResult> {
  const parsed = verifyLoginCodeSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter the 6-digit code." };
  }

  try {
    await signIn("email-code", {
      email: parsed.data.email,
      code: parsed.data.code,
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "That code is invalid or expired." };
    }
    throw error;
  }
}

export async function linkGithubAccountAction(
  input: LinkGithubAccountInput,
): Promise<ActionResult> {
  const parsed = linkGithubAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter your password." };
  }

  const result = await linkGithubAccount(parsed.data);
  if ("error" in result) {
    return { error: result.error };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Linked, but sign-in failed — try signing in below." };
    }
    throw error;
  }
}

export async function githubSignInAction() {
  await signIn("github", { redirectTo: "/" });
}

export async function logoutAction() {
  await signOut({ redirectTo: "/" });
}
