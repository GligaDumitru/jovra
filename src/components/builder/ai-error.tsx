import Link from "next/link";
import type { ComponentProps } from "react";

import type { AiResult } from "@/app/actions/ai";
import { cn } from "@/lib/utils";

// What an AI tool shows when its action refuses or fails (spec 0007,
// AC-1). A signed out visitor's message is a link to sign in; no callback
// is needed, since the anon draft is claimed on sign in.
export type AiError = { message: string; signIn: boolean };

export function toAiError(result: AiResult<unknown>): AiError | null {
  return result.error ? { message: result.error, signIn: result.signIn === true } : null;
}

export function AiErrorMessage({
  error,
  className,
  ...props
}: { error: AiError } & Omit<ComponentProps<"p">, "children">) {
  return (
    <p className={cn("text-destructive", className)} {...props}>
      {error.signIn ? (
        <Link href="/login" className="underline underline-offset-4">
          {error.message}
        </Link>
      ) : (
        error.message
      )}
    </p>
  );
}
