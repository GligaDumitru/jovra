import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { LinkAccountForm } from "@/components/auth/link-account-form";
import { LoadingSkeleton } from "@/components/ui/loading";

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
      <Suspense fallback={<LoadingSkeleton className="h-40 w-full" />}>
        <LinkAccountContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function LinkAccountContent({ searchParams }: { searchParams: LinkAccountSearchParams }) {
  const { email } = await searchParams;

  if (!email) {
    return (
      <>
        <h1 className="t-h2">Nothing to link</h1>
        <p className="t-body text-muted-foreground">
          This page is only reached from a GitHub sign-in attempt.{" "}
          <Link href="/login" className="text-foreground underline underline-offset-4">
            Back to sign in
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="t-h2">Link your account</h1>
      <p className="t-body text-muted-foreground">
        An account already exists for {email}. Enter your password to link your GitHub account and
        sign in.
      </p>
      <LinkAccountForm email={email} />
    </>
  );
}
