import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { LoadingSkeleton } from "@/components/ui/loading";

export const metadata: Metadata = { title: "Reset password" };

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
      <Suspense fallback={<LoadingSkeleton className="h-40 w-full" />}>
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function ResetPasswordContent({ searchParams }: { searchParams: ResetPasswordSearchParams }) {
  const { token } = await searchParams;

  if (!token) {
    return (
      <>
        <h1 className="text-[22px] font-bold">Invalid reset link</h1>
        <p className="text-[13px] text-muted-foreground">
          This password reset link is missing its token.
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-[22px] font-bold">Choose a new password</h1>
      <ResetPasswordForm token={token} />
    </>
  );
}
