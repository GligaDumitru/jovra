import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("verifyEmail") };
}

// Where an emailed verification link lands. Opening it changes nothing; see
// verify-email-form for why the extra click is worth it.
export default function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={0} />}>
        <VerifyEmailBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function VerifyEmailBody({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const [{ token }, t] = await Promise.all([searchParams, getTranslations("VerifyEmailPage")]);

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
      <VerifyEmailForm
        token={token}
        labels={{
          confirm: t("confirm"),
          confirming: t("confirming"),
          failed: t("failed"),
        }}
      />
    </>
  );
}
