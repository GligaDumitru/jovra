import { AuthError } from "next-auth";
import { NextResponse } from "next/server";

import { signIn } from "@/auth";
import {
  consumeRateLimitForCaller,
  peekRateLimitForCaller,
  rateLimitResponse,
} from "@/lib/rate-limit";

// Magic-link sign-in — reached by clicking the emailed link, so this is a
// GET a browser navigates to directly, not a Server Action a form submits.
// Same AuthError-vs-redirect handling as the other signIn() call sites in
// app/actions/auth.ts: a successful signIn() throws Next.js's internal
// redirect signal, which must propagate past this catch, not be caught.
export async function GET(request: Request) {
  // Only a failed attempt costs budget — see src/auth.ts for why.
  const budget = await peekRateLimitForCaller("auth-attempt");
  if (!budget.allowed) {
    return rateLimitResponse(budget);
  }

  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const redirectUrl = new URL("/login", url);

  if (!token) {
    redirectUrl.searchParams.set("error", "missing_token");
    return NextResponse.redirect(redirectUrl);
  }

  try {
    await signIn("login-link", { token, redirectTo: "/" });
  } catch (error) {
    if (error instanceof AuthError) {
      await consumeRateLimitForCaller("auth-attempt");
      redirectUrl.searchParams.set("error", "invalid_token");
      return NextResponse.redirect(redirectUrl);
    }
    throw error;
  }
}
