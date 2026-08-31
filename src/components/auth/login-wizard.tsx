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

// Disney/streaming-style sign-in: email (or GitHub) first, then a choice
// between a mailed 6-digit code and a password, each its own small step —
// rather than one form with every field visible at once. Each step is its
// own react-hook-form instance against its own schema (src/lib/validations/
// auth.ts), same shared client+server validation pattern every other auth
// form in this file's siblings already uses; only the step state itself
// (which view, and the email carried between them) lives outside RHF.
export function LoginWizard() {
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");

  if (step === "start") {
    return (
      <StartStep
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
        email={email}
        onEdit={() => setStep("start")}
        onChoosePassword={() => setStep("password")}
        onCodeSent={() => setStep("code")}
      />
    );
  }

  if (step === "password") {
    return <PasswordStep email={email} onBack={() => setStep("method")} />;
  }

  return <CodeStep email={email} onBack={() => setStep("method")} />;
}

function StartStep({ onNext }: { onNext: (email: string) => void }) {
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
          <Label htmlFor="email">Email</Label>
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
        <Button type="submit">Next</Button>
      </form>
      <div className="flex w-full items-center gap-3 text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <span className="t-body">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <form action={githubSignInAction} className="w-full">
        <Button type="submit" variant="outline" className="w-full">
          Continue with GitHub
        </Button>
      </form>
    </div>
  );
}

function MethodStep({
  email,
  onEdit,
  onChoosePassword,
  onCodeSent,
}: {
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
          Edit
        </button>
      </p>
      {error && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {error}
        </p>
      )}
      <Button type="button" onClick={sendCode} disabled={sending}>
        {sending ? "Sending…" : "Send email code"}
      </Button>
      <Button type="button" variant="outline" onClick={onChoosePassword}>
        Use password instead
      </Button>
    </div>
  );
}

function PasswordStep({ email, onBack }: { email: string; onBack: () => void }) {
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
        <Label htmlFor="password">Password</Label>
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
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>
      <Button type="button" variant="ghost" onClick={onBack}>
        Back
      </Button>
    </form>
  );
}

function CodeStep({ email, onBack }: { email: string; onBack: () => void }) {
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
      <p className="t-body text-muted-foreground">We emailed a 6-digit code to {email}.</p>
      <div className="flex flex-col gap-1.5 text-left">
        <Label htmlFor="code">Code</Label>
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
        {isSubmitting ? "Verifying…" : "Verify"}
      </Button>
      <button
        type="button"
        onClick={resend}
        disabled={resendCooldown > 0}
        className="t-body text-muted-foreground underline underline-offset-4 disabled:opacity-50"
      >
        {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : "Resend code"}
      </button>
      <Button type="button" variant="ghost" onClick={onBack}>
        Back
      </Button>
    </form>
  );
}
