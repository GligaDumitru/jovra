"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";

import { savePersonalDetailsAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { CharacterCounter } from "@/components/builder/character-counter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getSummaryExamples } from "@/lib/resume/phrase-library";
import { useAutosave } from "@/lib/resume/use-autosave";
import {
  type PersonalDetailsInput,
  SOFT_TEXT_LIMIT,
  personalDetailsSchema,
} from "@/lib/validations/resume";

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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fullName">Full name</Label>
        <Input
          id="fullName"
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? "fullName-error" : undefined}
          {...register("fullName")}
        />
        {errors.fullName && (
          <p id="fullName-error" className="text-sm text-destructive">
            {errors.fullName.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="headline">Headline</Label>
        <Input
          id="headline"
          placeholder="e.g. Senior Frontend Engineer"
          aria-invalid={!!errors.headline}
          aria-describedby={errors.headline ? "headline-error" : undefined}
          {...register("headline")}
        />
        {errors.headline && (
          <p id="headline-error" className="text-sm text-destructive">
            {errors.headline.message}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            {...register("email")}
          />
          {errors.email && (
            <p id="email-error" className="text-sm text-destructive">
              {errors.email.message}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="phone">Phone</Label>
          <Input
            id="phone"
            aria-invalid={!!errors.phone}
            aria-describedby={errors.phone ? "phone-error" : undefined}
            {...register("phone")}
          />
          {errors.phone && (
            <p id="phone-error" className="text-sm text-destructive">
              {errors.phone.message}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="location">Location</Label>
        <Input
          id="location"
          aria-invalid={!!errors.location}
          aria-describedby={errors.location ? "location-error" : undefined}
          {...register("location")}
        />
        {errors.location && (
          <p id="location-error" className="text-sm text-destructive">
            {errors.location.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="summary">Summary</Label>
          <Button type="button" variant="ghost" size="sm" onClick={insertSummaryExample}>
            Insert example
          </Button>
        </div>
        <Textarea id="summary" rows={5} {...register("summary")} />
        <CharacterCounter value={watch("summary")} max={SOFT_TEXT_LIMIT} />
      </div>
      <AutosaveStatusLabel status={status} />
    </div>
  );
}
