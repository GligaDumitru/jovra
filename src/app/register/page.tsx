import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { LoadingSkeleton } from "@/components/ui/loading";

export const metadata: Metadata = { title: "Register" };

export default function RegisterPage() {
  return (
    <AuthShell>
      <Suspense fallback={<LoadingSkeleton className="h-40 w-full" />}>
        <RegisterBody />
      </Suspense>
    </AuthShell>
  );
}

async function RegisterBody() {
  const [t, f] = await Promise.all([getTranslations("Auth"), getTranslations("RegisterForm")]);

  return (
    <>
      <h1 className="t-h2">{t("createAccountTitle")}</h1>
      <RegisterForm
        labels={{
          nameLabel: f("nameLabel"),
          emailLabel: f("emailLabel"),
          passwordLabel: f("passwordLabel"),
          creatingAccount: f("creatingAccount"),
          createAccount: f("createAccount"),
        }}
      />
      <p className="t-body text-muted-foreground">
        {t("alreadyHaveAccount")}{" "}
        <Link
          href="/login"
          className="text-foreground underline underline-offset-4 hover:text-primary"
        >
          {t("signInLink")}
        </Link>
      </p>
    </>
  );
}
