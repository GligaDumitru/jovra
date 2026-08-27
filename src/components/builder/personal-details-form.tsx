"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { savePersonalDetailsAction } from "@/app/actions/resume";
import { type PersonalDetailsInput, personalDetailsSchema } from "@/lib/validations/resume";

const AUTOSAVE_DELAY_MS = 800;

const fieldClass =
  "h-9 rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function PersonalDetailsForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: PersonalDetailsInput;
  onValuesChange: (value: PersonalDetailsInput) => void;
}) {
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const {
    register,
    watch,
    formState: { errors },
  } = useForm<PersonalDetailsInput>({
    resolver: zodResolver(personalDetailsSchema),
    defaultValues,
    mode: "onTouched",
  });

  const saveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const subscription = watch((values) => {
      const parsed = personalDetailsSchema.safeParse(values);
      if (!parsed.success) {
        return;
      }

      onValuesChange(parsed.data);

      if (saveTimeout.current) {
        clearTimeout(saveTimeout.current);
      }
      setStatus("saving");
      saveTimeout.current = setTimeout(async () => {
        const result = await savePersonalDetailsAction(parsed.data);
        setStatus(result?.error ? "error" : "saved");
      }, AUTOSAVE_DELAY_MS);
    });

    return () => subscription.unsubscribe();
  }, [watch, onValuesChange]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="fullName" className="text-sm font-medium">
          Full name
        </label>
        <input
          id="fullName"
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? "fullName-error" : undefined}
          {...register("fullName")}
          className={fieldClass}
        />
        {errors.fullName && (
          <p id="fullName-error" className="text-sm text-destructive">
            {errors.fullName.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="headline" className="text-sm font-medium">
          Headline
        </label>
        <input
          id="headline"
          placeholder="e.g. Senior Frontend Engineer"
          aria-invalid={!!errors.headline}
          aria-describedby={errors.headline ? "headline-error" : undefined}
          {...register("headline")}
          className={fieldClass}
        />
        {errors.headline && (
          <p id="headline-error" className="text-sm text-destructive">
            {errors.headline.message}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            {...register("email")}
            className={fieldClass}
          />
          {errors.email && (
            <p id="email-error" className="text-sm text-destructive">
              {errors.email.message}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="phone" className="text-sm font-medium">
            Phone
          </label>
          <input
            id="phone"
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? "phone-error" : undefined}
            {...register("phone")}
            className={fieldClass}
          />
          {errors.phone && (
            <p id="phone-error" className="text-sm text-destructive">
              {errors.phone.message}
            </p>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="location" className="text-sm font-medium">
            Location
          </label>
          <input
            id="location"
            aria-invalid={!!errors.location}
            aria-describedby={errors.location ? "location-error" : undefined}
            {...register("location")}
            className={fieldClass}
          />
          {errors.location && (
            <p id="location-error" className="text-sm text-destructive">
              {errors.location.message}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="website" className="text-sm font-medium">
            Website
          </label>
          <input
            id="website"
            aria-invalid={!!errors.website}
            aria-describedby={errors.website ? "website-error" : undefined}
            {...register("website")}
            className={fieldClass}
          />
          {errors.website && (
            <p id="website-error" className="text-sm text-destructive">
              {errors.website.message}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="summary" className="text-sm font-medium">
          Summary
        </label>
        <textarea
          id="summary"
          rows={5}
          aria-invalid={!!errors.summary}
          aria-describedby={errors.summary ? "summary-error" : undefined}
          {...register("summary")}
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {errors.summary && (
          <p id="summary-error" className="text-sm text-destructive">
            {errors.summary.message}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {status === "saving" && "Saving…"}
        {status === "saved" && "Saved"}
        {status === "error" && "Couldn't save — retrying on your next change"}
      </p>
    </div>
  );
}
