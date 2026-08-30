import type { Metadata } from "next";

import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <h1 className="text-[22px] font-bold">Reset your password</h1>
      <p className="text-[13px] text-muted-foreground">
        Enter the email on your account and we&apos;ll send a link to reset your password.
      </p>
      <ForgotPasswordForm />
    </AuthShell>
  );
}
