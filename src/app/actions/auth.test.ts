import { beforeEach, describe, expect, it, vi } from "vitest";

// next-auth's own package index pulls in `next/server` at import time (only
// resolvable inside Next's own bundler, not plain Node/Vitest), and its
// underlying @auth/core package isn't a direct dependency pnpm's isolated
// node_modules will resolve from here — so "next-auth" itself is mocked.
// The action file under test does `error instanceof AuthError` against
// this exact same class reference (both sides import from "next-auth", now
// this mock), so a plain Error subclass works identically to the real one.
const AuthError = vi.hoisted(() => class AuthError extends Error {});
vi.mock("next-auth", () => ({ AuthError }));
vi.mock("@/auth", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(),
  getLocale: vi.fn(),
}));
vi.mock("@/lib/auth/service", () => ({
  registerUser: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  requestLoginLink: vi.fn(),
  linkGithubAccount: vi.fn(),
  claimEmail: vi.fn(),
  updateProfile: vi.fn(),
  verifyEmailToken: vi.fn(),
}));
vi.mock("@/lib/auth/dal", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  consumeEmailRateLimit: vi.fn(),
  consumeRateLimitForIp: vi.fn(),
  refundEmailRateLimit: vi.fn(),
  refundRateLimitForIp: vi.fn(),
}));

import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { after } from "next/server";

import {
  claimEmailAction,
  completeLoginLinkAction,
  forgotPasswordAction,
  githubSignInAction,
  linkGithubAccountAction,
  loginAction,
  logoutAction,
  registerAction,
  requestLoginLinkAction,
  resetPasswordAction,
  updateNameAction,
  verifyEmailAction,
} from "@/app/actions/auth";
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
import {
  consumeEmailRateLimit,
  consumeRateLimitForIp,
  refundEmailRateLimit,
  refundRateLimitForIp,
} from "@/lib/rate-limit";
import { enTranslations } from "@/lib/test/translations";

const REFUSED = { allowed: false, limit: 20, remaining: 0, retryAfterSeconds: 900 };

beforeEach(() => {
  // resetAllMocks, not clearAllMocks — also clears any mockResolvedValue/
  // mockRejectedValue implementation set by a previous test, not just call
  // history (a rejection left over from one test otherwise leaks into the
  // next one that calls the same mock without its own explicit setup).
  vi.resetAllMocks();
  // Reset first: the limiter defaults to "allowed" for every spec that
  // isn't about rate limiting.
  vi.mocked(consumeRateLimitForIp).mockResolvedValue({
    allowed: true,
    limit: 20,
    remaining: 19,
    retryAfterSeconds: 0,
  });
  vi.mocked(consumeEmailRateLimit).mockResolvedValue({
    allowed: true,
    limit: 20,
    remaining: 19,
    retryAfterSeconds: 0,
  });
  vi.mocked(requestLoginLink).mockResolvedValue({ sent: true });
  // The real English catalog (spec 0011, AC-9), shared with the resume
  // action tests.
  vi.mocked(getTranslations).mockImplementation(enTranslations as never);
  vi.mocked(getLocale).mockResolvedValue("en");
});

