"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";

import { savePersonalDetailsAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { fieldClass, textareaClass } from "@/components/builder/field-styles";
import { useAutosave } from "@/lib/resume/use-autosave";
import { type PersonalDetailsInput, personalDetailsSchema } from "@/lib/validations/resume";

export function PersonalDetailsForm({
  defaultValues,
  onValuesChange,
}: {
  defaultValues: PersonalDetailsInput;
  onValuesChange: (value: PersonalDetailsInput) => void;
}) {
  const {
    register,
    watch,
    formState: { errors },
  } = useForm<PersonalDetailsInput>({
    resolver: zodResolver(personalDetailsSchema),
    defaultValues,
    mode: "onTouched",
  });

  const values = watch();
  const status = useAutosave(values, savePersonalDetailsAction);

  useEffect(() => {
    onValuesChange(values);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(values)]);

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
          className={textareaClass}
        />
        {errors.summary && (
          <p id="summary-error" className="text-sm text-destructive">
            {errors.summary.message}
          </p>
        )}
      </div>
      <AutosaveStatusLabel status={status} />
    </div>
  );
}
