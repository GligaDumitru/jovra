"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";

import { signIn, signOut } from "@/auth";
import { requireUser } from "@/lib/auth/dal";
import {
  claimEmail,
  linkGithubAccount,
  registerUser,
  requestLoginLink,
  requestPasswordReset,
  resetPassword,
  updateProfile,
} from "@/lib/auth/service";
import {
  consumeEmailRateLimit,
  consumeRateLimitForCaller,
  refundEmailRateLimit,
} from "@/lib/rate-limit";
import type {
  ClaimEmailInput,
  ForgotPasswordInput,
  LinkGithubAccountInput,
  LoginInput,
  RegisterInput,
  RequestLoginLinkInput,
  ResetPasswordInput,
  UpdateUserInput,
} from "@/lib/validations/auth";
import {
  claimEmailSchema,
  forgotPasswordSchema,
  linkGithubAccountSchema,
  loginSchema,
  registerSchema,
  requestLoginLinkSchema,
  resetPasswordSchema,
  updateUserSchema,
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

export async function requestLoginLinkAction(input: RequestLoginLinkInput): Promise<ActionResult> {
  const parsed = requestLoginLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email." };
  }

  // Metered per recipient rather than per caller: this action is also the
  // first step of the ordinary sign-in flow, so keying it on the sender's
  // address would lock out everyone behind one office connection.
  // Reserve first, refund if no mail went out. requestLoginLink no-ops
  // inside its own 60-second resend cooldown, and charging for those
  // would exhaust the budget just by returning to the sign-in form — but
  // checking the budget before sending and charging after would let a
  // burst of concurrent requests all pass the check while the count is
  // still low, and all send. Reserving is the only ordering that holds
  // under concurrency.
  const budget = await consumeEmailRateLimit(parsed.data.email);
  if (!budget.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  // A throw after the reservation would otherwise leave the budget
  // charged for a message that never went anywhere — repeat that and the
  // login wizard locks itself out, password option included, until the
  // window rolls over.
  let sent: boolean;
  try {
    ({ sent } = await requestLoginLink(parsed.data.email));
  } catch (error) {
    await refundEmailRateLimit(parsed.data.email);
    throw error;
  }

  if (!sent) {
    await refundEmailRateLimit(parsed.data.email);
  }

  return { message: "Check your email for the link." };
}

// Shared by the onboarding wizard and the Upload-my-CV modal — claimEmail
// (lib/auth/service.ts) is the single place that decides new-vs-existing.
export async function claimEmailAction(
  input: ClaimEmailInput,
  redirectTo: string,
): Promise<ActionResult> {
  // Creates an account, and on a collision sends a magic link to the
  // submitted address — both reasons to meter it.
  const limit = await consumeRateLimitForCaller("signup");
  if (!limit.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  const parsed = claimEmailSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid name and email." };
  }

  // The collision branch of claimEmail mails the address it was given,
  // so the email budget is reserved around the call and given back when
  // no message resulted — otherwise the signup bucket's larger allowance
  // would be a way to send more mail to one inbox than the email bucket
  // permits.
  const emailBudget = await consumeEmailRateLimit(parsed.data.email);
  if (!emailBudget.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  let result: Awaited<ReturnType<typeof claimEmail>>;
  try {
    result = await claimEmail(parsed.data.email, parsed.data.name);
  } catch (error) {
    await refundEmailRateLimit(parsed.data.email);
    throw error;
  }

  if (result.claimed || !result.sent) {
    await refundEmailRateLimit(parsed.data.email);
  }

  if (!result.claimed) {
    return {
      error:
        "A user with the email address provided already exists! Go check your email! It has a magic link to sign you in.",
    };
  }

  try {
    await signIn("onboarding-claim", { token: result.claimToken, redirectTo });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Something went wrong signing you in. Try again." };
    }
    throw error;
  }
}

// The emailed magic link lands on /login-link, which renders a button
// that calls this. The sign-in therefore happens on a POST the visitor
// pressed, not on a GET their browser was told to make — see
// components/auth/login-link-form.tsx.
export async function completeLoginLinkAction(token: string): Promise<ActionResult> {
  if (!token) {
    return { error: "That link is missing its sign-in code." };
  }

  // Reserved, with no refund on the happy path: a successful signIn
  // throws Next's redirect signal, which has to propagate rather than be
  // caught, so no code after it runs. A magic link is single-use and
  // arrives by mail, so nobody reaches this often enough for the
  // unrefunded attempt to matter.
  const budget = await consumeRateLimitForCaller("auth-attempt");
  if (!budget.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  // redirect: false, unlike the other signIn call sites here. Those run
  // from a form submit that can absorb Next's redirect signal; this one
  // is called from a transition in a client component, where the throw
  // is swallowed and leaves the page blank instead of navigating. The
  // caller routes on success instead.
  try {
    await signIn("login-link", { token, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "That link is invalid or has expired." };
    }
    throw error;
  }

  return { message: "Signed in." };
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

export async function githubSignInAction(redirectTo = "/") {
  await signIn("github", { redirectTo });
}

export async function logoutAction() {
  await signOut({ redirectTo: "/" });
}

// The /account page's own edit form — reuses the same updateProfile()
// service function the PATCH /api/users/me route already calls, so both
// surfaces share one real update mechanism rather than the page
// reimplementing it against the REST route.
export async function updateNameAction(input: UpdateUserInput): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) {
    return { error: "Sign in required." };
  }
  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid name." };
  }
  await updateProfile(user.id, parsed.data);
  return undefined;
}
