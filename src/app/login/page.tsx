import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginWizard } from "@/components/auth/login-wizard";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("signIn") };
}

type LoginSearchParams = Promise<{
  registered?: string;
  reset?: string;
  verified?: string;
  error?: string;
}>;

// Depends on the locale cookie, so it's one Suspense boundary — same
// AuthFormSkeleton fallback other auth pages already use, rather than
// duplicating English copy as a second fallback tree that could go stale.
export default function LoginPage({ searchParams }: { searchParams: LoginSearchParams }) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={1} titleKey="signInTitle" />}>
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
          // .raw(), not w() — {email} is only known client-side.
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
      {params.error === "github_email_unverified" && (
        <p className="t-body text-destructive">{t("githubEmailUnverifiedError")}</p>
      )}
      {params.error === "github_unavailable" && (
        <p className="t-body text-destructive">{t("githubUnavailableError")}</p>
      )}
    </>
  );
}
