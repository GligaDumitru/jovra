"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { updateNameAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type UpdateUserInput, updateUserSchema } from "@/lib/validations/auth";

export type AccountNameFormLabels = {
  nameLabel: string;
  save: string;
  saving: string;
  saved: string;
};

export function AccountNameForm({
  initialName,
  labels,
}: {
  initialName: string;
  labels: AccountNameFormLabels;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserSchema),
    mode: "onTouched",
    defaultValues: { name: initialName },
  });

  async function onSubmit(data: UpdateUserInput) {
    setServerError(null);
    setSaved(false);
    const result = await updateNameAction(data);
    if (result?.error) {
      setServerError(result.error);
      return;
    }
    setSaved(true);
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex w-full max-w-sm flex-col gap-1.5"
    >
      <Label htmlFor="account-name">{labels.nameLabel}</Label>
      <div className="flex gap-2">
        <Input
          id="account-name"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "account-name-error" : undefined}
          {...register("name", {
            onChange: () => setSaved(false),
          })}
        />
        <Button type="submit" variant="outline" disabled={isSubmitting || !isDirty}>
          {isSubmitting ? labels.saving : labels.save}
        </Button>
      </div>
      {errors.name && (
        <p id="account-name-error" className="t-body text-destructive">
          {errors.name.message}
        </p>
      )}
      {serverError && (
        <p role="alert" aria-live="polite" className="t-body text-destructive">
          {serverError}
        </p>
      )}
      {saved && !errors.name && (
        <p aria-live="polite" className="t-body text-muted-foreground">
          {labels.saved}
        </p>
      )}
    </form>
  );
}
