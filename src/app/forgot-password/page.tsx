import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">
        Reset your password
      </h1>
      <p className="max-w-sm text-center text-sm text-muted-foreground">
        Enter the email on your account and we&apos;ll send a link to reset your
        password.
      </p>
      <ForgotPasswordForm />
    </main>
  );
}
