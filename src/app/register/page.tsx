import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("register") };
}

export default function RegisterPage() {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={3} titleKey="createAccountTitle" />}>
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
