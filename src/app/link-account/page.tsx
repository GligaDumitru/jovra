import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { LinkAccountForm } from "@/components/auth/link-account-form";
import { userHasPassword } from "@/lib/auth/service";

export const metadata: Metadata = { title: "Link your account" };

type LinkAccountSearchParams = Promise<{ email?: string }>;

// Reached only via a GitHub OAuth redirect (auth.ts's signIn callback)
// when the email GitHub reports already has a password account not yet
// linked to that identity.
export default function LinkAccountPage({
  searchParams,
}: {
  searchParams: LinkAccountSearchParams;
}) {
  return (
    <AuthShell>
      <Suspense fallback={<AuthFormSkeleton fields={1} />}>
        <LinkAccountContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function LinkAccountContent({ searchParams }: { searchParams: LinkAccountSearchParams }) {
  const [{ email }, t, f] = await Promise.all([
    searchParams,
    getTranslations("Auth"),
    getTranslations("LinkAccountForm"),
  ]);

  if (!email) {
    return (
      <>
        <h1 className="t-h2">{t("nothingToLinkTitle")}</h1>
        <p className="t-body text-muted-foreground">
          {t("nothingToLinkDescription")}{" "}
          <Link href="/login" className="text-foreground underline underline-offset-4">
            {t("backToSignIn")}
          </Link>
        </p>
      </>
    );
  }

  // A passwordless account has nothing for the password form below to
  // verify — send it down the same "click the emailed link" path
  // magic-link sign-in already uses instead.
  const hasPassword = await userHasPassword(email);

  return (
    <>
      <h1 className="t-h2">{t("linkAccountTitle")}</h1>
      <p className="t-body text-muted-foreground">
        {hasPassword
          ? t("linkAccountDescription", { email })
          : t("linkAccountNoPasswordDescription", { email })}
      </p>
      <LinkAccountForm
        email={email}
        hasPassword={hasPassword}
        labels={{
          passwordLabel: f("passwordLabel"),
          linking: f("linking"),
          linkAccountAndSignIn: f("linkAccountAndSignIn"),
          sendConfirmationLink: f("sendConfirmationLink"),
          sending: f("sending"),
          confirmationSent: f("confirmationSent"),
        }}
      />
    </>
  );
}
