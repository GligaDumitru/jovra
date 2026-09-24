import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginWizard } from "@/components/auth/login-wizard";

export const metadata: Metadata = { title: "Sign in" };

type LoginSearchParams = Promise<{
  registered?: string;
  reset?: string;
  verified?: string;
  error?: string;
}>;

// The whole body now depends on the locale cookie (LoginWizard's labels),
// so it's one Suspense boundary — same AuthFormSkeleton fallback convention
// reset-password/link-account already use for their own dynamic bodies,
// rather than duplicating the English copy as a second fallback tree (a
// staleness risk every time messages/en.json changes).
export default function LoginPage({ searchParams }: { searchParams: LoginSearchParams }) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={1} />}>
        <LoginBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function LoginBody({ searchParams }: { searchParams: LoginSearchParams }) {
  const [params, t, w] = await Promise.all([
    searchParams,
    getTranslations("Auth"),
    getTranslations("LoginWizard"),
  ]);

  return (
    <>
      <h1 className="t-h2">{t("signInTitle")}</h1>
      <LoginMessages params={params} t={t} />
      <LoginWizard
        labels={{
          emailLabel: w("emailLabel"),
          next: w("next"),
          or: w("or"),
          continueWithGithub: w("continueWithGithub"),
          edit: w("edit"),
          sendingCode: w("sendingCode"),
          sendEmailCode: w("sendEmailCode"),
          usePasswordInstead: w("usePasswordInstead"),
          passwordLabel: w("passwordLabel"),
          signingIn: w("signingIn"),
          signIn: w("signIn"),
          back: w("back"),
          // .raw(), not w() — {email}/{seconds} are only known client-side
          // and get formatMessage()'d there; see dashboard/page.tsx's
          // comment on the same pattern.
          codeSentMessage: w.raw("codeSentMessage"),
          codeLabel: w("codeLabel"),
          verifying: w("verifying"),
          verify: w("verify"),
          resendCode: w("resendCode"),
          resendCodeCooldown: w.raw("resendCodeCooldown"),
        }}
      />
      <div className="t-body flex flex-col items-center gap-1 text-muted-foreground">
        <Link href="/forgot-password" className="hover:text-foreground">
          {t("forgotPassword")}
        </Link>
        <span>
          {t("noAccount")}{" "}
          <Link
            href="/register"
            className="text-foreground underline underline-offset-4 hover:text-primary"
          >
            {t("registerLink")}
          </Link>
        </span>
      </div>
    </>
  );
}

function LoginMessages({
  params,
  t,
}: {
  params: Awaited<LoginSearchParams>;
  t: Awaited<ReturnType<typeof getTranslations>>;
}) {
  return (
    <>
      {params.registered && (
        <p className="t-body text-muted-foreground">{t("accountCreatedMessage")}</p>
      )}
      {params.reset && <p className="t-body text-muted-foreground">{t("passwordResetMessage")}</p>}
      {params.verified && (
        <p className="t-body text-muted-foreground">{t("emailVerifiedMessage")}</p>
      )}
      {params.error === "invalid_token" && (
        <p className="t-body text-destructive">{t("invalidTokenError")}</p>
      )}
    </>
  );
}
