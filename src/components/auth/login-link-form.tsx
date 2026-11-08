"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { completeLoginLinkAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";

export type LoginLinkLabels = {
  confirm: string;
  signingIn: string;
  invalidToken: string;
};

// The emailed link lands here instead of signing the visitor in as it
// arrives. Two reasons, both about the token sitting in the URL:
//
// A GET that establishes a session is login CSRF — an attacker who can
// make a victim's browser follow a link can sign that victim into an
// account the attacker controls and watch what they do in it. A button
// press cannot be forged the same way.
//
// And the token is in the address bar. The POST this button makes keeps
// it out of the next request's Referer, and the replaceState below takes
// it out of the visible URL and the history entry as soon as the page
// has it in hand — so a shared screenshot, or someone scrolling back
// through history on a shared machine, does not hand over a live
// sign-in token.
export function LoginLinkForm({ token, labels }: { token: string; labels: LoginLinkLabels }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  function signIn() {
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof completeLoginLinkAction>>;
      try {
        result = await completeLoginLinkAction(token);
      } catch {
        // A rejected transition leaves `error` null and re-enables the
        // button with nothing on screen, which reads as a dead control.
        setError(labels.invalidToken);
        return;
      }

      if (result?.error) {
        setError(result.error);
        return;
      }
      // The action signs in without redirecting — a redirect thrown
      // inside a transition is swallowed and leaves the page blank — so
      // the navigation happens here. refresh() so the server components
      // re-render against the new session rather than a cached signed-
      // out shell.
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Button type="button" onClick={signIn} disabled={isPending}>
        {isPending ? labels.signingIn : labels.confirm}
      </Button>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
