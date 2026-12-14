"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { unstable_rethrow } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { resetPasswordAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetPasswordSchema } from "@/lib/validations/auth";

import { useUrlToken } from "./use-url-token";

const resetPasswordFormSchema = resetPasswordSchema.omit({ token: true });
type ResetPasswordFormInput = { password: string };

export type ResetPasswordFormLabels = {
  newPasswordLabel: string;
  resetting: string;
  resetPassword: string;
  failed: string;
};

export function ResetPasswordForm({
  token: tokenFromUrl,
  labels,
}: {
  token: string;
  labels: ResetPasswordFormLabels;
}) {
  const token = useUrlToken(tokenFromUrl);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormInput>({
    resolver: zodResolver(resetPasswordFormSchema),
    mode: "onTouched",
  });

  async function onSubmit(data: ResetPasswordFormInput) {
    setServerError(null);
    try {
      const result = await resetPasswordAction({ token, password: data.password });
      if (result?.error) {
        setServerError(result.error);
      }
    } catch (error) {
      // A successful reset redirects, which also arrives here as an error.
      unstable_rethrow(error);
      // The link may be spent by now, so the message offers a new one.
      setServerError(labels.failed);
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex w-full max-w-sm flex-col gap-4"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">{labels.newPasswordLabel}</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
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
        {isSubmitting ? labels.resetting : labels.resetPassword}
      </Button>
    </form>
  );
}
