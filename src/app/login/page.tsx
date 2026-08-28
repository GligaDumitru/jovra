import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { githubSignInAction } from "@/app/actions/auth";
import { LoginForm } from "@/components/auth/login-form";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Sign in" };

type LoginSearchParams = Promise<{
  registered?: string;
  reset?: string;
  verified?: string;
  error?: string;
}>;

// The message strip is the only part of this page that depends on the URL
// (searchParams), so it's the only part in a Suspense boundary — the rest
// of the page (form, GitHub button, footer links) joins the static shell.
export default function LoginPage({ searchParams }: { searchParams: LoginSearchParams }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>

      <Suspense fallback={null}>
        <LoginMessages searchParams={searchParams} />
      </Suspense>

      <LoginForm />

      <form action={githubSignInAction} className="w-full max-w-sm">
        <Button type="submit" variant="outline" className="w-full">
          Continue with GitHub
        </Button>
      </form>

      <div className="flex flex-col items-center gap-1 text-sm text-muted-foreground">
        <Link href="/forgot-password" className="hover:text-foreground">
          Forgot your password?
        </Link>
        <span>
          No account?{" "}
          <Link href="/register" className="text-foreground underline underline-offset-4">
            Register
          </Link>
        </span>
      </div>
    </main>
  );
}

async function LoginMessages({ searchParams }: { searchParams: LoginSearchParams }) {
  const params = await searchParams;

  return (
    <>
      {params.registered && (
        <p className="text-sm text-muted-foreground">
          Account created. Check your email to activate it before signing in.
        </p>
      )}
      {params.reset && (
        <p className="text-sm text-muted-foreground">
          Password reset. Sign in with your new password.
        </p>
      )}
      {params.verified && (
        <p className="text-sm text-muted-foreground">Email verified. Sign in below.</p>
      )}
      {params.error === "invalid_token" && (
        <p className="text-sm text-destructive">That verification link is invalid or expired.</p>
      )}
    </>
  );
}
