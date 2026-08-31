"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { forgotPasswordAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type ForgotPasswordInput, forgotPasswordSchema } from "@/lib/validations/auth";

export type ForgotPasswordFormLabels = {
  emailLabel: string;
  sending: string;
  sendResetLink: string;
};

export function ForgotPasswordForm({ labels }: { labels: ForgotPasswordFormLabels }) {
  const [message, setMessage] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onTouched",
  });

  async function onSubmit(data: ForgotPasswordInput) {
    setServerError(null);
    setMessage(null);
    const result = await forgotPasswordAction(data);
    if (result?.error) {
      setServerError(result.error);
    } else if (result?.message) {
      setMessage(result.message);
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex w-full max-w-sm flex-col gap-4"
    >
      <div className="flex flex-col gap-1.5">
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
      {serverError && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {serverError}
        </p>
      )}
      {message && (
        <p aria-live="polite" className="t-body text-muted-foreground">
          {message}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? labels.sending : labels.sendResetLink}
      </Button>
    </form>
  );
}
