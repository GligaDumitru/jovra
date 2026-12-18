"use client";

import { useEffect, useRef } from "react";

import { clearAnonDraftCookie } from "@/app/actions/resume";

// Spec 0009, AC-4. Rendered by a builder page whose load just claimed the
// anon draft for a signed in user: the cookie has done its job, so it is
// cleared once, and later loads skip the claim write. Renders nothing.
// A failure is ignored: the cookie stays and the next load tries again.
export function ClearAnonDraftCookie() {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) {
      return;
    }
    sent.current = true;
    clearAnonDraftCookie().catch(() => {});
  }, []);
  return null;
}
