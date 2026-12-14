import { NextResponse } from "next/server";

// Links already sitting in inboxes point here. This used to verify the email
// on GET, so a mail scanner opening the link could activate an account a
// stranger had registered. It now only forwards to the confirmation page; see
// components/auth/verify-email-form.tsx.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");

  const destination = new URL("/verify-email", url);
  if (token) {
    destination.searchParams.set("token", token);
  }

  return NextResponse.redirect(destination);
}
