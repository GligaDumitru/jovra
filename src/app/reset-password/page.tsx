import type { Metadata } from "next";
import { Suspense } from "react";

import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata: Metadata = { title: "Reset password" };

type ResetPasswordSearchParams = Promise<{ token?: string }>;

// The whole page depends on the URL's token, so it's all inside the
// Suspense boundary — only the outer <main> chrome joins the static shell.
export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: ResetPasswordSearchParams;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12">
      <Suspense
        fallback={<div className="h-40 w-full max-w-sm animate-pulse rounded-lg bg-muted/50" />}
      >
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ResetPasswordContent({ searchParams }: { searchParams: ResetPasswordSearchParams }) {
  const { token } = await searchParams;

  if (!token) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Invalid reset link</h1>
        <p className="text-sm text-muted-foreground">
          This password reset link is missing its token.
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <ResetPasswordForm token={token} />
    </>
  );
}
