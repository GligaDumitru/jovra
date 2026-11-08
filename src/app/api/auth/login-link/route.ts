import { AuthError } from "next-auth";
import { NextResponse } from "next/server";

import { signIn } from "@/auth";
import { consumeRateLimitForCaller, rateLimitResponse } from "@/lib/rate-limit";

// Magic-link sign-in — reached by clicking the emailed link, so this is a
// GET a browser navigates to directly, not a Server Action a form submits.
// Same AuthError-vs-redirect handling as the other signIn() call sites in
// app/actions/auth.ts: a successful signIn() throws Next.js's internal
// redirect signal, which must propagate past this catch, not be caught.
export async function GET(request: Request) {
  // Reserved up front — see src/auth.ts. There is no refund on the happy
  // path here: a successful signIn throws Next's redirect signal, which
  // must propagate rather than be caught, so there is no point after it
  // at which this handler still runs. A magic link is single-use and
  // arrives by mail, so a user cannot reach this often enough to matter.
  const budget = await consumeRateLimitForCaller("auth-attempt");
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
      redirectUrl.searchParams.set("error", "invalid_token");
      return NextResponse.redirect(redirectUrl);
    }
    throw error;
  }
}
