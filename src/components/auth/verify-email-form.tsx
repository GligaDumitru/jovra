"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { verifyEmailAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";

import { useUrlToken } from "./use-url-token";

export type VerifyEmailLabels = {
  confirm: string;
  confirming: string;
  failed: string;
};

// The emailed verification link lands here instead of verifying as it is
// opened. Mail scanners open links too, and one of them doing so must not
// activate an account that a stranger registered with someone else's address.
export function VerifyEmailForm({
  token: tokenFromUrl,
  labels,
}: {
  token: string;
  labels: VerifyEmailLabels;
}) {
  const token = useUrlToken(tokenFromUrl);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function verify() {
    startTransition(async () => {
      setError(null);
      try {
        const result = await verifyEmailAction({ token });
        if (result?.error) {
          setError(result.error);
          return;
        }
      } catch {
        setError(labels.failed);
        return;
      }
      router.replace("/login?verified=1");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Button type="button" onClick={verify} disabled={isPending}>
        {isPending ? labels.confirming : labels.confirm}
      </Button>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
