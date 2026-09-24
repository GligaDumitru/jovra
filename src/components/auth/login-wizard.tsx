"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { githubSignInAction, loginAction, requestLoginLinkAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMessage } from "@/lib/i18n/format";
import {
  type LoginInput,
  loginSchema,
  type RequestLoginLinkInput,
  requestLoginLinkSchema,
} from "@/lib/validations/auth";

type Step = "start" | "link-sent" | "password";

// Resolved server-side (getTranslations("LoginWizard")/getTranslations
// ("Auth")) and passed down — see src/lib/i18n/format.ts's own comment for
// why this app prop-drills translated strings into client forms instead of
// a context provider. linkSentMessage keeps its {email} placeholder raw
// (only known client-side) and gets formatMessage()'d at render.
export type LoginWizardLabels = {
  emailLabel: string;
  next: string;
  or: string;
  continueWithGithub: string;
  sendingLink: string;
  passwordLabel: string;
  signingIn: string;
  signIn: string;
  back: string;
  linkSentTitle: string;
  linkSentMessage: string;
  usePasswordInstead: string;
  forgotPassword: string;
  noAccount: string;
  registerLink: string;
};

// email (or GitHub) first, then either a magic link or a password, each its
// own small step — rather than one form with every field visible at once.
// Entering an email skips straight to sending the link (no "pick a method"
// step): landing on the check-your-inbox screen with a "use password
// instead" fallback for the rare case a link never arrives. Each step is
// its own react-hook-form instance against its own schema (src/lib/
// validations/auth.ts), same shared client+server validation pattern every
// other auth form in this file's siblings already uses; only the step
// state itself (which view, and the email carried between them) lives
// outside RHF.
export function LoginWizard({ labels }: { labels: LoginWizardLabels }) {
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");

  if (step === "start") {
    return (
      <StartStep
        labels={labels}
        onLinkSent={(nextEmail) => {
          setEmail(nextEmail);
          setStep("link-sent");
        }}
      />
    );
  }

  if (step === "link-sent") {
    return <LinkSentStep labels={labels} email={email} onUsePassword={() => setStep("password")} />;
  }

  return <PasswordStep labels={labels} email={email} onBack={() => setStep("start")} />;
}

function StartStep({
  labels,
  onLinkSent,
}: {
  labels: LoginWizardLabels;
  onLinkSent: (email: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RequestLoginLinkInput>({
    resolver: zodResolver(requestLoginLinkSchema),
    mode: "onTouched",
  });

  async function onSubmit(data: RequestLoginLinkInput) {
    setError(null);
    const result = await requestLoginLinkAction(data);
    if (result?.error) {
      setError(result.error);
      return;
    }
    onLinkSent(data.email);
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex w-full flex-col gap-4">
        <div className="flex flex-col gap-1.5 text-left">
          <Label htmlFor="email">{labels.emailLabel}</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            {...register("email")}
          />
          {errors.email && (
            <p id="email-error" className="t-body text-destructive">
              {errors.email.message}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" aria-live="polite" className="t-body text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? labels.sendingLink : labels.next}
        </Button>
      </form>
      <div className="flex w-full items-center gap-3 text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <span className="t-body">{labels.or}</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <form action={githubSignInAction.bind(null, "/")} className="w-full">
        <Button type="submit" variant="outline" className="w-full">
          {labels.continueWithGithub}
        </Button>
      </form>
      <p className="t-body text-muted-foreground">
        {labels.noAccount}{" "}
        <Link
          href="/register"
          className="text-foreground underline underline-offset-4 hover:text-primary"
        >
          {labels.registerLink}
        </Link>
      </p>
    </div>
  );
}

function LinkSentStep({
  labels,
  email,
  onUsePassword,
}: {
  labels: LoginWizardLabels;
  email: string;
  onUsePassword: () => void;
}) {
  return (
    <div className="flex w-full flex-col gap-4 text-left">
      <h2 className="t-h3">{labels.linkSentTitle}</h2>
      <p className="t-body text-muted-foreground">
        {formatMessage(labels.linkSentMessage, { email })}
      </p>
      <button
        type="button"
        onClick={onUsePassword}
        className="t-body self-start text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        {labels.usePasswordInstead}
      </button>
    </div>
  );
}

function PasswordStep({
  labels,
  email,
  onBack,
}: {
  labels: LoginWizardLabels;
  email: string;
  onBack: () => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    defaultValues: { email },
  });

  async function onSubmit(data: LoginInput) {
    setServerError(null);
    const result = await loginAction(data);
    if (result?.error) {
      setServerError(result.error);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex w-full flex-col gap-4">
      <input type="hidden" {...register("email")} />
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
        {isSubmitting ? labels.signingIn : labels.signIn}
      </Button>
      <Link
        href="/forgot-password"
        className="t-body text-center text-muted-foreground hover:text-foreground"
      >
        {labels.forgotPassword}
      </Link>
      <Button type="button" variant="ghost" onClick={onBack}>
        {labels.back}
      </Button>
    </form>
  );
}
