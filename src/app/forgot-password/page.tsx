import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("forgotPassword") };
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={1} titleKey="resetPasswordTitle" />}>
        <ForgotPasswordBody />
      </Suspense>
    </AuthShell>
  );
}

async function ForgotPasswordBody() {
  const [t, f] = await Promise.all([
    getTranslations("Auth"),
    getTranslations("ForgotPasswordForm"),
  ]);

  return (
    <>
      <h1 className="t-h2">{t("resetPasswordTitle")}</h1>
      <p className="t-body text-muted-foreground">{t("resetPasswordDescription")}</p>
      <ForgotPasswordForm
        labels={{
          emailLabel: f("emailLabel"),
          sending: f("sending"),
          sendResetLink: f("sendResetLink"),
        }}
      />
    </>
  );
}
