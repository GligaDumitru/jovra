"use server";

import { AuthError } from "next-auth";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { after } from "next/server";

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
  verifyEmailToken,
} from "@/lib/auth/service";
import { getUiLocale } from "@/lib/i18n/ui-locale";
import {
  consumeEmailRateLimit,
  consumeRateLimitForIp,
  refundEmailRateLimit,
  refundRateLimitForIp,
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
  VerifyEmailInput,
} from "@/lib/validations/auth";
import {
  claimEmailSchema,
  forgotPasswordSchema,
  linkGithubAccountSchema,
  loginLinkTokenSchema,
  loginSchema,
  redirectPathSchema,
  registerSchema,
  requestLoginLinkSchema,
  resetPasswordSchema,
  updateUserSchema,
  verifyEmailSchema,
} from "@/lib/validations/auth";

export type ActionResult = { error?: string; message?: string } | undefined;

// Every error result is catalog text in the caller's language (spec 0011,
// AC-9), loaded inside its error path, never at module load, and never
// inside a try that wraps a signIn or redirect throw.
type AuthErrorKey =
  | "credentialsInputInvalid"
  | "signInFailed"
  | "formInvalid"
  | "emailTaken"
  | "emailDeliveryFailed"
  | "invalidResetLink"
  | "nameEmailInvalid"
  | "emailAlreadyRegistered"
  | "signInRetry"
  | "loginLinkMissingCode"
  | "loginLinkInvalid"
  | "passwordRequired"
  | "linkRequestExpired"
  | "wrongPassword"
  | "linkedSignInFailed"
  | "nameInvalid"
  | "signInRequired"
  | "tooManyPasswordAttempts";

async function authError(key: AuthErrorKey): Promise<ActionResult> {
  const t = await getTranslations("Auth");
  return { error: t(key) };
}

async function tooManyRequests(): Promise<ActionResult> {
  const t = await getTranslations("Uploads");
  return { error: t("tooManyRequests") };
}

async function invalidEmail(): Promise<ActionResult> {
  const t = await getTranslations("Uploads");
  return { error: t("invalidEmail") };
}

// A service refusal shown by its `code`, never its English `error` string.
// Every service error result carries a code, so `result.code` is the
// refusal check.
const SERVICE_ERROR_KEYS = {
  email_taken: "emailTaken",
  email_delivery_failed: "emailDeliveryFailed",
  invalid_reset_link: "invalidResetLink",
  no_pending_link: "linkRequestExpired",
  wrong_password: "wrongPassword",
} as const satisfies Record<string, AuthErrorKey>;

function serviceError(code: keyof typeof SERVICE_ERROR_KEYS): Promise<ActionResult> {
  return authError(SERVICE_ERROR_KEYS[code]);
}

// What a password attempt refused by a limit shows. The same for every
// address, so it never says whether an account exists.
function tooManyPasswordAttempts(): Promise<ActionResult> {
  return authError("tooManyPasswordAttempts");
}

// Matched on the code the credentials provider throws (src/auth.ts), since
// every refused sign-in arrives here as some AuthError.
function isRateLimited(error: AuthError): boolean {
  return "code" in error && error.code === "rate_limited";
}

export async function loginAction(input: LoginInput): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return authError("credentialsInputInvalid");
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      if (isRateLimited(error)) {
        return tooManyPasswordAttempts();
      }
      return authError("signInFailed");
    }
    throw error;
  }
}

export async function registerAction(input: RegisterInput): Promise<ActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return authError("formInvalid");
  }

  // Keyed on the address, like every limit in this file that is not on a
  // recipient: an account is free to create, so a budget per account is no
  // budget at all.
  const limit = await consumeRateLimitForIp("signup");
  if (!limit.allowed) {
    return tooManyRequests();
  }

  const result = await registerUser(parsed.data, await getUiLocale());
  if (result.code) {
    return serviceError(result.code);
  }

  redirect("/login?registered=1");
}

export async function forgotPasswordAction(input: ForgotPasswordInput): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return invalidEmail();
  }

  // Metered per recipient, with a per-source ceiling alongside it. Checked
  // before the lookup, so a refusal says nothing about the account.
  const budget = await consumeEmailRateLimit(parsed.data.email, "email-reset");
  if (!budget.allowed) {
    return tooManyRequests();
  }

  // Read now: `after()` runs once the request is gone, with no cookie left
  // to say which language the email should be in.
  const locale = await getUiLocale();

  // After the response: looking the account up and mailing it take longer for
  // a registered address, and that difference would say which ones are.
  after(async () => {
    try {
      await requestPasswordReset(parsed.data.email, locale);
    } catch (error) {
      // Nobody is waiting for this any more, so the log is the only trace.
      // The name only: a database error can quote the values it was given.
      console.error(
        "Failed to process a password reset request",
        error instanceof Error ? error.name : "unknown",
      );
    }
  });

  const t = await getTranslations("Auth");
  return { message: t("resetRequestedMessage") };
}

export async function resetPasswordAction(input: ResetPasswordInput): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return authError("formInvalid");
  }

  // Reserved up front and refunded on success, so only failed attempts
  // cost budget without a check-then-charge race (see src/auth.ts).
  const budget = await consumeRateLimitForIp("auth-attempt");
  if (!budget.allowed) {
    return tooManyRequests();
  }

  const result = await resetPassword(parsed.data, await getUiLocale());
  if (result.code) {
    return serviceError(result.code);
  }

  await refundRateLimitForIp("auth-attempt");

  redirect("/login?reset=1");
}

