"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import {
  githubSignInAction,
  loginAction,
  requestLoginCodeAction,
  verifyLoginCodeAction,
} from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMessage } from "@/lib/i18n/format";
import {
  type LoginInput,
  loginSchema,
  type RequestLoginCodeInput,
  requestLoginCodeSchema,
  type VerifyLoginCodeInput,
  verifyLoginCodeSchema,
} from "@/lib/validations/auth";

type Step = "start" | "method" | "password" | "code";

const RESEND_COOLDOWN_SECONDS = 30;

// Resolved server-side (getTranslations("LoginWizard")) and passed down —
// see src/lib/i18n/format.ts's own comment for why this app prop-drills
// translated strings into client forms instead of a context provider.
// codeSentMessage/resendCodeCooldown keep their {placeholder} raw (email/
// seconds are only known client-side) and get formatMessage()'d at render.
export type LoginWizardLabels = {
  emailLabel: string;
  next: string;
  or: string;
  continueWithGithub: string;
  edit: string;
  sendingCode: string;
  sendEmailCode: string;
  usePasswordInstead: string;
  passwordLabel: string;
  signingIn: string;
  signIn: string;
  back: string;
  codeSentMessage: string;
  codeLabel: string;
  verifying: string;
  verify: string;
  resendCode: string;
  resendCodeCooldown: string;
};

// Disney/streaming-style sign-in: email (or GitHub) first, then a choice
// between a mailed 6-digit code and a password, each its own small step —
// rather than one form with every field visible at once. Each step is its
// own react-hook-form instance against its own schema (src/lib/validations/
// auth.ts), same shared client+server validation pattern every other auth
// form in this file's siblings already uses; only the step state itself
// (which view, and the email carried between them) lives outside RHF.
export function LoginWizard({ labels }: { labels: LoginWizardLabels }) {
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");

  if (step === "start") {
    return (
      <StartStep
        labels={labels}
        onNext={(nextEmail) => {
          setEmail(nextEmail);
          setStep("method");
        }}
      />
    );
  }

  if (step === "method") {
    return (
      <MethodStep
        labels={labels}
        email={email}
        onEdit={() => setStep("start")}
        onChoosePassword={() => setStep("password")}
        onCodeSent={() => setStep("code")}
      />
    );
  }

  if (step === "password") {
    return <PasswordStep labels={labels} email={email} onBack={() => setStep("method")} />;
  }

  return <CodeStep labels={labels} email={email} onBack={() => setStep("method")} />;
}

function StartStep({
  labels,
  onNext,
}: {
  labels: LoginWizardLabels;
  onNext: (email: string) => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RequestLoginCodeInput>({
    resolver: zodResolver(requestLoginCodeSchema),
    mode: "onTouched",
  });

  return (
    <div className="flex w-full flex-col gap-4">
      <form
        onSubmit={handleSubmit((data) => onNext(data.email))}
        noValidate
        className="flex w-full flex-col gap-4"
      >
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
        <Button type="submit">{labels.next}</Button>
      </form>
      <div className="flex w-full items-center gap-3 text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <span className="t-body">{labels.or}</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <form action={githubSignInAction} className="w-full">
        <Button type="submit" variant="outline" className="w-full">
          {labels.continueWithGithub}
        </Button>
      </form>
    </div>
  );
}

function MethodStep({
  labels,
  email,
  onEdit,
  onChoosePassword,
  onCodeSent,
}: {
  labels: LoginWizardLabels;
  email: string;
  onEdit: () => void;
  onChoosePassword: () => void;
  onCodeSent: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setError(null);
    setSending(true);
    const result = await requestLoginCodeAction({ email });
    setSending(false);
    if (result?.error) {
      setError(result.error);
      return;
    }
    onCodeSent();
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <p className="t-body text-muted-foreground">
        {email}{" "}
        <button
          type="button"
          onClick={onEdit}
          className="text-foreground underline underline-offset-4"
        >
          {labels.edit}
        </button>
      </p>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
      <Button type="button" onClick={sendCode} disabled={sending}>
        {sending ? labels.sendingCode : labels.sendEmailCode}
      </Button>
      <Button type="button" variant="outline" onClick={onChoosePassword}>
        {labels.usePasswordInstead}
      </Button>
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
      <Button type="button" variant="ghost" onClick={onBack}>
        {labels.back}
      </Button>
    </form>
  );
}

function CodeStep({
  labels,
  email,
  onBack,
}: {
  labels: LoginWizardLabels;
  email: string;
  onBack: () => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerifyLoginCodeInput>({
    resolver: zodResolver(verifyLoginCodeSchema),
    mode: "onTouched",
    defaultValues: { email },
  });

  async function onSubmit(data: VerifyLoginCodeInput) {
    setServerError(null);
    const result = await verifyLoginCodeAction(data);
    if (result?.error) {
      setServerError(result.error);
    }
  }

  async function resend() {
    if (resendCooldown > 0) {
      return;
    }
    setServerError(null);
    await requestLoginCodeAction({ email });
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    const interval = setInterval(() => {
      setResendCooldown((current) => {
        if (current <= 1) {
          clearInterval(interval);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex w-full flex-col gap-4">
      <input type="hidden" {...register("email")} />
      <p className="t-body text-muted-foreground">
        {formatMessage(labels.codeSentMessage, { email })}
      </p>
      <div className="flex flex-col gap-1.5 text-left">
        <Label htmlFor="code">{labels.codeLabel}</Label>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          aria-invalid={!!errors.code}
          aria-describedby={errors.code ? "code-error" : undefined}
          {...register("code")}
        />
        {errors.code && (
          <p id="code-error" className="t-body text-destructive">
            {errors.code.message}
          </p>
        )}
      </div>
      {serverError && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {serverError}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? labels.verifying : labels.verify}
      </Button>
      <button
        type="button"
        onClick={resend}
        disabled={resendCooldown > 0}
        className="t-body text-muted-foreground underline underline-offset-4 disabled:opacity-50"
      >
        {resendCooldown > 0
          ? formatMessage(labels.resendCodeCooldown, { seconds: resendCooldown })
          : labels.resendCode}
      </button>
      <Button type="button" variant="ghost" onClick={onBack}>
        {labels.back}
      </Button>
    </form>
  );
}
