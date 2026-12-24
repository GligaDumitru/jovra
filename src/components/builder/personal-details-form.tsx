"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { memo, useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { savePersonalDetailsAction } from "@/app/actions/resume";
import { CharacterCounter } from "@/components/builder/character-counter";
import { FieldLabel } from "@/components/builder/field-label";
import { PhoneInput } from "@/components/builder/phone-input";
import { PhotoField } from "@/components/builder/photo-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type ValidationLabels, fieldError } from "@/lib/i18n/field-error";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { getLocaleVisibilityDefaults } from "@/lib/resume/locale-visibility";
import { getSummaryExamples } from "@/lib/resume/phrase-library";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import {
  type PersonalDetailsInput,
  SOFT_TEXT_LIMIT,
  TARGET_LOCALES,
  personalDetailsSchema,
} from "@/lib/validations/resume";
import type { UploadLabels } from "@/lib/validations/upload";

// Country names in the reader's language. `UK` is stored for history; its
// region code is `GB`.
function countryName(locale: string, country: (typeof TARGET_LOCALES)[number]) {
  return (
    new Intl.DisplayNames([locale], { type: "region" }).of(country === "UK" ? "GB" : country) ??
    country
  );
}

// Memoised so a keystroke in another section skips this one (spec 0010, AC-11).
export const PersonalDetailsForm = memo(function PersonalDetailsForm({
  defaultValues,
  onValuesChange,
  uploadLabels,
  validationLabels,
}: {
  defaultValues: PersonalDetailsInput;
  onValuesChange: (value: PersonalDetailsInput) => void;
  uploadLabels: UploadLabels;
  validationLabels: ValidationLabels;
}) {
  const t = useUiText("Builder.personal");
  const f = useUiText("Builder.form");
  const {
    register,
    watch,
    setValue,
    control,
    formState: { errors },
  } = useForm<PersonalDetailsInput>({
    resolver: zodResolver(personalDetailsSchema),
    defaultValues,
    mode: "onTouched",
  });

  const values = watch();
  const resumeId = useResumeId();
  useAutosave(values, (value, expectedUpdatedAt) =>
    savePersonalDetailsAction(value, resumeId, expectedUpdatedAt),
  );

  useEffect(() => {
    onValuesChange(values);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(values)]);

  // Static phrase library, distinct from AI rewrite (which needs existing
  // text): targets the blank-page case, insert an example then edit it.
  // Cycles on repeated clicks; never auto-applied, only on explicit click.
  const [exampleIndex, setExampleIndex] = useState(0);
  function insertSummaryExample() {
    const examples = getSummaryExamples(values.headline);
    const next = exampleIndex % examples.length;
    setValue("summary", examples[next], { shouldDirty: true });
    setExampleIndex(next + 1);
  }

  // Re-applies the target locale's suggested visibility defaults on every
  // change — simpler than tracking a separate "user overrode this" state,
  // and still fully overridable afterward via the checkboxes below.
  function handleLocaleChange(locale: PersonalDetailsInput["locale"]) {
    setValue("locale", locale, { shouldDirty: true });
    const defaults = getLocaleVisibilityDefaults(locale);
    setValue("showDateOfBirth", defaults.showDateOfBirth, { shouldDirty: true });
    setValue("showMaritalStatus", defaults.showMaritalStatus, { shouldDirty: true });
    setValue("showPhoto", defaults.showPhoto, { shouldDirty: true });
  }

  return (
    <div className="flex flex-col gap-4">
      <PhotoField
        uploadLabels={uploadLabels}
        value={values.photo}
        onChange={(photo) => {
          setValue("photo", photo, { shouldDirty: true });
          // A successful upload is a deliberate action — always wins over
          // whatever showPhoto was, unlike the ambiguous locale-suggested
          // default. Removing the photo leaves showPhoto untouched; it's
          // moot with no photo to show.
          if (photo) {
            setValue("showPhoto", true, { shouldDirty: true });
          }
        }}
      />
      {/* Only meaningful once a photo exists. Same locale-suggested,
      always-overridable pattern as showDateOfBirth/showMaritalStatus below. */}
      {values.photo?.url && (
        <Controller
          control={control}
          name="showPhoto"
          render={({ field }) => (
            <Label className="t-body gap-2 font-normal">
              <Checkbox checked={field.value} onCheckedChange={field.onChange} />
              {t("showPhoto")}
            </Label>
          )}
        />
      )}
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="fullName">{t("fullName")}</FieldLabel>
        <Input
          id="fullName"
          autoComplete="name"
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? "fullName-error" : undefined}
          defaultValue={defaultValues.fullName}
          {...register("fullName")}
        />
        {errors.fullName && (
          <p id="fullName-error" className="t-body text-destructive">
            {fieldError(validationLabels, errors.fullName.message)}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="headline">{t("headline")}</FieldLabel>
        <Input
          id="headline"
          placeholder={t("headlinePlaceholder")}
          aria-invalid={!!errors.headline}
          aria-describedby={errors.headline ? "headline-error" : undefined}
          defaultValue={defaultValues.headline}
          {...register("headline")}
        />
        {errors.headline && (
          <p id="headline-error" className="t-body text-destructive">
            {fieldError(validationLabels, errors.headline.message)}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            defaultValue={defaultValues.email}
            {...register("email")}
          />
          {errors.email && (
            <p id="email-error" className="t-body text-destructive">
              {fieldError(validationLabels, errors.email.message)}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="phone">{t("phone")}</FieldLabel>
          <PhoneInput
            phone={values.phone}
            phoneCountry={values.phoneCountry}
            onChange={({ phone, phoneCountry }) => {
              setValue("phone", phone, { shouldDirty: true });
              setValue("phoneCountry", phoneCountry, { shouldDirty: true });
            }}
            invalid={!!errors.phone}
            describedBy={errors.phone ? "phone-error" : undefined}
          />
          {errors.phone && (
            <p id="phone-error" className="t-body text-destructive">
              {fieldError(validationLabels, errors.phone.message)}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="location">{t("location")}</FieldLabel>
        <Input
          id="location"
          aria-invalid={!!errors.location}
          aria-describedby={errors.location ? "location-error" : undefined}
          defaultValue={defaultValues.location}
          {...register("location")}
        />
        {errors.location && (
          <p id="location-error" className="t-body text-destructive">
            {fieldError(validationLabels, errors.location.message)}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="nationality">{t("nationality")}</FieldLabel>
        <Input
          id="nationality"
          aria-invalid={!!errors.nationality}
          aria-describedby={errors.nationality ? "nationality-error" : undefined}
          defaultValue={defaultValues.nationality}
          {...register("nationality")}
        />
        {errors.nationality && (
          <p id="nationality-error" className="t-body text-destructive">
            {fieldError(validationLabels, errors.nationality.message)}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="locale">{t("targetCountry")}</FieldLabel>
        <Controller
          control={control}
          name="locale"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(next) => handleLocaleChange(next as PersonalDetailsInput["locale"])}
            >
              <SelectTrigger id="locale" className="w-full">
                <SelectValue placeholder={t("notSet")}>
                  {(value: PersonalDetailsInput["locale"]) =>
                    value ? countryName(t.locale, value) : t("notSet")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TARGET_LOCALES.map((locale) => (
                  <SelectItem key={locale} value={locale}>
                    {countryName(t.locale, locale)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        <p className="t-caption text-muted-foreground">{t("targetCountryHint")}</p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="dateOfBirth">{t("dateOfBirth")}</FieldLabel>
          <Input
            id="dateOfBirth"
            type="date"
            defaultValue={defaultValues.dateOfBirth}
            {...register("dateOfBirth")}
          />
          <Controller
            control={control}
            name="showDateOfBirth"
            render={({ field }) => (
              <Label className="t-body gap-2 font-normal">
                <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                {f("showOnResume")}
              </Label>
            )}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="maritalStatus">{t("maritalStatus")}</FieldLabel>
          <Input
            id="maritalStatus"
            defaultValue={defaultValues.maritalStatus}
            {...register("maritalStatus")}
          />
          <Controller
            control={control}
            name="showMaritalStatus"
            render={({ field }) => (
              <Label className="t-body gap-2 font-normal">
                <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                {f("showOnResume")}
              </Label>
            )}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <FieldLabel htmlFor="summary">{t("summary")}</FieldLabel>
          <Button type="button" variant="ghost" size="sm" onClick={insertSummaryExample}>
            {f("insertExample")}
          </Button>
        </div>
        <Textarea
          id="summary"
          rows={5}
          defaultValue={defaultValues.summary}
          {...register("summary")}
        />
        <CharacterCounter value={watch("summary")} max={SOFT_TEXT_LIMIT} />
      </div>
    </div>
  );
});