describe("loginAction", () => {
  it("rejects an invalid payload without calling signIn", async () => {
    const result = await loginAction({ email: "not-an-email", password: "" });
    expect(result).toEqual({ error: "Enter a valid email and password." });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("returns a friendly error on an AuthError (wrong credentials/unverified)", async () => {
    vi.mocked(signIn).mockRejectedValue(new AuthError("CredentialsSignin"));
    const result = await loginAction({ email: "a@b.com", password: "wrong" });
    expect(result).toEqual({ error: "Invalid email or password, or account not yet verified." });
  });

  it("shows the limit message, translated, when the provider refused by a limit", async () => {
    vi.mocked(signIn).mockRejectedValue(
      Object.assign(new AuthError("CredentialsSignin"), { code: "rate_limited" }),
    );
    const result = await loginAction({ email: "a@b.com", password: "whatever" });
    expect(result).toEqual({
      error: "Too many attempts. Try again in 15 minutes, or sign in with an email link.",
    });
  });

  it("re-throws a non-AuthError", async () => {
    vi.mocked(signIn).mockRejectedValue(new Error("db down"));
    await expect(loginAction({ email: "a@b.com", password: "x" })).rejects.toThrow("db down");
  });

  it("calls signIn with the parsed credentials on success", async () => {
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    await loginAction({ email: "a@b.com", password: "correct" });
    expect(signIn).toHaveBeenCalledWith("credentials", {
      email: "a@b.com",
      password: "correct",
      redirectTo: "/",
    });
  });
});

describe("registerAction", () => {
  it("rejects an invalid payload without calling the service", async () => {
    const result = await registerAction({ name: "", email: "bad", password: "short" });
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(registerUser).not.toHaveBeenCalled();
  });

  it("surfaces the service's error (e.g. duplicate email)", async () => {
    vi.mocked(registerUser).mockResolvedValue({
      error: "An account with this email already exists.",
      code: "email_taken",
    });
    const result = await registerAction({
      name: "Ada",
      email: "a@b.com",
      password: "long-enough",
    });
    expect(result).toEqual({ error: "An account with this email already exists." });
  });

  it("redirects to the login page with a registered flag on success", async () => {
    vi.mocked(registerUser).mockResolvedValue({ success: true });
    await registerAction({ name: "Ada", email: "a@b.com", password: "long-enough" });
    expect(redirect).toHaveBeenCalledWith("/login?registered=1");
  });

  it("is limited per address, before an account is created", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(REFUSED);
    const result = await registerAction({
      name: "Ada",
      email: "a@b.com",
      password: "long-enough",
    });
    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(consumeRateLimitForIp).toHaveBeenCalledWith("signup");
    expect(registerUser).not.toHaveBeenCalled();
  });
});

describe("forgotPasswordAction", () => {
  it("rejects an invalid email", async () => {
    const result = await forgotPasswordAction({ email: "bad" });
    expect(result).toEqual({ error: "Enter a valid email." });
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it("returns the same generic message whether or not the account exists (no enumeration)", async () => {
    const result = await forgotPasswordAction({ email: "a@b.com" });
    expect(result).toEqual({ message: "If that email is registered, a reset link is on its way." });
  });

  // How long the lookup and the email take depends on the account, so the
  // answer must not wait for them.
  it("answers before the account is looked up, which happens after the response", async () => {
    await forgotPasswordAction({ email: "a@b.com" });
    expect(requestPasswordReset).not.toHaveBeenCalled();

    const afterResponse = vi.mocked(after).mock.calls[0][0] as () => unknown;
    await afterResponse();
    expect(requestPasswordReset).toHaveBeenCalledExactlyOnceWith("a@b.com", "en");
  });

  // Spec 0013, AC-10: `after()` runs once the request is gone and cannot
  // read the locale cookie, so the action reads it first and passes it in.
  it("sends the reset email in the reader's language, read before the response ends", async () => {
    vi.mocked(getLocale).mockResolvedValue("fr");
    await forgotPasswordAction({ email: "a@b.com" });

    vi.mocked(getLocale).mockRejectedValue(new Error("cookies() outside a request"));
    const afterResponse = vi.mocked(after).mock.calls[0][0] as () => unknown;
    await afterResponse();
    expect(requestPasswordReset).toHaveBeenCalledExactlyOnceWith("a@b.com", "fr");
  });

  it("logs a failure after the response by name only, never the address", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(requestPasswordReset).mockRejectedValue(new Error("failed for a@b.com"));
    await forgotPasswordAction({ email: "a@b.com" });

    const afterResponse = vi.mocked(after).mock.calls[0][0] as () => unknown;
    await afterResponse();

    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "Failed to process a password reset request",
      "Error",
    );
    consoleError.mockRestore();
  });

  it("is limited on the email budget, before the account is looked up", async () => {
    vi.mocked(consumeEmailRateLimit).mockResolvedValue(REFUSED);
    const result = await forgotPasswordAction({ email: "a@b.com" });
    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(consumeEmailRateLimit).toHaveBeenCalledWith("a@b.com", "email-reset");
    expect(after).not.toHaveBeenCalled();
  });
});

describe("resetPasswordAction", () => {
  it("surfaces the service's error", async () => {
    vi.mocked(resetPassword).mockResolvedValue({
      error: "Invalid or expired reset link.",
      code: "invalid_reset_link",
    });
    const result = await resetPasswordAction({ token: "bad", password: "long-enough" });
    expect(result).toEqual({ error: "Invalid or expired reset link." });
    // A failed attempt keeps its charge.
    expect(consumeRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
  });

  it("rejects an invalid payload without spending an attempt", async () => {
    const result = await resetPasswordAction({ token: "good", password: "short" });
    expect(result).toEqual({ error: "Check the form for errors." });
    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
  });

  it("is limited per address, before the token is looked at", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(REFUSED);
    const result = await resetPasswordAction({ token: "good", password: "long-enough" });
    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("redirects to login with a reset flag on success", async () => {
    vi.mocked(resetPassword).mockResolvedValue({ success: true });
    await resetPasswordAction({ token: "good", password: "long-enough" });
    expect(redirect).toHaveBeenCalledWith("/login?reset=1");
    expect(refundRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
  });
});

describe("verifyEmailAction", () => {
  it("refuses an empty token without spending an attempt", async () => {
    expect(await verifyEmailAction({ token: "" })).toEqual({
      error: "That verification link is invalid or expired.",
    });
    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
    expect(verifyEmailToken).not.toHaveBeenCalled();
  });

  it("is limited per address, before the token is looked at", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(REFUSED);
    expect(await verifyEmailAction({ token: "good" })).toEqual({
      error: "Too many requests. Try again in a little while.",
    });
    expect(consumeRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(verifyEmailToken).not.toHaveBeenCalled();
  });

  it("reports an invalid token, translated, and keeps the charge", async () => {
    vi.mocked(verifyEmailToken).mockResolvedValue({ success: false });
    expect(await verifyEmailAction({ token: "bad" })).toEqual({
      error: "That verification link is invalid or expired.",
    });
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
  });

  it("refunds the attempt on success and leaves navigating to the form", async () => {
    vi.mocked(verifyEmailToken).mockResolvedValue({ success: true });
    expect(await verifyEmailAction({ token: "good" })).toEqual({
      message: "Email verified. Sign in below.",
    });
    expect(refundRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("requestLoginLinkAction", () => {
  it("rejects an invalid email", async () => {
    const result = await requestLoginLinkAction({ email: "bad" });
    expect(result).toEqual({ error: "Enter a valid email." });
  });

  it("returns a generic 'check your email' message", async () => {
    const result = await requestLoginLinkAction({ email: "a@b.com" });
    expect(result).toEqual({ message: "Check your email for the link." });
    expect(requestLoginLink).toHaveBeenCalledWith("a@b.com", "en");
  });
});

describe("rate limiting on the account and email paths", () => {
  // claimEmail's collision branch mails the submitted address. Metered on
  // signup alone, the larger signup allowance would have been a way to
  // put more mail in one inbox than the email bucket permits.
  it("charges the email budget for a claim that collided and sent a link", async () => {
    vi.mocked(claimEmail).mockResolvedValue({ claimed: false, sent: true });

    await claimEmailAction({ email: "taken@x.com", name: "Ada" }, "/builder");

    expect(consumeEmailRateLimit).toHaveBeenCalledWith("taken@x.com");
    expect(refundEmailRateLimit).not.toHaveBeenCalled();
  });

  it("gives it back when the claim created an account instead of mailing one", async () => {
    vi.mocked(claimEmail).mockResolvedValue({
      claimed: true,
      user: { _id: "new-id" },
      claimToken: "t",
    } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);

    await claimEmailAction({ email: "new@x.com", name: "Ada" }, "/builder");

    expect(refundEmailRateLimit).toHaveBeenCalledWith("new@x.com");
  });

  it("gives it back when the collision path sent nothing (resend cooldown)", async () => {
    vi.mocked(claimEmail).mockResolvedValue({ claimed: false, sent: false });

    await claimEmailAction({ email: "taken@x.com", name: "Ada" }, "/builder");

    expect(refundEmailRateLimit).toHaveBeenCalledWith("taken@x.com");
  });

  it("refuses a claim whose recipient has no email budget left", async () => {
    vi.mocked(consumeEmailRateLimit).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await claimEmailAction({ email: "taken@x.com", name: "Ada" }, "/builder");

    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("refuses an over-limit claim before creating an account", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await claimEmailAction({ email: "new@x.com", name: "Ada" }, "/builder");

    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  // Each accepted call puts mail in an inbox the caller names, so the
  // limit is keyed on that inbox rather than on the caller.
  it("refuses an over-limit login-link request before sending mail", async () => {
    vi.mocked(consumeEmailRateLimit).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await requestLoginLinkAction({ email: "someone@x.com" });

    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(consumeEmailRateLimit).toHaveBeenCalledWith("someone@x.com");
    expect(requestLoginLink).not.toHaveBeenCalled();
  });

  // requestLoginLink no-ops inside its own 60-second resend cooldown, and
  // charging for those would exhaust the budget just by returning to the
  // sign-in form. The budget is reserved up front and given back instead
  // of being checked first and charged later, which would let concurrent
  // requests all pass the check and all send.
  it("refunds the reservation when no mail went out", async () => {
    vi.mocked(requestLoginLink).mockResolvedValue({ sent: false });

    await requestLoginLinkAction({ email: "someone@x.com" });

    expect(consumeEmailRateLimit).toHaveBeenCalledWith("someone@x.com");
    expect(refundEmailRateLimit).toHaveBeenCalledWith("someone@x.com");
  });

  // A throw between reserving and sending would otherwise leave the
  // budget charged for a message that never went anywhere. Repeat that
  // and the login wizard locks itself out, password option included.
  it("gives the reservation back when the send throws, and lets the error through", async () => {
    vi.mocked(requestLoginLink).mockRejectedValue(new Error("mail provider down"));

    await expect(requestLoginLinkAction({ email: "someone@x.com" })).rejects.toThrow(
      "mail provider down",
    );
    expect(refundEmailRateLimit).toHaveBeenCalledWith("someone@x.com");
  });

  it("keeps the reservation when a message is sent", async () => {
    vi.mocked(requestLoginLink).mockResolvedValue({ sent: true });

    await requestLoginLinkAction({ email: "someone@x.com" });

    expect(consumeEmailRateLimit).toHaveBeenCalledWith("someone@x.com");
    expect(refundEmailRateLimit).not.toHaveBeenCalled();
  });
});

describe("claimEmailAction", () => {
  it("rejects an invalid payload without calling the service", async () => {
    const result = await claimEmailAction({ email: "bad", name: "" }, "/builder");
    expect(result).toEqual({ error: "Enter a valid name and email." });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("returns the collision message and never calls signIn when the email is already claimed", async () => {
    vi.mocked(claimEmail).mockResolvedValue({ claimed: false, sent: true });
    const result = await claimEmailAction({ email: "taken@x.com", name: "Ada" }, "/builder");
    expect(result).toEqual({
      error:
        "A user with the email address provided already exists! Go check your email! It has a magic link to sign you in.",
    });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("signs in with the claim token, not the email, on a newly claimed email", async () => {
    vi.mocked(claimEmail).mockResolvedValue({
      claimed: true,
      user: { _id: "new-id" },
      claimToken: "claim-token",
    } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);

    await claimEmailAction({ email: "new@x.com", name: "Ada" }, "/builder/new-id");

    expect(signIn).toHaveBeenCalledWith("onboarding-claim", {
      token: "claim-token",
      redirectTo: "/builder/new-id",
    });
  });

  it("returns a friendly error if signIn fails after a successful claim", async () => {
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "new-id" } } as never);
    vi.mocked(signIn).mockRejectedValue(new AuthError("CredentialsSignin"));

    const result = await claimEmailAction({ email: "new@x.com", name: "Ada" }, "/builder");

    expect(result).toEqual({ error: "Something went wrong signing you in. Try again." });
  });
});

// The emailed link used to sign the visitor in on GET, which made it
// login CSRF. It now lands on a page whose button calls this.
describe("completeLoginLinkAction", () => {
  it("refuses an empty token without spending an attempt", async () => {
    const result = await completeLoginLinkAction("");

    expect(result).toEqual({ error: "That link is missing its sign-in code." });
    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });

  // redirect: false on purpose — the caller is a client transition,
  // where a redirect thrown by signIn is swallowed and leaves the page
  // blank. The form routes on success instead.
  it("signs in with the login-link provider without redirecting", async () => {
    vi.mocked(signIn).mockResolvedValue(undefined as never);

    const result = await completeLoginLinkAction("a-real-token");

    expect(signIn).toHaveBeenCalledWith("login-link", {
      token: "a-real-token",
      redirect: false,
    });
    expect(result).toEqual({ message: "Signed in." });
  });

  it("reports an invalid or expired link rather than throwing at the user", async () => {
    vi.mocked(signIn).mockRejectedValue(new AuthError("CredentialsSignin"));

    const result = await completeLoginLinkAction("stale-token");

    expect(result).toEqual({ error: "That link is invalid or has expired." });
  });

  it("is metered, so a stolen-link guessing loop runs out of attempts", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue({
      allowed: false,
      limit: 100,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await completeLoginLinkAction("whatever");

    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(signIn).not.toHaveBeenCalled();
  });

  // A redirect thrown by a successful signIn has to reach Next, not be
  // swallowed into an error message.
  it("lets a non-AuthError propagate", async () => {
    vi.mocked(signIn).mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(completeLoginLinkAction("a-real-token")).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("linkGithubAccountAction", () => {
  it("surfaces the service's error (wrong password / expired link)", async () => {
    vi.mocked(linkGithubAccount).mockResolvedValue({
      error: "Incorrect password.",
      code: "wrong_password",
    });
    const result = await linkGithubAccountAction({ email: "a@b.com", password: "wrong" });
    expect(result).toEqual({ error: "Incorrect password." });
    expect(signIn).not.toHaveBeenCalled();
    expect(consumeRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
  });

  it("rejects an empty password without spending an attempt", async () => {
    const result = await linkGithubAccountAction({ email: "a@b.com", password: "" });
    expect(result).toEqual({ error: "Enter your password." });
    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
  });

  it("is limited per address, before the account is looked up", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(REFUSED);
    const result = await linkGithubAccountAction({ email: "a@b.com", password: "correct" });
    expect(result).toEqual({
      error: "Too many attempts. Try again in 15 minutes, or sign in with an email link.",
    });
    expect(linkGithubAccount).not.toHaveBeenCalled();
  });

  it("shows the same message when the account's own budget refused", async () => {
    vi.mocked(linkGithubAccount).mockResolvedValue({
      error: "Too many attempts.",
      code: "rate_limited",
    });
    const result = await linkGithubAccountAction({ email: "a@b.com", password: "correct" });
    expect(result).toEqual({
      error: "Too many attempts. Try again in 15 minutes, or sign in with an email link.",
    });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("signs in after a successful link", async () => {
    vi.mocked(linkGithubAccount).mockResolvedValue({ success: true });
    vi.mocked(signIn).mockResolvedValue(undefined as never);

    await linkGithubAccountAction({ email: "a@b.com", password: "correct" });

    expect(refundRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(signIn).toHaveBeenCalledWith("credentials", {
      email: "a@b.com",
      password: "correct",
      redirectTo: "/",
    });
  });

  it("reports linked-but-signin-failed distinctly from a failed link", async () => {
    vi.mocked(linkGithubAccount).mockResolvedValue({ success: true });
    vi.mocked(signIn).mockRejectedValue(new AuthError("CredentialsSignin"));

    const result = await linkGithubAccountAction({ email: "a@b.com", password: "correct" });

    expect(result).toEqual({ error: "Linked, but sign-in failed — try signing in below." });
  });
});

describe("githubSignInAction / logoutAction", () => {
  it("githubSignInAction delegates to signIn with the github provider", async () => {
    await githubSignInAction();
    expect(signIn).toHaveBeenCalledWith("github", { redirectTo: "/" });
  });

  it("githubSignInAction passes a custom redirect through to signIn", async () => {
    await githubSignInAction("/builder/new?step=name&template=minimal");
    expect(signIn).toHaveBeenCalledWith("github", {
      redirectTo: "/builder/new?step=name&template=minimal",
    });
  });

  it("logoutAction delegates to signOut", async () => {
    await logoutAction();
    expect(signOut).toHaveBeenCalledWith({ redirectTo: "/" });
  });
});

describe("updateNameAction", () => {
  it("requires a signed-in user", async () => {
    vi.mocked(requireUser).mockResolvedValue(null);

    const result = await updateNameAction({ name: "Ada" });

    expect(result).toEqual({ error: "Sign in required." });
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("rejects an empty name without calling updateProfile", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1" } as never);

    const result = await updateNameAction({ name: "" });

    expect(result).toEqual({ error: "Enter a valid name." });
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("updates the signed-in user's profile with the trimmed name", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1" } as never);
    vi.mocked(updateProfile).mockResolvedValue(undefined as never);

    const result = await updateNameAction({ name: "Ada Lovelace" });

    expect(updateProfile).toHaveBeenCalledWith("u1", { name: "Ada Lovelace" });
    expect(result).toBeUndefined();
  });
});

// Every argument is parsed before a limit or a database read: a server
// action is a public endpoint, whatever its TypeScript signature says.
describe("auth action argument parsing", () => {
  it.each([
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r\n/evil.example",
    "/ /evil.example",
    "/\u0000/evil.example",
    { $ne: null },
    42,
  ])("githubSignInAction sends redirect %j home instead", async (redirectTo) => {
    await githubSignInAction(redirectTo as string);
    expect(signIn).toHaveBeenCalledWith("github", { redirectTo: "/" });
  });

  it.each(["/builder", "/builder?resumeId=6740000000000000000000a1", "/r/abc#top", "/"])(
    "githubSignInAction keeps the on site redirect %j",
    async (redirectTo) => {
      await githubSignInAction(redirectTo);
      expect(signIn).toHaveBeenCalledWith("github", { redirectTo });
    },
  );

  it("claimEmailAction lands an off site redirect on the home page", async () => {
    vi.mocked(claimEmail).mockResolvedValue({
      claimed: true,
      user: { _id: "new-id" },
      claimToken: "claim-token",
    } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);

    await claimEmailAction({ email: "new@x.com", name: "Ada" }, "//evil.example");

    expect(signIn).toHaveBeenCalledWith("onboarding-claim", {
      token: "claim-token",
      redirectTo: "/",
    });
  });

  it("claimEmailAction refuses a bad payload before spending the signup budget", async () => {
    const result = await claimEmailAction({ $ne: null } as never, "/builder");
    expect(result).toEqual({ error: "Enter a valid name and email." });
    expect(consumeRateLimitForIp).not.toHaveBeenCalled();
  });

  it.each([{ $ne: null }, 42, "x".repeat(257)])(
    "completeLoginLinkAction refuses token %j without spending an attempt",
    async (token) => {
      const result = await completeLoginLinkAction(token as string);
      expect(result).toEqual({ error: "That link is invalid or has expired." });
      expect(consumeRateLimitForIp).not.toHaveBeenCalled();
      expect(signIn).not.toHaveBeenCalled();
    },
  );

  it("updateNameAction refuses a bad payload before reading the session", async () => {
    const result = await updateNameAction({ name: { $ne: null } } as never);
    expect(result).toEqual({ error: "Enter a valid name." });
    expect(requireUser).not.toHaveBeenCalled();
  });
});

// Spec 0011, AC-9: a service refusal is shown by its code, never by the
// service's English `error`, and every error follows the caller's locale.
describe("translated errors", () => {
  it("shows catalog text for a service code, not the service's own string", async () => {
    vi.mocked(registerUser).mockResolvedValue({
      error: "service wording" as never,
      code: "email_delivery_failed",
    });
    expect(
      await registerAction({ name: "Ada", email: "a@b.com", password: "long-enough" }),
    ).toEqual({ error: "We couldn't send the verification email. Please try again in a moment." });

    vi.mocked(linkGithubAccount).mockResolvedValue({
      error: "service wording" as never,
      code: "no_pending_link",
    });
    expect(await linkGithubAccountAction({ email: "a@b.com", password: "pw" })).toEqual({
      error: "That linking request has expired. Try signing in with GitHub again.",
    });

    vi.mocked(resetPassword).mockResolvedValue({
      error: "service wording" as never,
      code: "invalid_reset_link",
    });
    expect(await resetPasswordAction({ token: "bad", password: "long-enough" })).toEqual({
      error: "Invalid or expired reset link.",
    });
  });

  it("answers in the caller's language", async () => {
    const fr = (await import("../../../messages/fr.json")).default as unknown as Record<
      string,
      Record<string, string>
    >;
    vi.mocked(getTranslations).mockImplementation(
      (async (namespace: string) => (key: string) => fr[namespace][key]) as never,
    );

    expect(await loginAction({ email: "not-an-email", password: "" })).toEqual({
      error: fr.Auth.credentialsInputInvalid,
    });
    vi.mocked(consumeRateLimitForIp).mockResolvedValueOnce({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 60,
    });
    expect(
      await registerAction({ name: "Ada", email: "a@b.com", password: "long-enough" }),
    ).toEqual({ error: fr.Uploads.tooManyRequests });
    expect(fr.Auth.credentialsInputInvalid).not.toBe("Enter a valid email and password.");
  });
});
