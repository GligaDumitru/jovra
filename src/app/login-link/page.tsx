import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginLinkForm } from "@/components/auth/login-link-form";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("signIn") };
}

// Where an emailed magic link now lands. The link used to point at a
// Route Handler that signed the visitor in on GET; see login-link-form
// for why a confirmation step is worth the extra click.
export default function LoginLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={0} />}>
        <LoginLinkBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function LoginLinkBody({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const [{ token }, t] = await Promise.all([searchParams, getTranslations("LoginLinkPage")]);

  if (!token) {
    return (
      <>
        <h1 className="t-h2">{t("title")}</h1>
        <p role="alert" className="t-body text-destructive">
          {t("missingToken")}
        </p>
        <Link href="/login" className="t-body underline underline-offset-4">
          {t("backToLogin")}
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="t-h2">{t("title")}</h1>
      <p className="t-body text-muted-foreground">{t("description")}</p>
      <LoginLinkForm
        token={token}
        labels={{
          confirm: t("confirm"),
          signingIn: t("signingIn"),
          invalidToken: t("invalidToken"),
        }}
      />
    </>
  );
}
