"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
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

const LOCALE_LABELS: Record<(typeof TARGET_LOCALES)[number], string> = {
  US: "United States",
  UK: "United Kingdom",
  CA: "Canada",
  DE: "Germany",
  AT: "Austria",
  CH: "Switzerland",
  FR: "France",
};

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

  // Static phrase library (PRD §3.8/§8.5/§17.8) — distinct from the AI
  // rewrite feature, which needs existing text to work with. This one
  // targets the blank-page case: insert an example, then edit it, rather
  // than write from nothing. Cycles to the next example on repeated clicks
  // (there's only ever one summary example per category right now, so this
  // mostly matters once the library grows) — never auto-applied, only ever
  // on explicit click.
  const [exampleIndex, setExampleIndex] = useState(0);
  function insertSummaryExample() {
    const examples = getSummaryExamples(values.headline);
    const next = exampleIndex % examples.length;
    setValue("summary", examples[next], { shouldDirty: true });
    setExampleIndex(next + 1);
  }

  // Re-applies the target locale's suggested visibility defaults every time
  // it changes (PRD §5.4/§8.8) — simpler than tracking "has the user
  // manually overridden this field" as separate state, and still fully
  // overridable afterward via the checkboxes below; changing locale again
  // later just re-suggests, it never locks a choice in.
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
        value={values.photo}
        onChange={(photo) => {
          setValue("photo", photo, { shouldDirty: true });
          // A successful upload is a deliberate, effortful action (crop,
          // confirm) someone takes specifically because they want a photo
          // on their resume right now — unlike the locale-suggested
          // default below (which exists for the *unset*, ambiguous case),
          // there's nothing ambiguous about intent here, so this always
          // wins over whatever showPhoto happened to be. Removing the
          // photo (photo === null) leaves showPhoto untouched — it's moot
          // either way once there's no photo to show.
          if (photo) {
            setValue("showPhoto", true, { shouldDirty: true });
          }
        }}
      />
      {/* Only meaningful once a photo actually exists — toggling visibility
      of a photo that isn't there yet has nothing to show or hide. Same
      locale-suggested, always-overridable pattern as showDateOfBirth/
      showMaritalStatus below (PRD §5.4/§8.8). */}
      {values.photo?.url && (
        <Controller
          control={control}
          name="showPhoto"
          render={({ field }) => (
            <Label className="t-body gap-2 font-normal">
              <Checkbox checked={field.value} onCheckedChange={field.onChange} />
              Show photo on resume
            </Label>
          )}
        />
      )}
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="fullName">Full name</FieldLabel>
        <Input
          id="fullName"
          autoComplete="name"
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? "fullName-error" : undefined}
          {...register("fullName")}
        />
        {errors.fullName && (
          <p id="fullName-error" className="t-body text-destructive">
            {errors.fullName.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="headline">Headline</FieldLabel>
        <Input
          id="headline"
          placeholder="e.g. Senior Frontend Engineer…"
          aria-invalid={!!errors.headline}
          aria-describedby={errors.headline ? "headline-error" : undefined}
          {...register("headline")}
        />
        {errors.headline && (
          <p id="headline-error" className="t-body text-destructive">
            {errors.headline.message}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="email"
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
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="phone">Phone</FieldLabel>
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
              {errors.phone.message}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="location">Location</FieldLabel>
        <Input
          id="location"
          aria-invalid={!!errors.location}
          aria-describedby={errors.location ? "location-error" : undefined}
          {...register("location")}
        />
        {errors.location && (
          <p id="location-error" className="t-body text-destructive">
            {errors.location.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="nationality">Nationality</FieldLabel>
        <Input
          id="nationality"
          aria-invalid={!!errors.nationality}
          aria-describedby={errors.nationality ? "nationality-error" : undefined}
          {...register("nationality")}
        />
        {errors.nationality && (
          <p id="nationality-error" className="t-body text-destructive">
            {errors.nationality.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="locale">Target country</FieldLabel>
        <Controller
          control={control}
          name="locale"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(next) => handleLocaleChange(next as PersonalDetailsInput["locale"])}
            >
              <SelectTrigger id="locale" className="w-full">
                <SelectValue placeholder="Not set">
                  {(value: PersonalDetailsInput["locale"]) =>
                    value ? LOCALE_LABELS[value] : "Not set"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TARGET_LOCALES.map((locale) => (
                  <SelectItem key={locale} value={locale}>
                    {LOCALE_LABELS[locale]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        <p className="t-caption text-muted-foreground">
          Suggests whether date of birth / marital status / photo show on your resume by default —
          hiring norms vary by country. Always overridable, either way.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="dateOfBirth">Date of birth</FieldLabel>
          <Input id="dateOfBirth" type="date" {...register("dateOfBirth")} />
          <Controller
            control={control}
            name="showDateOfBirth"
            render={({ field }) => (
              <Label className="t-body gap-2 font-normal">
                <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                Show on resume
              </Label>
            )}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <FieldLabel htmlFor="maritalStatus">Marital status</FieldLabel>
          <Input id="maritalStatus" {...register("maritalStatus")} />
          <Controller
            control={control}
            name="showMaritalStatus"
            render={({ field }) => (
              <Label className="t-body gap-2 font-normal">
                <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                Show on resume
              </Label>
            )}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <FieldLabel htmlFor="summary">Summary</FieldLabel>
          <Button type="button" variant="ghost" size="sm" onClick={insertSummaryExample}>
            Insert example
          </Button>
        </div>
        <Textarea id="summary" rows={5} {...register("summary")} />
        <CharacterCounter value={watch("summary")} max={SOFT_TEXT_LIMIT} />
      </div>
    </div>
  );
}
