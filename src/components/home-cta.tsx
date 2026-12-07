import { HomeCtaButtons } from "@/components/marketing/home-cta-buttons";
import { getSession } from "@/lib/auth/dal";

// Signed-in visitors get the exact same two CTAs as signed-out ones
// (Create my resume / Upload my CV) — no separate "go to your account"
// detour. The only difference is behind the click: signed-in versions
// skip straight to the real work (create/import) instead of routing
// through the anonymous onboarding wizard or the upload dialog's email
// step, since both are already satisfied by the existing session.
//
// Because the markup is identical either way, the session is handed down
// unawaited. Awaiting it here would hold two buttons whose text, size and
// order never change behind a per-request cookie read, and under
// cacheComponents that means a skeleton in the shell and a layout shift
// when the real labels arrive. getSession is cache()-wrapped, so this
// shares the one auth() call HeaderAuthSection already makes.
export function HomeCta() {
  return <HomeCtaButtons sessionPromise={getSession()} />;
}
