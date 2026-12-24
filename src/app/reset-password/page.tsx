import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("resetPassword") };
}

type ResetPasswordSearchParams = Promise<{ token?: string }>;

// The whole page depends on the URL's token, so it's all inside the
// Suspense boundary — only AuthShell's chrome joins the static shell.
export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: ResetPasswordSearchParams;
}) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={1} />}>
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function ResetPasswordContent({ searchParams }: { searchParams: ResetPasswordSearchParams }) {
  const [{ token }, t, f] = await Promise.all([
    searchParams,
    getTranslations("Auth"),
    getTranslations("ResetPasswordForm"),
  ]);

  if (!token) {
    return (
      <>
        <h1 className="t-h2">{t("invalidResetLinkTitle")}</h1>
        <p className="t-body text-muted-foreground">{t("invalidResetLinkDescription")}</p>
      </>
    );
  }

  return (
    <>
      <h1 className="t-h2">{t("chooseNewPasswordTitle")}</h1>
      <ResetPasswordForm
        token={token}
        labels={{
          newPasswordLabel: f("newPasswordLabel"),
          resetting: f("resetting"),
          resetPassword: f("resetPassword"),
          failed: f("failed"),
        }}
      />
    </>
  );
}
