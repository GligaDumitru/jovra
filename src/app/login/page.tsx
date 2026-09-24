import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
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
          sendingLink: w("sendingLink"),
          passwordLabel: w("passwordLabel"),
          signingIn: w("signingIn"),
          signIn: w("signIn"),
          back: w("back"),
          linkSentTitle: w("linkSentTitle"),
          // .raw(), not w() — {email} is only known client-side and gets
          // formatMessage()'d there; see dashboard/page.tsx's comment on
          // the same pattern.
          linkSentMessage: w.raw("linkSentMessage"),
          usePasswordInstead: w("usePasswordInstead"),
          forgotPassword: t("forgotPassword"),
          noAccount: t("noAccount"),
          registerLink: t("registerLink"),
        }}
      />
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
