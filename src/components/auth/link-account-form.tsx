"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { linkGithubAccountAction } from "@/app/actions/auth";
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
};

// Reached only via src/auth.ts's signIn callback redirecting here instead
// of silently linking a GitHub sign-in to an existing email+password
// account — this proves the existing account's password before the link
// (src/lib/auth/service.ts's linkGithubAccount) actually happens.
export function LinkAccountForm({
  email,
  labels,
}: {
  email: string;
  labels: LinkAccountFormLabels;
}) {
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