// The emailed verification link lands on /verify-email, whose button calls
// this. Returns instead of redirecting, like completeLoginLinkAction below.
export async function verifyEmailAction(input: VerifyEmailInput): Promise<ActionResult> {
  const t = await getTranslations("Auth");
  const parsed = verifyEmailSchema.safeParse(input);
  if (!parsed.success) {
    return { error: t("invalidTokenError") };
  }

  const budget = await consumeRateLimitForIp("auth-attempt");
  if (!budget.allowed) {
    return tooManyRequests();
  }

  const result = await verifyEmailToken(parsed.data.token);
  if (!result.success) {
    return { error: t("invalidTokenError") };
  }

  await refundRateLimitForIp("auth-attempt");

  return { message: t("emailVerifiedMessage") };
}

export async function requestLoginLinkAction(input: RequestLoginLinkInput): Promise<ActionResult> {
  const parsed = requestLoginLinkSchema.safeParse(input);
  if (!parsed.success) {
    return invalidEmail();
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
    return tooManyRequests();
  }

  // A throw after the reservation would otherwise leave the budget
  // charged for a message that never went anywhere — repeat that and the
  // login wizard locks itself out, password option included, until the
  // window rolls over.
  let sent: boolean;
  try {
    ({ sent } = await requestLoginLink(parsed.data.email, await getUiLocale()));
  } catch (error) {
    await refundEmailRateLimit(parsed.data.email);
    throw error;
  }

  if (!sent) {
    await refundEmailRateLimit(parsed.data.email);
  }

  const t = await getTranslations("Auth");
  return { message: t("loginLinkSentMessage") };
}

// Shared by the onboarding wizard and the Upload-my-CV modal — claimEmail
// (lib/auth/service.ts) is the single place that decides new-vs-existing.
export async function claimEmailAction(
  input: ClaimEmailInput,
  redirectTo: string,
): Promise<ActionResult> {
  const parsed = claimEmailSchema.safeParse(input);
  if (!parsed.success) {
    return authError("nameEmailInvalid");
  }
  const destination = redirectPathSchema.parse(redirectTo);

  // Creates an account, and on a collision sends a magic link to the
  // submitted address — both reasons to meter it.
  const limit = await consumeRateLimitForIp("signup");
  if (!limit.allowed) {
    return tooManyRequests();
  }

  // The collision branch of claimEmail mails the address it was given,
  // so the email budget is reserved around the call and given back when
  // no message resulted — otherwise the signup bucket's larger allowance
  // would be a way to send more mail to one inbox than the email bucket
  // permits.
  const emailBudget = await consumeEmailRateLimit(parsed.data.email);
  if (!emailBudget.allowed) {
    return tooManyRequests();
  }

  let result: Awaited<ReturnType<typeof claimEmail>>;
  try {
    result = await claimEmail(parsed.data.email, parsed.data.name, await getUiLocale());
  } catch (error) {
    await refundEmailRateLimit(parsed.data.email);
    throw error;
  }

  if (result.claimed || !result.sent) {
    await refundEmailRateLimit(parsed.data.email);
  }

  if (!result.claimed) {
    return authError("emailAlreadyRegistered");
  }

  try {
    await signIn("onboarding-claim", { token: result.claimToken, redirectTo: destination });
  } catch (error) {
    if (error instanceof AuthError) {
      return authError("signInRetry");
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
    return authError("loginLinkMissingCode");
  }
  const parsed = loginLinkTokenSchema.safeParse(token);
  if (!parsed.success) {
    return authError("loginLinkInvalid");
  }

  // Reserved, with no refund on the happy path: a successful signIn
  // throws Next's redirect signal, which has to propagate rather than be
  // caught, so no code after it runs. A magic link is single-use and
  // arrives by mail, so nobody reaches this often enough for the
  // unrefunded attempt to matter.
  const budget = await consumeRateLimitForIp("auth-attempt");
  if (!budget.allowed) {
    return tooManyRequests();
  }

  // redirect: false, unlike the other signIn call sites here. Those run
  // from a form submit that can absorb Next's redirect signal; this one
  // is called from a transition in a client component, where the throw
  // is swallowed and leaves the page blank instead of navigating. The
  // caller routes on success instead.
  try {
    await signIn("login-link", { token: parsed.data, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) {
      return authError("loginLinkInvalid");
    }
    throw error;
  }

  const t = await getTranslations("Auth");
  return { message: t("signedInMessage") };
}

export async function linkGithubAccountAction(
  input: LinkGithubAccountInput,
): Promise<ActionResult> {
  const parsed = linkGithubAccountSchema.safeParse(input);
  if (!parsed.success) {
    return authError("passwordRequired");
  }

  // The per-account half is spent inside linkGithubAccount, once it knows
  // there is a link to complete.
  const budget = await consumeRateLimitForIp("auth-attempt");
  if (!budget.allowed) {
    return tooManyPasswordAttempts();
  }

  const result = await linkGithubAccount(parsed.data, await getUiLocale());
  if (result.code) {
    return result.code === "rate_limited" ? tooManyPasswordAttempts() : serviceError(result.code);
  }

  // Before signing in, which reserves and refunds an attempt of its own.
  await refundRateLimitForIp("auth-attempt");

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return authError("linkedSignInFailed");
    }
    throw error;
  }
}

export async function githubSignInAction(redirectTo = "/") {
  await signIn("github", { redirectTo: redirectPathSchema.parse(redirectTo) });
}

export async function logoutAction() {
  await signOut({ redirectTo: "/" });
}

// The /account page's own edit form, and the only way to change the
// account name: it validates with updateUserSchema and writes through the
// updateProfile() service function.
export async function updateNameAction(input: UpdateUserInput): Promise<ActionResult> {
  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) {
    return authError("nameInvalid");
  }
  const user = await requireUser();
  if (!user) {
    return authError("signInRequired");
  }
  await updateProfile(user.id, parsed.data);
  return undefined;
}
