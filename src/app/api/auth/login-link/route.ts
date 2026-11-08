import { NextResponse } from "next/server";

// Links already sitting in inboxes point here. This used to sign the
// visitor in on GET, which made it login CSRF: anyone who could get a
// victim's browser to follow a link could sign that victim into an
// account of the attacker's choosing. It now only forwards to the
// confirmation page, where the sign-in happens on a POST the visitor
// pressed — see components/auth/login-link-form.tsx.
//
// Kept rather than deleted because a live magic link has a 10-minute
// window and some of those were already in flight when this shipped.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");

  const destination = new URL("/login-link", url);
  if (token) {
    destination.searchParams.set("token", token);
  }

  return NextResponse.redirect(destination);
}
