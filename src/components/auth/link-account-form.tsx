"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { linkGithubAccountAction, requestLoginLinkAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { linkGithubAccountSchema } from "@/lib/validations/auth";

const linkAccountFormSchema = linkGithubAccountSchema.omit({ email: true });
type LinkAccountFormInput = { password: string };

export type LinkAccountFormLabels = {
  passwordLabel: string;
  linking: string;
  linkAccountAndSignIn: string;
  sendConfirmationLink: string;
  sending: string;
  confirmationSent: string;
};

// Reached only via auth.ts's signIn callback redirecting here instead of
// silently linking a GitHub sign-in to an existing account. A password
// account proves ownership with its password (below); a passwordless
// account (magic-link/onboarding-claim in origin) has none, so it proves
// ownership the same way its own sign-in already does — clicking an
// emailed link. verifyLoginLinkToken (lib/auth/service.ts) completes the
// pending GitHub link as part of that same click, once the account is
// confirmed to be theirs.
export function LinkAccountForm({
  email,
  hasPassword,
  labels,
}: {
  email: string;
  hasPassword: boolean;
  labels: LinkAccountFormLabels;
}) {
  if (!hasPassword) {
    return <NoPasswordLinkForm email={email} labels={labels} />;
  }

  return <PasswordLinkForm email={email} labels={labels} />;
}

function NoPasswordLinkForm({ email, labels }: { email: string; labels: LinkAccountFormLabels }) {
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);

  async function handleSend() {
    setSending(true);
    await requestLoginLinkAction({ email });
    setSending(false);
    setSent(true);
  }

  if (sent) {
    return (
      <p aria-live="polite" className="t-body text-muted-foreground">
        {labels.confirmationSent}
      </p>
    );
  }

  return (
    <Button type="button" onClick={handleSend} disabled={sending}>
      {sending ? labels.sending : labels.sendConfirmationLink}
    </Button>
  );
}

function PasswordLinkForm({ email, labels }: { email: string; labels: LinkAccountFormLabels }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LinkAccountFormInput>({
    resolver: zodResolver(linkAccountFormSchema),
    mode: "onTouched",
  });

  async function onSubmit(data: LinkAccountFormInput) {
    setServerError(null);
    const result = await linkGithubAccountAction({ email, password: data.password });
    if (result?.error) {
      setServerError(result.error);
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex w-full max-w-sm flex-col gap-4"
    >
      <div className="flex flex-col gap-1.5 text-left">
        <Label htmlFor="password">{labels.passwordLabel}</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "password-error" : undefined}
          {...register("password")}
        />
        {errors.password && (
          <p id="password-error" className="t-body text-destructive">
            {errors.password.message}
          </p>
        )}
      </div>
      {serverError && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {serverError}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? labels.linking : labels.linkAccountAndSignIn}
      </Button>
    </form>
  );
}
