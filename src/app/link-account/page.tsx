import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthShell } from "@/components/auth/auth-shell";
import { LinkAccountForm } from "@/components/auth/link-account-form";

export const metadata: Metadata = { title: "Link your account" };

type LinkAccountSearchParams = Promise<{ email?: string }>;

// Reached only via a GitHub OAuth redirect (src/auth.ts's signIn callback)
// when the email GitHub reports already has a password account not yet
// linked to that GitHub identity — never reached by direct navigation with
// real intent, same "the whole page depends on the URL" Suspense shape as
// reset-password/page.tsx.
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

  return (
    <>
      <h1 className="t-h2">{t("linkAccountTitle")}</h1>
      <p className="t-body text-muted-foreground">{t("linkAccountDescription", { email })}</p>
      <LinkAccountForm
        email={email}
        labels={{
          passwordLabel: f("passwordLabel"),
          linking: f("linking"),
          linkAccountAndSignIn: f("linkAccountAndSignIn"),
        }}
      />
    </>
  );
}
