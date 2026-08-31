import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { LoadingSkeleton } from "@/components/ui/loading";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <Suspense fallback={<LoadingSkeleton className="h-40 w-full" />}>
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
